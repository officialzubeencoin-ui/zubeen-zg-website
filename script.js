const prefersReducedMotion = () =>
  Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

const yearEl = document.getElementById('year');
if (yearEl) yearEl.textContent = new Date().getFullYear();

const menu = document.getElementById('menu');
const nav = document.getElementById('nav');
if (menu && nav) {
  const closeNav = () => {
    nav.classList.remove('open');
    menu.setAttribute('aria-expanded', 'false');
    menu.setAttribute('aria-label', 'Open navigation menu');
  };

  menu.addEventListener('click', event => {
    event.stopPropagation();
    const isOpen = nav.classList.toggle('open');
    menu.setAttribute('aria-expanded', String(isOpen));
    menu.setAttribute('aria-label', isOpen ? 'Close navigation menu' : 'Open navigation menu');
  });

  nav.querySelectorAll('a').forEach(a => a.addEventListener('click', closeNav));

  document.addEventListener('click', event => {
    if (nav.classList.contains('open') && !nav.contains(event.target) && !menu.contains(event.target)) {
      closeNav();
    }
  });

  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && nav.classList.contains('open')) {
      closeNav();
      menu.focus();
    }
  });
}

// Helper for progressive scroll reveal on dynamic or static elements.
const observeReveals = (() => {
  if (prefersReducedMotion() || !('IntersectionObserver' in window)) {
    return () => {};
  }
  const observer = new IntersectionObserver(entries => {
    entries.forEach(entry => {
      if (entry.isIntersecting) {
        entry.target.classList.add('is-visible');
        observer.unobserve(entry.target);
      }
    });
  }, { threshold: 0.01, rootMargin: '0px 0px 40px 0px' });

  return elements => {
    elements.forEach((element, index) => {
      if (!element || element.classList.contains('is-visible')) return;
      element.classList.add('reveal');
      const delay = index % 4;
      if (delay === 1) element.classList.add('reveal-delay-1');
      if (delay === 2) element.classList.add('reveal-delay-2');
      if (delay === 3) element.classList.add('reveal-delay-3');
      observer.observe(element);
    });
  };
})();

// Load homepage content maintained through ZUBEEN Admin.
if (document.getElementById('hero-tagline')) {
  fetch('/_data/homepage.json', { cache: 'no-store' })
    .then(response => {
      if (!response.ok) throw new Error('Homepage content could not be loaded');
      return response.json();
    })
    .then(content => {
      const setText = (id, value) => {
        const element = document.getElementById(id);
        if (element && typeof value === 'string' && value.trim()) element.textContent = value;
      };
      const setLink = (id, value) => {
        const element = document.getElementById(id);
        if (element && typeof value === 'string' && value.trim()) element.href = value;
      };

      const taglineEl = document.getElementById('hero-tagline');
      if (taglineEl && typeof content.tagline === 'string' && content.tagline.trim()) {
        if (content.tagline.trim().toLowerCase() === 'a legacy that lives through community.') {
          taglineEl.innerHTML = 'A Legacy That <em>Lives Through</em> Community.';
        } else {
          taglineEl.textContent = content.tagline;
        }
      }

      setText('about-copy', content.about);
      setText('roadmap1', content.roadmap1);
      setText('roadmap2', content.roadmap2);
      setText('roadmap3', content.roadmap3);

      const email = document.getElementById('contact-email');
      if (email && typeof content.email === 'string' && content.email.trim()) {
        email.href = 'mailto:' + content.email;
        email.textContent = 'Email · ' + content.email;
      }

      setLink('instagram-link', content.instagram);
      setLink('facebook-link', content.facebook);
      setLink('x-link', content.x_url);

      const announcement = document.getElementById('announcement');
      if (announcement && content.show_announcement && content.announcement) {
        announcement.textContent = content.announcement;
        announcement.hidden = false;
      }

      const heroImage = document.getElementById('hero-image');
      if (heroImage && typeof content.hero_image === 'string' && content.hero_image.trim()) {
        heroImage.referrerPolicy = 'no-referrer';
        heroImage.onerror = () => { heroImage.hidden = true; };
        heroImage.src = content.hero_image;
        heroImage.hidden = false;
      }
    })
    .catch(error => console.warn('Using built-in homepage content:', error));
}

// Load published community announcements from the CMS-managed JSON file.
if (document.getElementById('announcements-list')) {
  fetch('/_data/announcements.json', { cache: 'no-store' })
    .then(response => {
      if (!response.ok) throw new Error('Announcements could not be loaded');
      return response.json();
    })
    .then(data => {
      const container = document.getElementById('announcements-list');
      if (!container) return;
      const items = Array.isArray(data.items) ? data.items.filter(item => item && item.published) : [];
      if (!items.length) {
        container.innerHTML = '<p class="empty-updates">No announcements have been published yet.</p>';
        return;
      }
      container.replaceChildren();
      items.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
      const cards = [];
      items.forEach(item => {
        const article = document.createElement('article');
        article.className = 'announcement-card';
        const heading = document.createElement('h3');
        heading.textContent = item.title || 'Community update';
        const date = document.createElement('time');
        date.textContent = item.date || '';
        if (item.date) date.dateTime = item.date;
        const body = document.createElement('p');
        body.textContent = item.body || '';
        article.append(heading, date, body);
        if (item.image) {
          const img = document.createElement('img');
          img.src = item.image;
          img.alt = item.title ? item.title + ' illustration' : 'Community update image';
          img.loading = 'lazy';
          img.referrerPolicy = 'no-referrer';
          img.onerror = () => img.remove();
          article.append(img);
        }
        container.append(article);
        cards.push(article);
      });
      observeReveals(cards);
    })
    .catch(error => console.warn('Announcements unavailable:', error));
}

// Load approved community gallery images from the CMS-managed JSON file.
if (document.getElementById('gallery-list')) {
  fetch('/_data/gallery.json', { cache: 'no-store' })
    .then(response => {
      if (!response.ok) throw new Error('Gallery could not be loaded');
      return response.json();
    })
    .then(data => {
      const container = document.getElementById('gallery-list');
      if (!container) return;
      const items = Array.isArray(data.items) ? data.items.filter(item => item && item.published && item.image) : [];
      if (!items.length) {
        container.innerHTML = '<p class="empty-gallery">No gallery images have been published yet.</p>';
        return;
      }
      container.replaceChildren();
      const figures = [];
      items.forEach(item => {
        const figure = document.createElement('figure');
        figure.className = 'gallery-item';
        const img = document.createElement('img');
        img.src = item.image;
        img.alt = item.alt || item.caption || 'ZUBEEN community gallery image';
        img.loading = 'lazy';
        img.referrerPolicy = 'no-referrer';
        img.onerror = () => figure.remove();
        const caption = document.createElement('figcaption');
        caption.textContent = item.caption || '';
        figure.append(img, caption);
        container.append(figure);
        figures.push(figure);
      });
      observeReveals(figures);
    })
    .catch(error => console.warn('Gallery unavailable:', error));
}

// Load published collaborator profiles maintained through ZUBEEN Admin.
if (document.getElementById('collaborators-list')) {
  fetch('/_data/collaborators.json', { cache: 'no-store' })
    .then(response => { if (!response.ok) throw new Error('Collaborator profiles could not be loaded'); return response.json(); })
    .then(data => {
      const container = document.getElementById('collaborators-list');
      if (!container) return;
      const items = Array.isArray(data.items) ? data.items.filter(item => item && item.published && item.name && item.image) : [];
      if (!items.length) { container.innerHTML = '<p class="empty-collaborators">Collaborator profiles will appear here when published.</p>'; return; }
      container.replaceChildren();
      const cards = [];
      items.forEach(item => {
        const card = document.createElement('article'); card.className = 'collaborator-card';
        const image = document.createElement('img'); image.className = 'collaborator-photo'; image.src = item.image;
        image.alt = item.name + ' profile photo'; image.loading = 'lazy'; image.referrerPolicy = 'no-referrer';
        image.onerror = () => card.remove();
        const content = document.createElement('div'); content.className = 'collaborator-info';
        const name = document.createElement('h3'); name.textContent = item.name;
        const role = document.createElement('p'); role.className = 'collaborator-role'; role.textContent = item.role || 'Community Collaborator';
        content.append(name, role);
        if (item.bio) { const bio = document.createElement('p'); bio.className = 'collaborator-bio'; bio.textContent = item.bio; content.append(bio); }
        if (item.profile_url) {
          let profileHref = '';
          try { const parsedProfileUrl = new URL(item.profile_url); if (parsedProfileUrl.protocol === 'http:' || parsedProfileUrl.protocol === 'https:') profileHref = parsedProfileUrl.href; } catch { /* Ignore invalid profile links. */ }
          if (profileHref) {
          const link = document.createElement('a'); link.href = profileHref; link.target = '_blank'; link.rel = 'noopener noreferrer'; link.textContent = 'View profile'; content.append(link);
          }
        }
        card.append(image, content); container.append(card); cards.push(card);
      });
      observeReveals(cards);
    })
    .catch(error => console.warn('Collaborator profiles unavailable:', error));
}

// Load published frequently asked questions maintained through ZUBEEN Admin.
if (document.getElementById('faq-list')) {
  fetch('/_data/faq.json', { cache: 'no-store' })
    .then(response => {
      if (!response.ok) throw new Error('FAQ could not be loaded');
      return response.json();
    })
    .then(data => {
      const container = document.getElementById('faq-list');
      if (!container) return;
      const items = Array.isArray(data.items) ? data.items.filter(item => item && item.published && item.question && item.answer) : [];
      if (!items.length) {
        container.innerHTML = '<p class="empty-faq">No questions have been published yet.</p>';
        return;
      }
      container.replaceChildren();
      const rows = [];
      items.forEach(item => {
        const details = document.createElement('details');
        details.className = 'faq-item';
        const summary = document.createElement('summary');
        summary.textContent = item.question;
        const answer = document.createElement('p');
        answer.textContent = item.answer;
        details.append(summary, answer);
        container.append(details);
        rows.push(details);
      });
      observeReveals(rows);
    })
    .catch(error => console.warn('FAQ unavailable:', error));
}

// Progressive scroll reveal for page sections and cards (never hides tall legal prose containers).
(() => {
  const sections = Array.from(document.querySelectorAll('main section:not(.hero), main .notice-wrapper, footer'))
    .filter(el => !el.querySelector('.legal-prose'));
  const cards = Array.from(document.querySelectorAll('.grid article, .timeline p, .market-grid article, .countdown > div'));
  const legalBlocks = Array.from(document.querySelectorAll('.legal-prose h2, .legal-prose p'));
  observeReveals(sections);
  observeReveals(cards);
  observeReveals(legalBlocks);
})();

// ZUBEEN launch countdown: schedule and control are managed in Admin, with digit tick animation.
(() => {
  const ids = ['days', 'hours', 'minutes', 'seconds'];
  const nodes = Object.fromEntries(ids.map(id => [id, document.getElementById('timer-' + id)]));
  const caption = document.querySelector('.timer-caption');
  const statusText = document.getElementById('timer-status');
  if (!caption || !statusText || !nodes.days) return;

  const animateDigit = node => {
    if (prefersReducedMotion()) return;
    node.classList.remove('is-ticking');
    void node.offsetWidth;
    node.classList.add('is-ticking');
  };

  const show = (ms, animate = true) => {
    const total = Math.max(0, Math.floor(ms / 1000));
    const values = {
      days: Math.floor(total / 86400),
      hours: Math.floor((total % 86400) / 3600),
      minutes: Math.floor((total % 3600) / 60),
      seconds: total % 60
    };
    ids.forEach(id => {
      const formatted = String(values[id]).padStart(2, '0');
      if (nodes[id].textContent !== formatted) {
        nodes[id].textContent = formatted;
        if (animate) animateDigit(nodes[id]);
      }
    });
  };

  const soon = message => {
    caption.textContent = 'TIMER WILL START SOON';
    statusText.textContent = message;
    show(0, false);
  };

  fetch('/_data/launch-timer.json', { cache: 'no-store' })
    .then(response => {
      if (!response.ok) throw new Error('Timer settings unavailable');
      return response.json();
    })
    .then(settings => {
      if (settings.status !== 'running') {
        soon(settings.status === 'stopped' ? 'Countdown stopped by the administrator.' : 'The launch countdown has not started.');
        return;
      }
      const dateStr = String(settings.launch_date || '').trim().slice(0, 10);
      const timeMatch = String(settings.launch_time || '').trim().match(/^([01]?\d|2[0-3]):([0-5]\d)$/);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr) || !timeMatch) {
        soon('The administrator must set a valid launch date and time.');
        return;
      }
      const timeStr = timeMatch[1].padStart(2, '0') + ':' + timeMatch[2];
      const target = new Date(dateStr + 'T' + timeStr + ':00+05:30').getTime();
      if (!Number.isFinite(target)) {
        soon('Launch date and time are not configured correctly.');
        return;
      }
      caption.textContent = 'TIME UNTIL ZUBEEN (ZG) LAUNCH';
      const tick = (animate = true) => {
        const remaining = target - Date.now();
        if (remaining <= 0) {
          show(0, animate);
          caption.textContent = 'LAUNCH TIME REACHED';
          statusText.textContent = 'The scheduled countdown has ended. Check official project updates for launch status.';
          return false;
        }
        show(remaining, animate);
        statusText.textContent = 'Scheduled launch: ' + new Intl.DateTimeFormat('en-IN', {
          dateStyle: 'long',
          timeStyle: 'short',
          timeZone: 'Asia/Kolkata'
        }).format(target) + ' IST';
        return true;
      };
      if (tick(false)) {
        const interval = window.setInterval(() => {
          if (!tick(true)) window.clearInterval(interval);
        }, 1000);
      }
    })
    .catch(() => soon('Launch countdown settings are not available yet.'));
})();

// Read-only ZUBEEN market dashboard: uses backend /api/market-data proxy with direct public RPC/DexScreener fallback.
(() => {
  const el = id => document.getElementById(id);
  if (!el('market-status')) return;
  const put = (id, value) => {
    const node = el('market-' + id);
    if (!node || node.textContent === value) return;
    node.textContent = value;
    if (!prefersReducedMotion()) {
      node.classList.remove('is-updating');
      void node.offsetWidth;
      node.classList.add('is-updating');
    }
  };
  const unavailable = message => {
    put('status', message);
    put('updated', 'Live figures will appear when valid public token and wallet details are configured.');
  };
  const number = value => Number(value).toLocaleString('en-US', { maximumFractionDigits: 6 });

  const applyMarketPayload = payload => {
    put('wallet-address', payload.wallet || 'Not configured');
    if (payload.supply != null) put('supply', payload.supply);
    if (payload.holdings != null) put('holdings', payload.holdings);
    if (payload.sells != null) put('sells', payload.sells);
    if (payload.price != null) put('price', payload.price);
    if (payload.cap != null) put('cap', payload.cap);
    if (payload.status) put('status', payload.status);
    if (payload.updated) put('updated', payload.updated);
  };

  const rpc = async (method, params) => {
    const response = await fetch('https://api.mainnet-beta.solana.com', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params })
    });
    if (!response.ok) throw new Error('Solana RPC request failed');
    const body = await response.json();
    if (body.error) throw new Error(body.error.message || 'Solana RPC error');
    return body.result;
  };

  const loadDirect = () =>
    fetch('/_data/market-dashboard.json', { cache: 'no-store' })
      .then(r => {
        if (!r.ok) throw new Error('Admin settings unavailable');
        return r.json();
      })
      .then(async settings => {
        if (!settings.enabled) {
          unavailable('Dashboard disabled by admin');
          return;
        }
        const mint = (settings.mint_address || '').trim();
        const wallet = (settings.admin_wallet_address || '').trim();
        put('wallet-address', wallet || 'Not configured');
        if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(mint)) {
          unavailable('Awaiting valid token mint');
          return;
        }
        if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(wallet)) {
          unavailable('Token mint set; admin wallet not configured');
          return;
        }
        put('status', 'Loading public blockchain data…');
        try {
          const [supplyResult, accountsResult, pairsResponse] = await Promise.all([
            rpc('getTokenSupply', [mint]),
            rpc('getTokenAccountsByOwner', [wallet, { mint }, { encoding: 'jsonParsed' }]),
            fetch('https://api.dexscreener.com/token-pairs/v1/solana/' + encodeURIComponent(mint)).then(r => {
              if (!r.ok) throw new Error('Market feed unavailable');
              return r.json();
            })
          ]);
          const supply = supplyResult.value;
          put('supply', number(supply.uiAmountString || 0) + ' tokens');
          const holding = (accountsResult.value || []).reduce(
            (sum, item) => sum + Number(item.account.data.parsed.info.tokenAmount.uiAmountString || 0),
            0
          );
          put('holdings', number(holding) + ' tokens');
          const pairs = Array.isArray(pairsResponse) ? pairsResponse.filter(p => p.chainId === 'solana') : [];
          pairs.sort((a, b) => (Number(b.liquidity?.usd) || 0) - (Number(a.liquidity?.usd) || 0));
          if (pairs.length) {
            const pair = pairs[0];
            put('price', pair.priceUsd ? '$' + Number(pair.priceUsd).toPrecision(8) : 'Not available');
            put('sells', pair.txns?.h24?.sells != null ? number(pair.txns.h24.sells) : 'Not available');
            put(
              'cap',
              pair.marketCap != null
                ? '$' + number(pair.marketCap)
                : pair.fdv != null
                  ? '$' + number(pair.fdv) + ' FDV'
                  : 'Not available'
            );
            put('status', 'Live market feed connected');
          } else {
            put('price', 'No active market');
            put('sells', 'No active market');
            put('cap', 'Not available');
            put('status', 'Token found; no active DEX pair');
          }
          put('updated', 'Last checked: ' + new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }) + ' IST');
        } catch (error) {
          put('status', 'Data feed temporarily unavailable');
          put('updated', 'Could not load current figures. Please try again later.');
        }
      })
      .catch(() => unavailable('Admin market settings unavailable'));

  fetch('/api/market-data', { cache: 'no-store' })
    .then(r => {
      if (!r.ok) throw new Error('Proxy unavailable');
      return r.json();
    })
    .then(applyMarketPayload)
    .catch(loadDirect);
})();

// Prevent duplicate accidental submissions on Contact & Community Registration forms, and reset on bfcache Back navigation.
document.querySelectorAll('form.contact-form').forEach(form => {
  const submitBtn = form.querySelector('button[type="submit"]');
  if (submitBtn && !submitBtn.dataset.originalText) {
    submitBtn.dataset.originalText = submitBtn.textContent;
  }
  form.addEventListener('submit', () => {
    if (submitBtn && form.checkValidity()) {
      submitBtn.disabled = true;
      submitBtn.textContent = 'Submitting…';
    }
  });
});

window.addEventListener('pageshow', () => {
  document.querySelectorAll('form.contact-form button[type="submit"]').forEach(btn => {
    btn.disabled = false;
    if (btn.dataset.originalText) btn.textContent = btn.dataset.originalText;
  });
});

// ZUBEEN customer support chat: FAQ-based instant replies with smooth open/close animation and admin tickets.
(() => {
  const launcher = document.getElementById('chat-launcher');
  const panel = document.getElementById('chat-panel');
  const close = document.getElementById('chat-close');
  const messages = document.getElementById('chat-messages');
  const chatForm = document.getElementById('chat-form');
  const input = document.getElementById('chat-input');
  const escalation = document.getElementById('chat-escalation');
  const ticketForm = document.getElementById('support-ticket-form');
  if (!launcher || !panel || !close || !messages || !chatForm || !ticketForm) return;

  let closeTimer = null;

  const openChat = () => {
    if (closeTimer) {
      window.clearTimeout(closeTimer);
      closeTimer = null;
    }
    panel.hidden = false;
    launcher.setAttribute('aria-expanded', 'true');
    if (prefersReducedMotion()) {
      panel.classList.add('is-open');
      input.focus();
      return;
    }
    window.requestAnimationFrame(() => {
      panel.classList.add('is-open');
      input.focus();
    });
  };

  const closeChat = () => {
    launcher.setAttribute('aria-expanded', 'false');
    panel.classList.remove('is-open');
    if (prefersReducedMotion()) {
      panel.hidden = true;
      launcher.focus();
      return;
    }
    closeTimer = window.setTimeout(() => {
      if (!panel.classList.contains('is-open')) {
        panel.hidden = true;
      }
      closeTimer = null;
    }, 260);
    launcher.focus();
  };

  launcher.addEventListener('click', () => (panel.hidden || !panel.classList.contains('is-open') ? openChat() : closeChat()));
  close.addEventListener('click', closeChat);

  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !panel.hidden) {
      closeChat();
    }
  });

  const addMessage = (text, who) => {
    const bubble = document.createElement('div');
    bubble.className = 'chat-bubble ' + who;
    bubble.textContent = text;
    messages.append(bubble);
    messages.scrollTop = messages.scrollHeight;
  };

  const showEscalation = issue => {
    escalation.hidden = false;
    const box = document.getElementById('support-issue');
    if (box && !box.value) box.value = issue;
    escalation.scrollIntoView({ block: 'nearest', behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
  };

  const answer = raw => {
    const q = raw.toLowerCase();
    if (/\b(hello|hi|hey|good morning|good evening)\b/.test(q)) {
      return 'Hello! I’m ZUBEEN AI Support. Ask me about the project, community, website, launch information, or a problem you’re experiencing.';
    }
    if (/\b(launch|launch date|when.*launch|token.*available|buy|purchase)\b/.test(q)) {
      return 'ZUBEEN (ZG) is currently listed as pre-launch. No confirmed token mint address or official launch date is published here. Please rely only on verified announcements; this assistant cannot arrange purchases.';
    }
    if (/\b(price|market price|value|sell|trading|chart)\b/.test(q)) {
      return 'The market dashboard displays public data only when a valid token mint and active market are available. No price or profit is guaranteed. If the dashboard appears incorrect, I can help you send a report to the admin team.';
    }
    if (/\b(wallet|phantom|solana|recovery phrase|private key|seed phrase)\b/.test(q)) {
      return 'The project is intended for Solana. Never share your wallet recovery phrase or private key with anyone, including support. For a wallet or transaction problem, use the support ticket form below and describe the issue without including secrets.';
    }
    if (/\b(register|registration|join|community form)\b/.test(q)) {
      return 'Use the Join the Community section on the website. It is a free community-interest form, not a token purchase, investment, or wallet-registration form.';
    }
    if (/\b(official|affiliated|zubeen garg|permission|rights)\b/.test(q)) {
      return 'ZUBEEN (ZG) is an independent, unofficial fan tribute. It is not affiliated with, endorsed by, sponsored by, or authorized by Zubeen Garg, his family, estate, or representatives.';
    }
    if (/\b(contact|email|admin|team|social)\b/.test(q)) {
      return 'You can use the Contact section on the website. If your issue needs personal attention, complete the Send to admin form below with an email address for a reply.';
    }
    if (/\b(website|blank|not loading|error|bug|broken|problem|issue|not working)\b/.test(q)) {
      return 'I can help troubleshoot that. Tell me which page you were using, what you expected to happen, and the exact error message. Please do not include passwords, codes, or wallet secrets.';
    }
    return null;
  };

  const history = [];
  const send = async text => {
    const trimmed = text.trim();
    if (!trimmed) return;
    addMessage(trimmed, 'user');
    history.push({ role: 'user', text: trimmed });
    const thinking = document.createElement('div');
    thinking.className = 'chat-bubble bot';
    thinking.textContent = 'Thinking…';
    messages.append(thinking);
    messages.scrollTop = messages.scrollHeight;
    let reply = '';
    try {
      const response = await fetch('/api/public-chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: trimmed, history: history.slice(-9, -1) })
      });
      const data = await response.json().catch(() => ({}));
      if (response.ok && typeof data.reply === 'string') {
        reply = data.reply;
        history.push({ role: 'model', text: reply });
      }
    } catch (error) {
      // Use the safe local FAQ fallback if the AI service is offline.
    }
    thinking.remove();
    if (reply) {
      addMessage(reply, 'bot');
      if (/\b(wallet|phantom|transaction|bug|broken|not working|error|account|registration)\b/i.test(trimmed)) showEscalation(trimmed);
      return;
    }
    const fallback = answer(trimmed);
    if (fallback) {
      addMessage(fallback, 'bot');
      if (/\b(wallet|phantom|transaction|bug|broken|not working|error|account|registration)\b/i.test(trimmed)) showEscalation(trimmed);
    } else {
      addMessage('I’m unable to resolve this automatically right now. Please send the details to the admin team using the support form below. Include the page and error message, but never include passwords, login codes, or wallet secrets.', 'bot');
      showEscalation(trimmed);
    }
  };

  chatForm.addEventListener('submit', event => {
    event.preventDefault();
    const value = input.value;
    input.value = '';
    send(value);
  });

  document.querySelectorAll('[data-chat-question]').forEach(button =>
    button.addEventListener('click', () => send(button.getAttribute('data-chat-question') || ''))
  );

  ticketForm.addEventListener('submit', async event => {
    event.preventDefault();
    const status = document.getElementById('support-form-status');
    const submit = ticketForm.querySelector('button[type="submit"]');
    if (!ticketForm.reportValidity()) return;
    submit.disabled = true;
    submit.textContent = 'Sending…';
    status.textContent = 'Sending your support request…';
    try {
      const data = new URLSearchParams(new FormData(ticketForm));
      const response = await fetch('/', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: data.toString()
      });
      if (!response.ok) throw new Error('Submission failed');
      status.textContent = 'Your support request has been submitted for admin review.';
      ticketForm.reset();
      addMessage('Your support request was submitted to the admin inbox. Please keep an eye on your email for a reply.', 'bot');
    } catch (error) {
      status.textContent = 'Could not submit right now. Please use the Contact section to send your message.';
    } finally {
      submit.disabled = false;
      submit.textContent = 'Send to admin';
    }
  });
})();
