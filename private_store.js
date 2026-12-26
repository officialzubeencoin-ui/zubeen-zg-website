import crypto from 'crypto';
import fs from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const PRIVATE_DIR = path.join(__dirname, 'private_data');
const FILES = {
  submissions: path.join(PRIVATE_DIR, 'submissions.json'),
  auditLogs: path.join(PRIVATE_DIR, 'audit-logs.json'),
  loginHistory: path.join(PRIVATE_DIR, 'login-history.json'),
  settings: path.join(PRIVATE_DIR, 'admin-settings.json'),
  revokedSessions: path.join(PRIVATE_DIR, 'revoked-sessions.json')
};

const DEFAULT_SETTINGS = {
  adminDisplayName: 'ZUBEEN Administrator',
  notifyRegistrations: true,
  notifyContact: true,
  notifySupport: true,
  digestFrequency: 'daily',
  updatedAt: null
};

let writeQueue = Promise.resolve();
let firestorePromise = null;

function firestoreConfigured() {
  return Boolean(process.env.FIREBASE_PROJECT_ID || process.env.FIREBASE_SERVICE_ACCOUNT_JSON);
}

async function getFirestore() {
  if (!firestoreConfigured()) return null;
  if (!firestorePromise) {
    firestorePromise = (async () => {
      const { Firestore } = await import('@google-cloud/firestore');
      let projectId = process.env.FIREBASE_PROJECT_ID || '';
      let credentials;
      if (process.env.FIREBASE_SERVICE_ACCOUNT_JSON) {
        const service = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT_JSON);
        projectId = projectId || service.project_id;
        credentials = { client_email: service.client_email, private_key: String(service.private_key || '').replace(/\\n/g, '\n') };
      } else {
        credentials = {
          client_email: process.env.FIREBASE_CLIENT_EMAIL,
          private_key: String(process.env.FIREBASE_PRIVATE_KEY || '').replace(/\\n/g, '\n')
        };
      }
      if (!projectId || !credentials?.client_email || !credentials?.private_key) {
        throw new Error('Firestore is enabled but Firebase service-account credentials are incomplete.');
      }
      return new Firestore({
        projectId,
        credentials,
        databaseId: process.env.FIRESTORE_DATABASE_ID || 'ai-studio-zubeenzgwebsite-9cb50f13-c6f7-4ce1-9af4-ec45c2b3acda',
        ignoreUndefinedProperties: true
      });
    })().catch(err => { firestorePromise = null; throw err; });
  }
  return firestorePromise;
}

function firestoreDocId(filePath) {
  return Buffer.from(path.relative(__dirname, path.resolve(filePath))).toString('base64url');
}

function enqueue(task) {
  const next = writeQueue.then(task, task);
  writeQueue = next.catch(() => {});
  return next;
}

export async function ensurePrivateStore() {
  const defaults = [
    [FILES.submissions, []],
    [FILES.auditLogs, []],
    [FILES.loginHistory, []],
    [FILES.settings, DEFAULT_SETTINGS],
    [FILES.revokedSessions, {}]
  ];
  const db = await getFirestore();
  if (db) {
    const collection = db.collection(process.env.FIRESTORE_COLLECTION || 'zg_app_state');
    for (const [filePath, fallback] of defaults) {
      const ref = collection.doc(firestoreDocId(filePath));
      const snap = await ref.get();
      if (!snap.exists) {
        // One-time safe migration: copy existing local JSON into Firestore if present.
        let initial = fallback;
        try { initial = JSON.parse(await fs.readFile(filePath, 'utf8')); } catch {}
        await ref.create({ filePath: path.relative(__dirname, filePath), payload: initial, updatedAt: new Date().toISOString(), schemaVersion: 1 });
      }
    }
  } else {
    await fs.mkdir(PRIVATE_DIR, { recursive: true });
    for (const [filePath, fallback] of defaults) {
      try { await fs.access(filePath); }
      catch { await writeJsonAtomic(filePath, fallback); }
    }
  }
  const savedRevoked = await readJson(FILES.revokedSessions, {});
  const now = Date.now();
  if (savedRevoked && typeof savedRevoked === 'object') {
    for (const [jti, exp] of Object.entries(savedRevoked)) {
      if (typeof exp === 'number' && exp > now) revokedSessionMap.set(jti, exp);
    }
  }
}

export async function readJson(filePath, fallback) {
  const db = await getFirestore();
  if (db) {
    const ref = db.collection(process.env.FIRESTORE_COLLECTION || 'zg_app_state').doc(firestoreDocId(filePath));
    const snap = await ref.get();
    if (snap.exists) return snap.get('payload');
    // Migrate legacy local file once, then use Firestore as the sole source of truth.
    let initial = fallback;
    try { initial = JSON.parse(await fs.readFile(filePath, 'utf8')); } catch {}
    await ref.create({ filePath: path.relative(__dirname, path.resolve(filePath)), payload: initial, updatedAt: new Date().toISOString(), schemaVersion: 1 });
    return initial;
  }
  try {
    const raw = await fs.readFile(filePath, 'utf8');
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

export async function writeJsonAtomic(filePath, data) {
  const db = await getFirestore();
  if (db) {
    const ref = db.collection(process.env.FIRESTORE_COLLECTION || 'zg_app_state').doc(firestoreDocId(filePath));
    await ref.set({
      filePath: path.relative(__dirname, path.resolve(filePath)),
      payload: data,
      updatedAt: new Date().toISOString(),
      schemaVersion: 1
    }, { merge: true });
    return;
  }
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  const tmpPath = `${filePath}.${crypto.randomBytes(6).toString('hex')}.tmp`;
  await fs.writeFile(tmpPath, JSON.stringify(data, null, 2) + '\n', 'utf8');
  await fs.rename(tmpPath, filePath);
}

// Submissions CRUD (Community Registration, Contact Requests, Support Tickets)
export async function listSubmissions() {
  await ensurePrivateStore();
  return readJson(FILES.submissions, []);
}

export function createSubmission(entry) {
  return enqueue(async () => {
    await ensurePrivateStore();
    const list = await readJson(FILES.submissions, []);
    const record = {
      id: crypto.randomUUID(),
      category: entry.category, // 'community' | 'contact' | 'support'
      formName: entry.formName,
      name: entry.name,
      email: entry.email,
      cityOrTown: entry.cityOrTown || '',
      interest: entry.interest || '',
      subject: entry.subject || '',
      message: entry.message || '',
      consent: Boolean(entry.consent),
      welcomeEmailStatus: entry.category === 'community' ? 'pending' : '',
      welcomeEmailSentAt: null,
      status: 'pending', // 'pending' | 'in_progress' | 'resolved'
      notes: [],
      replies: [],
      history: [
        {
          action: 'created',
          actor: 'visitor',
          detail: `Submitted via ${entry.formName}`,
          at: new Date().toISOString()
        }
      ],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };
    list.unshift(record);
    await writeJsonAtomic(FILES.submissions, list);
    return record;
  });
}

export function updateSubmission(id, updater) {
  return enqueue(async () => {
    await ensurePrivateStore();
    const list = await readJson(FILES.submissions, []);
    const idx = list.findIndex(item => item.id === id);
    if (idx === -1) return null;
    const updated = updater({ ...list[idx] });
    updated.updatedAt = new Date().toISOString();
    list[idx] = updated;
    await writeJsonAtomic(FILES.submissions, list);
    return updated;
  });
}

// Audit & Login History
export async function listAuditLogs(limit = 100) {
  await ensurePrivateStore();
  const logs = await readJson(FILES.auditLogs, []);
  return logs.slice(0, limit);
}

export function appendAuditLog(entry) {
  return enqueue(async () => {
    await ensurePrivateStore();
    const logs = await readJson(FILES.auditLogs, []);
    logs.unshift({
      id: crypto.randomUUID(),
      actor: entry.actor || 'system',
      role: entry.role || 'unknown',
      action: entry.action,
      target: entry.target || '',
      detail: entry.detail || '',
      ip: entry.ip || '',
      at: new Date().toISOString()
    });
    if (logs.length > 500) logs.length = 500;
    await writeJsonAtomic(FILES.auditLogs, logs);
  });
}

export async function listLoginHistory(limit = 100) {
  await ensurePrivateStore();
  const rows = await readJson(FILES.loginHistory, []);
  return rows.slice(0, limit);
}

export function appendLoginHistory(entry) {
  return enqueue(async () => {
    await ensurePrivateStore();
    const rows = await readJson(FILES.loginHistory, []);
    rows.unshift({
      id: crypto.randomUUID(),
      email: entry.email || '',
      role: entry.role || '',
      outcome: entry.outcome, // 'success' | 'failed_credentials' | 'failed_2fa' | 'logout'
      ip: entry.ip || '',
      userAgent: String(entry.userAgent || '').slice(0, 180),
      at: new Date().toISOString()
    });
    if (rows.length > 300) rows.length = 300;
    await writeJsonAtomic(FILES.loginHistory, rows);
  });
}

// Admin Settings
export async function getAdminSettings() {
  await ensurePrivateStore();
  const saved = await readJson(FILES.settings, DEFAULT_SETTINGS);
  return { ...DEFAULT_SETTINGS, ...saved };
}

export function saveAdminSettings(patch) {
  return enqueue(async () => {
    await ensurePrivateStore();
    const current = await getAdminSettings();
    const next = {
      ...current,
      adminDisplayName: typeof patch.adminDisplayName === 'string' && patch.adminDisplayName.trim()
        ? patch.adminDisplayName.trim().slice(0, 80)
        : current.adminDisplayName,
      notifyRegistrations: patch.notifyRegistrations !== undefined ? Boolean(patch.notifyRegistrations) : current.notifyRegistrations,
      notifyContact: patch.notifyContact !== undefined ? Boolean(patch.notifyContact) : current.notifyContact,
      notifySupport: patch.notifySupport !== undefined ? Boolean(patch.notifySupport) : current.notifySupport,
      digestFrequency: ['realtime', 'daily', 'weekly'].includes(patch.digestFrequency) ? patch.digestFrequency : current.digestFrequency,
      updatedAt: new Date().toISOString()
    };
    await writeJsonAtomic(FILES.settings, next);
    return next;
  });
}

// Full Backup & Restore Bundle
export async function exportFullBackup(dataDir) {
  await ensurePrivateStore();
  const [submissions, auditLogs, loginHistory, settings, financialSettings, financialLedger] = await Promise.all([
    readJson(FILES.submissions, []),
    readJson(FILES.auditLogs, []),
    readJson(FILES.loginHistory, []),
    getAdminSettings(),
    readJson(path.join(PRIVATE_DIR, 'financial-settings.json'), null),
    readJson(path.join(PRIVATE_DIR, 'financial-ledger.json'), null)
  ]);
  const cmsData = {};
  for (const file of ['homepage.json', 'announcements.json', 'gallery.json', 'faq.json', 'launch-timer.json', 'market-dashboard.json']) {
    cmsData[file] = await readJson(path.join(dataDir, file), null);
  }
  return {
    exportedAt: new Date().toISOString(),
    version: '1.0',
    submissions,
    auditLogs,
    loginHistory,
    settings,
    financialSettings,
    financialLedger,
    cmsData
  };
}

export function restoreSubmissionsAndSettings(bundle) {
  return enqueue(async () => {
    await ensurePrivateStore();
    if (Array.isArray(bundle.submissions)) {
      await writeJsonAtomic(FILES.submissions, bundle.submissions);
    }
    if (bundle.settings && typeof bundle.settings === 'object') {
      await writeJsonAtomic(FILES.settings, { ...DEFAULT_SETTINGS, ...bundle.settings, updatedAt: new Date().toISOString() });
    }
    if (bundle.financialSettings && typeof bundle.financialSettings === 'object') {
      await writeJsonAtomic(path.join(PRIVATE_DIR, 'financial-settings.json'), bundle.financialSettings);
    }
    if (bundle.financialLedger && typeof bundle.financialLedger === 'object') {
      await writeJsonAtomic(path.join(PRIVATE_DIR, 'financial-ledger.json'), bundle.financialLedger);
    }
  });
}

// Password verification supporting scrypt ("scrypt$salt$hex") or timing-safe plaintext env fallback
export function verifyPassword(inputPassword, configuredHash, configuredPlain) {
  if (typeof inputPassword !== 'string' || !inputPassword) return false;
  if (configuredHash) {
    if (!configuredHash.startsWith('scrypt$')) return false;
    const parts = configuredHash.split('$');
    if (parts.length !== 3) return false;
    const [, salt, hexDigest] = parts;
    if (!salt || salt.length < 8 || !/^[0-9a-f]{64,128}$/i.test(hexDigest) || hexDigest.length % 2 !== 0) {
      return false;
    }
    const expected = Buffer.from(hexDigest, 'hex');
    if (expected.length < 32) return false;
    const derived = crypto.scryptSync(inputPassword, salt, expected.length);
    return expected.length === derived.length && crypto.timingSafeEqual(expected, derived);
  }
  if (configuredPlain) {
    const a = Buffer.from(inputPassword, 'utf8');
    const b = Buffer.from(configuredPlain, 'utf8');
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  }
  return false;
}

// RFC 6238 TOTP (Base32 secret, 30s window, +/- 1 step skew)
function decodeBase32(str) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const clean = String(str || '').toUpperCase().replace(/[^A-Z2-7]/g, '');
  let bits = '';
  for (const ch of clean) {
    const val = alphabet.indexOf(ch);
    if (val === -1) continue;
    bits += val.toString(2).padStart(5, '0');
  }
  const bytes = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) {
    bytes.push(parseInt(bits.slice(i, i + 8), 2));
  }
  return Buffer.from(bytes);
}

export function verifyTotp(code, base32Secret) {
  const cleanCode = String(code || '').trim();
  if (!/^\d{6}$/.test(cleanCode) || !base32Secret) return false;
  const key = decodeBase32(base32Secret);
  if (!key.length) return false;
  const counter = Math.floor(Date.now() / 1000 / 30);
  for (const offset of [-1, 0, 1]) {
    const buf = Buffer.alloc(8);
    buf.writeBigUInt64BE(BigInt(counter + offset));
    const hmac = crypto.createHmac('sha1', key).update(buf).digest();
    const pos = hmac[hmac.length - 1] & 0x0f;
    const bin = ((hmac[pos] & 0x7f) << 24) | ((hmac[pos + 1] & 0xff) << 16) | ((hmac[pos + 2] & 0xff) << 8) | (hmac[pos + 3] & 0xff);
    const token = String(bin % 1000000).padStart(6, '0');
    if (crypto.timingSafeEqual(Buffer.from(cleanCode), Buffer.from(token))) {
      return true;
    }
  }
  return false;
}

// HMAC-SHA256 Signed Stateless Session Cookie + Persistent Server-side Revocation Map
const revokedSessionMap = new Map();

export function signSessionToken(payload, secret) {
  const body = {
    jti: crypto.randomUUID(),
    email: payload.email,
    role: payload.role,
    exp: Date.now() + 8 * 60 * 60 * 1000 // 8 hours
  };
  const encoded = Buffer.from(JSON.stringify(body), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', secret).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifySessionToken(token, secret) {
  if (!token || !secret || typeof token !== 'string') return null;
  const dot = token.indexOf('.');
  if (dot <= 0) return null;
  const encoded = token.slice(0, dot);
  const sig = token.slice(dot + 1);
  const expected = crypto.createHmac('sha256', secret).update(encoded).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
    if (!parsed.exp || parsed.exp < Date.now() || revokedSessionMap.has(parsed.jti)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function revokeSessionToken(token, secret) {
  const parsed = verifySessionToken(token, secret);
  if (!parsed?.jti) return Promise.resolve();
  revokedSessionMap.set(parsed.jti, parsed.exp);
  return enqueue(async () => {
    const now = Date.now();
    const persisted = {};
    for (const [jti, exp] of revokedSessionMap.entries()) {
      if (exp > now) persisted[jti] = exp;
      else revokedSessionMap.delete(jti);
    }
    await writeJsonAtomic(FILES.revokedSessions, persisted);
  });
}

// Safe CSV Cell Escaping (prevents formula injection in Excel/Sheets)
export function escapeCsvCell(value) {
  const str = String(value ?? '').replace(/\r?\n/g, ' ');
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${safe.replace(/"/g, '""')}"`;
}
