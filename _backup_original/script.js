document.getElementById('year').textContent=new Date().getFullYear();
const menu=document.getElementById('menu');
const nav=document.getElementById('nav');
menu.addEventListener('click',()=>{const isOpen=nav.classList.toggle('open');menu.setAttribute('aria-expanded',String(isOpen));menu.setAttribute('aria-label',isOpen?'Close navigation menu':'Open navigation menu');});
nav.querySelectorAll('a').forEach(a=>a.addEventListener('click',()=>{nav.classList.remove('open');menu.setAttribute('aria-expanded','false');menu.setAttribute('aria-label','Open navigation menu');}));

// Load homepage content maintained through ZUBEEN Admin.
fetch('/_data/homepage.json')
  .then(response => {
    if (!response.ok) throw new Error('Homepage content could not be loaded');
    return response.json();
  })
  .then(content => {
    const setText = (id, value) => {
      const element = document.getElementById(id);
      if (element && typeof value === 'string') element.textContent = value;
    };
    const setLink = (id, value) => {
      const element = document.getElementById(id);
      if (element && typeof value === 'string' && value.trim()) element.href = value;
    };
    setText('hero-tagline', content.tagline);
    setText('about-copy', content.about);
    setText('roadmap1', content.roadmap1);
    setText('roadmap2', content.roadmap2);
    setText('roadmap3', content.roadmap3);
    const email = document.getElementById('contact-email');
    if (email && typeof content.email === 'string') {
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
      heroImage.src = content.hero_image;
      heroImage.hidden = false;
    }
  })
  .catch(error => console.warn('Using built-in homepage content:', error));


// Load published community announcements from the CMS-managed JSON file.
fetch('/_data/announcements.json')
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
    items.sort((a,b) => (b.date || '').localeCompare(a.date || ''));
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
      article.append(heading,date,body);
      if (item.image) {
        const img = document.createElement('img');
        img.src = item.image;
        img.alt = '';
        img.loading = 'lazy';
        article.append(img);
      }
      container.append(article);
    });
  })
  .catch(error => console.warn('Announcements unavailable:', error));


// Load approved community gallery images from the CMS-managed JSON file.
fetch('/_data/gallery.json')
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
    items.forEach(item => {
      const figure = document.createElement('figure');
      figure.className = 'gallery-item';
      const img = document.createElement('img');
      img.src = item.image;
      img.alt = item.alt || item.caption || 'ZUBEEN community gallery image';
      img.loading = 'lazy';
      const caption = document.createElement('figcaption');
      caption.textContent = item.caption || '';
      figure.append(img, caption);
      container.append(figure);
    });
  })
  .catch(error => console.warn('Gallery unavailable:', error));


// Load published frequently asked questions maintained through ZUBEEN Admin.
fetch('/_data/faq.json')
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
    items.forEach(item => {
      const details = document.createElement('details');
      details.className = 'faq-item';
      const summary = document.createElement('summary');
      summary.textContent = item.question;
      const answer = document.createElement('p');
      answer.textContent = item.answer;
      details.append(summary, answer);
      container.append(details);
    });
  })
  .catch(error => console.warn('FAQ unavailable:', error));


// Progressive scroll reveal. Content remains visible if observers are unavailable.
(() => {
  const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const targets = document.querySelectorAll('main section:not(.hero), main aside, footer');
  if (reduceMotion || !('IntersectionObserver' in window)) return;
  targets.forEach((element, index) => {
    element.classList.add('reveal');
    if (index % 4 === 1) element.classList.add('reveal-delay-1');
    if (index % 4 === 2) element.classList.add('reveal-delay-2');
    if (index % 4 === 3) element.classList.add('reveal-delay-3');
  });
  const observer = new IntersectionObserver(entries => {
    entries.forEach(entry => {
      if (entry.isIntersecting) {
        entry.target.classList.add('is-visible');
        observer.unobserve(entry.target);
      }
    });
  }, { threshold: 0.12, rootMargin: '0px 0px -35px 0px' });
  targets.forEach(element => observer.observe(element));
})();



// ZUBEEN launch countdown: schedule and control are managed in Admin.
(() => {
  const ids = ['days','hours','minutes','seconds'];
  const nodes = Object.fromEntries(ids.map(id => [id, document.getElementById('timer-' + id)]));
  const caption = document.querySelector('.timer-caption');
  const statusText = document.getElementById('timer-status');
  if (!caption || !statusText || !nodes.days) return;
  const show = (ms) => {
    const total = Math.max(0, Math.floor(ms / 1000));
    const values = {days:Math.floor(total/86400),hours:Math.floor(total%86400/3600),minutes:Math.floor(total%3600/60),seconds:total%60};
    ids.forEach(id => nodes[id].textContent = String(values[id]).padStart(2,'0'));
  };
  const soon = (message) => { caption.textContent = 'TIMER WILL START SOON'; statusText.textContent = message; show(0); };
  fetch('/_data/launch-timer.json')
    .then(response => { if (!response.ok) throw new Error('Timer settings unavailable'); return response.json(); })
    .then(settings => {
      if (settings.status !== 'running') {
        soon(settings.status === 'stopped' ? 'Countdown stopped by the administrator.' : 'The launch countdown has not started.');
        return;
      }
      if (!/^\d{4}-\d{2}-\d{2}$/.test(settings.launch_date || '') || !/^([01]\d|2[0-3]):[0-5]\d$/.test(settings.launch_time || '')) {
        soon('The administrator must set a valid launch date and time.'); return;
      }
      const target = new Date(settings.launch_date + 'T' + settings.launch_time + ':00+05:30').getTime();
      if (!Number.isFinite(target)) { soon('Launch date and time are not configured correctly.'); return; }
      caption.textContent = 'TIME UNTIL ZUBEEN (ZG) LAUNCH';
      const tick = () => {
        const remaining = target - Date.now();
        if (remaining <= 0) { show(0); caption.textContent = 'LAUNCH TIME REACHED'; statusText.textContent = 'The scheduled countdown has ended. Check official project updates for launch status.'; return false; }
        show(remaining); statusText.textContent = 'Scheduled launch: ' + new Intl.DateTimeFormat('en-IN',{dateStyle:'long',timeStyle:'short',timeZone:'Asia/Kolkata'}).format(target) + ' IST'; return true;
      };
      if (tick()) { const interval = window.setInterval(() => { if (!tick()) window.clearInterval(interval); },1000); }
    })
    .catch(() => soon('Launch countdown settings are not available yet.'));
})();


// Read-only ZUBEEN market dashboard: public Solana RPC + public DEX market data.
(() => {
  const el = id => document.getElementById(id);
  const fields = ['supply','holdings','sells','price','cap','status','wallet-address','updated'];
  if (!el('market-status')) return;
  const put = (id,value) => { const node=el('market-'+id); if(node) node.textContent=value; };
  const unavailable = message => { put('status',message); put('updated','Live figures will appear when valid public token and wallet details are configured.'); };
  const number = value => Number(value).toLocaleString('en-US',{maximumFractionDigits:6});
  const rpc = async (method,params) => {
    const response=await fetch('https://api.mainnet-beta.solana.com',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method,params})});
    if(!response.ok) throw new Error('Solana RPC request failed');
    const body=await response.json(); if(body.error) throw new Error(body.error.message||'Solana RPC error'); return body.result;
  };
  fetch('/_data/market-dashboard.json').then(r=>{if(!r.ok)throw new Error('Admin settings unavailable');return r.json();}).then(async settings=>{
    if(!settings.enabled){unavailable('Dashboard disabled by admin');return;}
    const mint=(settings.mint_address||'').trim(); const wallet=(settings.admin_wallet_address||'').trim();
    put('wallet-address',wallet||'Not configured');
    if(!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(mint)){unavailable('Awaiting valid token mint');return;}
    if(!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(wallet)){unavailable('Token mint set; admin wallet not configured');return;}
    put('status','Loading public blockchain data…');
    try {
      const [supplyResult,accountsResult,pairsResponse]=await Promise.all([
        rpc('getTokenSupply',[mint]),
        rpc('getTokenAccountsByOwner',[wallet,{mint},{encoding:'jsonParsed'}]),
        fetch('https://api.dexscreener.com/token-pairs/v1/solana/'+encodeURIComponent(mint)).then(r=>{if(!r.ok)throw new Error('Market feed unavailable');return r.json();})
      ]);
      const supply=supplyResult.value; put('supply',number(supply.uiAmountString||0)+' tokens');
      const holding=(accountsResult.value||[]).reduce((sum,item)=>sum+Number(item.account.data.parsed.info.tokenAmount.uiAmountString||0),0);
      put('holdings',number(holding)+' tokens');
      const pairs=Array.isArray(pairsResponse)?pairsResponse.filter(p=>p.chainId==='solana'):[];
      pairs.sort((a,b)=>(Number(b.liquidity?.usd)||0)-(Number(a.liquidity?.usd)||0));
      if(pairs.length){const pair=pairs[0];put('price',pair.priceUsd?'$'+Number(pair.priceUsd).toPrecision(8):'Not available');put('sells',pair.txns?.h24?.sells!=null?number(pair.txns.h24.sells):'Not available');put('cap',pair.marketCap!=null?'$'+number(pair.marketCap):pair.fdv!=null?'$'+number(pair.fdv)+' FDV':'Not available');put('status','Live market feed connected');}
      else {put('price','No active market');put('sells','No active market');put('cap','Not available');put('status','Token found; no active DEX pair');}
      put('updated','Last checked: '+new Date().toLocaleString('en-IN',{timeZone:'Asia/Kolkata'})+' IST');
    } catch(error) { put('status','Data feed temporarily unavailable');put('updated','Could not load current figures. Please try again later.'); }
  }).catch(()=>unavailable('Admin market settings unavailable'));
})();


// ZUBEEN customer support chat: FAQ-based instant replies with Netlify admin tickets.
(() => {
  const launcher=document.getElementById('chat-launcher');
  const panel=document.getElementById('chat-panel');
  const close=document.getElementById('chat-close');
  const messages=document.getElementById('chat-messages');
  const chatForm=document.getElementById('chat-form');
  const input=document.getElementById('chat-input');
  const escalation=document.getElementById('chat-escalation');
  const ticketForm=document.getElementById('support-ticket-form');
  if(!launcher||!panel||!messages||!chatForm||!ticketForm)return;
  const openChat=()=>{panel.hidden=false;launcher.setAttribute('aria-expanded','true');input.focus();};
  const closeChat=()=>{panel.hidden=true;launcher.setAttribute('aria-expanded','false');launcher.focus();};
  launcher.addEventListener('click',()=>panel.hidden?openChat():closeChat());
  close.addEventListener('click',closeChat);
  const addMessage=(text,who)=>{const bubble=document.createElement('div');bubble.className='chat-bubble '+who;bubble.textContent=text;messages.append(bubble);messages.scrollTop=messages.scrollHeight;};
  const showEscalation=(issue)=>{escalation.hidden=false;const box=document.getElementById('support-issue');if(box&&!box.value)box.value=issue;escalation.scrollIntoView({block:'nearest',behavior:'smooth'});};
  const answer=(raw)=>{
    const q=raw.toLowerCase();
    if(/\b(hello|hi|hey|good morning|good evening)\b/.test(q))return 'Hello! I can help with project information, launch status, the website, community registration and contact details.';
    if(/\b(launch|launch date|when.*launch|token.*available|buy|purchase)\b/.test(q))return 'ZUBEEN (ZG) is currently listed as pre-launch. No confirmed token mint address or official launch date is published here. Please rely only on verified announcements; this bot cannot confirm a launch or arrange purchases.';
    if(/\b(price|market price|value|sell|trading|chart)\b/.test(q))return 'The market dashboard displays verified public data only when a token mint and active market are available. No price or profit is guaranteed. If the dashboard appears incorrect, I can send a report to the admin.';
    if(/\b(wallet|phantom|sol|solana|connect)\b/.test(q))return 'The project is intended for Solana. Never share your wallet recovery phrase or private key. The team will never need them. For a wallet or transaction problem, please send a support ticket to the admin.';
    if(/\b(register|registration|join|community form)\b/.test(q))return 'Use the Join the Community section on the website. It is a free community-interest form, not a token purchase, investment or wallet-registration form.';
    if(/\b(official|affiliated|zubeen garg|permission|rights)\b/.test(q))return 'ZUBEEN (ZG) is an independent, unofficial fan tribute. It is not affiliated with, endorsed by or authorized by Zubeen Garg, his family, estate or representatives.';
    if(/\b(contact|email|admin|team|social)\b/.test(q))return 'You can use the Contact section on the website. If your issue needs personal attention, use the Send to admin form below and include an email address for a reply.';
    if(/\b(website|blank|not loading|error|bug|broken|problem|issue|not working)\b/.test(q))return 'I can’t diagnose that reliably from chat alone. Please send the details using the admin support form below, including what page you were using and what happened.';
    return null;
  };
  const send=(text)=>{const trimmed=text.trim();if(!trimmed)return;addMessage(trimmed,'user');const reply=answer(trimmed);if(reply){addMessage(reply,'bot');if(/\b(wallet|phantom|transaction|bug|broken|not working|error)\b/i.test(trimmed))showEscalation(trimmed);}else{addMessage('I’m not confident I can solve this automatically. I can forward your question to the admin team. Please complete the support form below.','bot');showEscalation(trimmed);}};
  chatForm.addEventListener('submit',event=>{event.preventDefault();const value=input.value;input.value='';send(value);});
  document.querySelectorAll('[data-chat-question]').forEach(button=>button.addEventListener('click',()=>send(button.getAttribute('data-chat-question')||'')));
  ticketForm.addEventListener('submit',async event=>{
    event.preventDefault();const status=document.getElementById('support-form-status');const submit=ticketForm.querySelector('button[type="submit"]');
    if(!ticketForm.reportValidity())return;submit.disabled=true;submit.textContent='Sending…';status.textContent='Sending your support request…';
    try{const data=new URLSearchParams(new FormData(ticketForm));const response=await fetch('/',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:data.toString()});if(!response.ok)throw new Error('Submission failed');status.textContent='Your support request has been submitted. The admin team can review it in Netlify Forms.';ticketForm.reset();addMessage('Your support request was submitted to the admin inbox. Please keep an eye on your email for a reply.','bot');}
    catch(error){status.textContent='Could not submit right now. Please use the Contact section to send your message.';}
    finally{submit.disabled=false;submit.textContent='Send to admin';}
  });
})();
