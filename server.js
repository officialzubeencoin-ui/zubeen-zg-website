import express from 'express';
import crypto from 'crypto';
import fs from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';
const BASE58_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

app.set('trust proxy', true);
app.disable('x-powered-by');

// Temporary in-memory store until persistent database (Firebase Firestore) is provisioned.
const submissions = [];

// Short-lived read-only cache for live public market feed to prevent Solana RPC throttling.
let marketCache = { key: '', expiresAt: 0, payload: null };

app.use(express.urlencoded({ extended: true, limit: '32kb' }));
app.use(express.json({ limit: '32kb' }));

// Protect backup directory from public HTTP access
app.use('/_backup_original', (_req, res) => {
  res.status(404).send('Not found');
});

// Cache control: keep CMS data and APIs fresh; cache static CSS/JS/assets modestly
app.use('/_data', (_req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});

// Dynamic host-aware SEO files
app.get('/robots.txt', (req, res) => {
  const origin = `${req.protocol}://${req.get('host')}`;
  res.type('text/plain').send(
    `User-agent: *\nAllow: /\nDisallow: /admin/\nSitemap: ${origin}/sitemap.xml\n`
  );
});

app.get('/sitemap.xml', (req, res) => {
  const origin = `${req.protocol}://${req.get('host')}`;
  res.type('application/xml').send(
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <url><loc>${origin}/</loc></url>\n  <url><loc>${origin}/privacy.html</loc></url>\n  <url><loc>${origin}/terms.html</loc></url>\n</urlset>\n`
  );
});

// Serve admin/config.yml with self-hosted GitHub OAuth base_url ONLY when GitHub OAuth env vars are configured
app.get('/admin/config.yml', async (req, res, next) => {
  try {
    const raw = await fs.readFile(path.join(__dirname, 'admin', 'config.yml'), 'utf8');
    res.set('Cache-Control', 'no-store');
    res.type('text/yaml');
    if (process.env.GITHUB_CLIENT_ID && process.env.GITHUB_CLIENT_SECRET && !/^\s*base_url:/m.test(raw)) {
      const origin = `${req.protocol}://${req.get('host')}`;
      const injected = raw.replace(/^(backend:\r?\n)/, `$1  base_url: ${origin}\n`);
      return res.send(injected);
    }
    return res.send(raw);
  } catch (err) {
    return next(err);
  }
});

// GitHub OAuth proxy endpoints for Decap CMS (/auth and /callback)
app.get('/auth', (req, res) => {
  const clientId = process.env.GITHUB_CLIENT_ID;
  const clientSecret = process.env.GITHUB_CLIENT_SECRET;
  if (!clientId || !clientSecret) {
    return res.status(503).type('html').send(
      '<!doctype html><html lang="en"><head><meta charset="utf-8"><title>GitHub OAuth Setup Required</title></head><body style="background:#050505;color:#F5F3ED;font-family:sans-serif;padding:32px;max-width:640px;margin:auto;"><h2>GitHub OAuth Not Configured</h2><p>Decap CMS GitHub login requires <code>GITHUB_CLIENT_ID</code> and <code>GITHUB_CLIENT_SECRET</code> environment variables configured on this server (with callback URL set to <code>/callback</code>).</p></body></html>'
    );
  }
  const state = crypto.randomBytes(16).toString('hex');
  const origin = `${req.protocol}://${req.get('host')}`;
  const redirectUri = `${origin}/callback`;
  const scope = typeof req.query.scope === 'string' && req.query.scope ? req.query.scope : 'repo,user';
  const authUrl = new URL('https://github.com/login/oauth/authorize');
  authUrl.searchParams.set('client_id', clientId);
  authUrl.searchParams.set('redirect_uri', redirectUri);
  authUrl.searchParams.set('scope', scope);
  authUrl.searchParams.set('state', state);
  return res.redirect(authUrl.toString());
});

app.get('/callback', async (req, res) => {
  const clientId = process.env.GITHUB_CLIENT_ID;
  const clientSecret = process.env.GITHUB_CLIENT_SECRET;
  const code = typeof req.query.code === 'string' ? req.query.code : '';
  if (!clientId || !clientSecret || !code) {
    return res.status(400).send('OAuth callback missing configuration or authorization code.');
  }
  try {
    const tokenRes = await fetch('https://github.com/login/oauth/access_token', {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify({ client_id: clientId, client_secret: clientSecret, code })
    });
    const tokenData = await tokenRes.json();
    if (!tokenRes.ok || tokenData.error || !tokenData.access_token) {
      return res.status(401).type('html').send(
        `<script>window.opener.postMessage('authorization:github:error:${JSON.stringify(tokenData.error_description || 'OAuth failed')}', '*');window.close();</script>`
      );
    }
    const payload = JSON.stringify({ token: tokenData.access_token, provider: 'github' });
    return res.type('html').send(
      `<!doctype html><script>(function(){function receiveMessage(e){window.opener.postMessage('authorization:github:success:${payload}',e.origin);}window.addEventListener('message',receiveMessage,false);window.opener.postMessage('authorizing:github','*');})();</script>`
    );
  } catch (err) {
    return res.status(500).send('GitHub OAuth exchange failed.');
  }
});

// Read-only Market Dashboard endpoint (never fabricates prices, supply, or wallet balances)
app.get('/api/market-data', async (_req, res) => {
  res.set('Cache-Control', 'no-store');
  try {
    const raw = await fs.readFile(path.join(__dirname, '_data', 'market-dashboard.json'), 'utf8');
    const settings = JSON.parse(raw);
    if (!settings.enabled) {
      return res.json({
        wallet: 'Not configured',
        status: 'Dashboard disabled by admin',
        updated: 'Live figures will appear when valid public token and wallet details are configured.'
      });
    }
    const mint = String(settings.mint_address || '').trim();
    const wallet = String(settings.admin_wallet_address || '').trim();
    if (!BASE58_RE.test(mint)) {
      return res.json({
        wallet: wallet || 'Not configured',
        status: 'Awaiting valid token mint',
        updated: 'Live figures will appear when valid public token and wallet details are configured.'
      });
    }
    if (!BASE58_RE.test(wallet)) {
      return res.json({
        wallet: 'Not configured',
        status: 'Token mint set; admin wallet not configured',
        updated: 'Live figures will appear when valid public token and wallet details are configured.'
      });
    }

    const cacheKey = `${mint}:${wallet}`;
    if (marketCache.key === cacheKey && marketCache.expiresAt > Date.now() && marketCache.payload) {
      return res.json(marketCache.payload);
    }

    const rpcUrl = process.env.SOLANA_RPC_URL || 'https://api.mainnet-beta.solana.com';
    const rpcCall = async (method, params) => {
      const r = await fetch(rpcUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params })
      });
      if (!r.ok) throw new Error(`RPC HTTP ${r.status}`);
      const json = await r.json();
      if (json.error) throw new Error(json.error.message || 'Solana RPC error');
      return json.result;
    };

    const formatNum = value => Number(value).toLocaleString('en-US', { maximumFractionDigits: 6 });

    const [supplyResult, accountsResult, pairsResponse] = await Promise.all([
      rpcCall('getTokenSupply', [mint]),
      rpcCall('getTokenAccountsByOwner', [wallet, { mint }, { encoding: 'jsonParsed' }]),
      fetch(`https://api.dexscreener.com/token-pairs/v1/solana/${encodeURIComponent(mint)}`).then(r => {
        if (!r.ok) throw new Error(`DexScreener HTTP ${r.status}`);
        return r.json();
      })
    ]);

    const supply = `${formatNum(supplyResult?.value?.uiAmountString || 0)} tokens`;
    const holdingNum = (accountsResult?.value || []).reduce(
      (sum, item) => sum + Number(item?.account?.data?.parsed?.info?.tokenAmount?.uiAmountString || 0),
      0
    );
    const holdings = `${formatNum(holdingNum)} tokens`;
    const pairs = Array.isArray(pairsResponse) ? pairsResponse.filter(p => p.chainId === 'solana') : [];
    pairs.sort((a, b) => (Number(b.liquidity?.usd) || 0) - (Number(a.liquidity?.usd) || 0));

    let price = 'No active market';
    let sells = 'No active market';
    let cap = 'Not available';
    let status = 'Token found; no active DEX pair';

    if (pairs.length) {
      const pair = pairs[0];
      price = pair.priceUsd ? `$${Number(pair.priceUsd).toPrecision(8)}` : 'Not available';
      sells = pair.txns?.h24?.sells != null ? formatNum(pair.txns.h24.sells) : 'Not available';
      cap = pair.marketCap != null
        ? `$${formatNum(pair.marketCap)}`
        : pair.fdv != null
          ? `$${formatNum(pair.fdv)} FDV`
          : 'Not available';
      status = 'Live market feed connected';
    }

    const payload = {
      wallet,
      supply,
      holdings,
      price,
      sells,
      cap,
      status,
      updated: `Last checked: ${new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} IST`
    };
    marketCache = { key: cacheKey, expiresAt: Date.now() + 15000, payload };
    return res.json(payload);
  } catch (_err) {
    return res.status(502).json({
      status: 'Data feed temporarily unavailable',
      updated: 'Could not load current figures. Please try again later.'
    });
  }
});

// Serve static assets from the project root
app.use(express.static(__dirname, {
  extensions: ['html'],
  setHeaders: (res, filePath) => {
    if (filePath.endsWith('.css') || filePath.endsWith('.js')) {
      res.setHeader('Cache-Control', 'public, max-age=3600');
    }
  }
}));

// Form validation and honeypot filtering for support escalation
app.post('/', (req, res) => {
  if (req.body['support-bot-field']) {
    return res.status(200).json({ ok: true });
  }
  const name = String(req.body.name || '').trim().slice(0, 80);
  const email = String(req.body.email || '').trim().slice(0, 160);
  const issue = String(req.body.issue || '').trim().slice(0, 2000);
  if (!name || !EMAIL_RE.test(email) || !issue) {
    return res.status(400).json({ error: 'Please provide your name, a valid email address, and your issue.' });
  }
  submissions.push({
    form: 'zubeen-support',
    data: { name, email, issue },
    receivedAt: new Date().toISOString()
  });
  return res.status(200).json({ ok: true });
});

// Form validation and honeypot filtering for community registration & contact forms
app.post('/thank-you.html', (req, res) => {
  if (req.body['bot-field'] || req.body['registration-bot-field']) {
    return res.redirect(303, '/thank-you.html');
  }
  const formName = String(req.body['form-name'] || 'contact');
  const name = String(req.body.name || '').trim().slice(0, 80);
  const email = String(req.body.email || '').trim().slice(0, 160);
  if (!name || !EMAIL_RE.test(email)) {
    return res.status(400).send('Please provide a valid name and email address.');
  }
  if (formName === 'zubeen-community-registration' && !req.body.consent) {
    return res.status(400).send('Please confirm community update consent before submitting.');
  }
  const subject = String(req.body.subject || '').trim().slice(0, 120);
  const message = String(req.body.message || '').trim().slice(0, 3000);
  if (formName === 'zubeen-contact' && (!subject || !message)) {
    return res.status(400).send('Please include both a subject and message.');
  }
  submissions.push({
    form: formName,
    data: {
      name,
      email,
      city_or_town: String(req.body.city_or_town || '').trim().slice(0, 100),
      interest: String(req.body.interest || '').trim().slice(0, 120),
      subject,
      message
    },
    receivedAt: new Date().toISOString()
  });
  return res.redirect(303, '/thank-you.html');
});

app.listen(PORT, HOST, () => {
  console.log(`ZUBEEN (ZG) server listening on http://${HOST}:${PORT}`);
});
