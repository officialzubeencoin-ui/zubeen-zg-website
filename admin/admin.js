(() => {
  'use strict';

  const MODULES = {
    dashboard: 'Executive Dashboard',
    intelligence: 'Executive Intelligence Dashboard',
    customers: 'Customer Management',
    inbox: 'Support Inbox',
    token: 'Token Monitor',
    launch: 'Launch Control',
    website: 'Website Management',
    security: 'Security Centre',
    settings: 'Settings',
    team: 'Identity & Access',
    finance: 'Financial Control Centre',
    marketing: 'Marketing & Social Media',
    notifications: 'Notification Centre'
  };

  const state = {
    configured: false,
    user: null,
    integrations: {},
    activeModule: 'dashboard',
    overview: null,
    submissions: [],
    customerFilters: { q: '', category: '', status: '', approval: '', verification: '' },
    inboxCategory: 'all',
    inboxStatus: '',
    selectedInboxId: null,
    countdownTick: null,
    websiteSection: 'homepage',
    websiteData: null,
    securityData: null,
    settingsData: null,
    notificationTimer: null,
    notificationUnread: 0
  };

  // Safe DOM construction helper (never parses untrusted HTML)
  function el(tag, attrs, children) {
    const node = document.createElement(tag);
    if (attrs) {
      for (const [key, val] of Object.entries(attrs)) {
        if (val == null || val === false) continue;
        if (key === 'class') node.className = val;
        else if (key === 'text') node.textContent = String(val);
        else if (key === 'checked') node.checked = Boolean(val);
        else if (key === 'value') node.value = String(val);
        else if (key.startsWith('on') && typeof val === 'function') {
          node.addEventListener(key.slice(2).toLowerCase(), val);
        } else {
          node.setAttribute(key, String(val));
        }
      }
    }
    if (children != null) {
      const list = Array.isArray(children) ? children : [children];
      for (const child of list) {
        if (child == null || child === false) continue;
        if (typeof child === 'string' || typeof child === 'number') {
          node.appendChild(document.createTextNode(String(child)));
        } else {
          node.appendChild(child);
        }
      }
    }
    return node;
  }

  function svgEl(tag, attrs, children) {
    const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
    if (attrs) {
      for (const [k, v] of Object.entries(attrs)) {
        node.setAttribute(k, String(v));
      }
    }
    if (children) {
      for (const child of children) node.appendChild(child);
    }
    return node;
  }

  function fmtDate(iso) {
    if (!iso) return '—';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return String(iso);
    return d.toLocaleString('en-IN', {
      timeZone: 'Asia/Kolkata',
      dateStyle: 'medium',
      timeStyle: 'short'
    }) + ' IST';
  }

  function statusLabel(status) {
    if (status === 'in_progress') return 'In Progress';
    if (status === 'resolved') return 'Resolved';
    return 'Pending';
  }

  function categoryLabel(cat) {
    if (cat === 'community') return 'Community';
    if (cat === 'support') return 'Support';
    return 'Contact';
  }

  function canEdit() {
    return state.user && ['super_admin', 'moderator', 'helper'].includes(state.user.role);
  }

  function isSuperAdmin() {
    return state.user && state.user.role === 'super_admin';
  }

  function toast(message, isError = false) {
    const region = document.getElementById('toast-region');
    if (!region) return;
    const item = el('div', { class: isError ? 'toast toast-error' : 'toast', text: message });
    region.appendChild(item);
    setTimeout(() => {
      item.remove();
    }, 4200);
  }

  async function api(url, options = {}) {
    const res = await fetch(url, {
      credentials: 'same-origin',
      cache: 'no-store',
      headers: {
        'X-Zubeen-Admin': '1',
        ...(options.body ? { 'Content-Type': 'application/json' } : {}),
        ...(options.headers || {})
      },
      ...options
    });
    const contentType = res.headers.get('content-type') || '';
    const data = contentType.includes('application/json') ? await res.json() : await res.text();
    if (!res.ok) {
      if (res.status === 401 && !url.startsWith('/api/admin/auth/')) {
        state.user = null;
        showAuthGate({ configured: true, authenticated: false, totpRequired: false });
      }
      const msg = (data && data.error) || `Request failed (${res.status})`;
      throw new Error(msg);
    }
    return data;
  }

  function confirmAction(title, message) {
    return new Promise(resolve => {
      const modal = document.getElementById('confirm-modal');
      const titleEl = document.getElementById('confirm-title');
      const msgEl = document.getElementById('confirm-message');
      const cancelBtn = document.getElementById('confirm-cancel');
      const acceptBtn = document.getElementById('confirm-accept');

      titleEl.textContent = title;
      msgEl.textContent = message;
      modal.hidden = false;

      const cleanup = result => {
        modal.hidden = true;
        cancelBtn.removeEventListener('click', onCancel);
        acceptBtn.removeEventListener('click', onAccept);
        resolve(result);
      };
      const onCancel = () => cleanup(false);
      const onAccept = () => cleanup(true);

      cancelBtn.addEventListener('click', onCancel);
      acceptBtn.addEventListener('click', onAccept);
    });
  }

  // ==================== IST CLOCK & SIDEBAR ====================
  function updateIstClock() {
    const clock = document.getElementById('live-clock');
    if (!clock) return;
    clock.textContent = new Date().toLocaleTimeString('en-IN', {
      timeZone: 'Asia/Kolkata',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false
    }) + ' IST';
  }

  function toggleSidebar(open) {
    const sidebar = document.getElementById('admin-sidebar');
    const backdrop = document.getElementById('sidebar-backdrop');
    const toggle = document.getElementById('sidebar-toggle');
    if (!sidebar || !backdrop) return;
    sidebar.classList.toggle('open', open);
    backdrop.hidden = !open;
    if (toggle) toggle.setAttribute('aria-expanded', String(open));
  }

  function closeDrawer() {
    document.getElementById('record-drawer').hidden = true;
    document.getElementById('drawer-backdrop').hidden = true;
  }

  function openRecordDrawer(item) {
    const drawer = document.getElementById('record-drawer');
    const backdrop = document.getElementById('drawer-backdrop');
    const body = document.getElementById('drawer-body');
    document.getElementById('drawer-kicker').textContent = `${categoryLabel(item.category).toUpperCase()} RECORD`;
    document.getElementById('drawer-title').textContent = item.name || 'Submission';
    body.replaceChildren();

    const metaCard = el('div', { class: 'collection-card' }, [
      el('div', { class: 'panel-head' }, [
        el('span', { class: `status-pill status-${item.status}`, text: statusLabel(item.status) }),
        el('span', { class: 'kpi-sub', text: fmtDate(item.createdAt) })
      ]),
      el('div', null, [el('strong', { text: 'Email: ' }), el('span', { text: item.email })]),
      item.cityOrTown ? el('div', null, [el('strong', { text: 'City / Town: ' }), el('span', { text: item.cityOrTown })]) : null,
      item.phone ? el('div', null, [el('strong', { text: 'Phone: ' }), el('span', { text: item.phone })]) : null,
      item.country ? el('div', null, [el('strong', { text: 'Country: ' }), el('span', { text: item.country })]) : null,
      el('div', null, [el('strong', { text: 'Approval: ' }), el('span', { text: item.approvalStatus || 'pending' }), el('strong', { text: ' · Verification: ' }), el('span', { text: item.verificationStatus || 'unverified' })]),
      item.interest ? el('div', null, [el('strong', { text: 'Interest: ' }), el('span', { text: item.interest })]) : null,
      item.subject ? el('div', null, [el('strong', { text: 'Subject: ' }), el('span', { text: item.subject })]) : null,
      item.message ? el('div', { class: 'message-bubble', text: item.message }) : null
    ]);
    body.appendChild(metaCard);

    if (canEdit()) {
      body.appendChild(buildRecordActionForm(item, updated => {
        openRecordDrawer(updated);
        loadModuleData();
      }));
    }

    body.appendChild(buildTimelineSection(item));
    backdrop.hidden = false;
    drawer.hidden = false;
  }

  function openGreetingComposer(item) {
    const email = String(item.email || '').trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      toast('This member does not have a valid email address.', true);
      return;
    }
    const name = String(item.name || 'there').trim().slice(0, 80);
    const subject = 'Welcome to the ZUBEEN Community';
    const body = [
      `Hello ${name},`,
      '',
      'Welcome to the ZUBEEN (ZG) community!',
      '',
      'We are happy to have you with us. This is an independent, unofficial community fan-tribute project inspired by Zubeen Garg and Assamese culture.',
      '',
      'Stay connected with our community and follow the official website for published updates.',
      '',
      'A Legacy That Lives Through Community.',
      '',
      'Warm regards,',
      'ZUBEEN Community Team',
      'officialzubeencoin@gmail.com'
    ].join('\n');
    const params = new URLSearchParams({
      view: 'cm',
      fs: '1',
      to: email,
      su: subject,
      body,
      authuser: 'officialzubeencoin@gmail.com'
    });
    window.open(`https://mail.google.com/mail/?${params.toString()}`, '_blank', 'noopener,noreferrer');
    toast('Gmail greeting draft opened. Review it and press Send in Gmail.');
  }

  function buildRecordActionForm(item, onUpdated) {
    const statusSelect=el('select',null,[['pending','Pending'],['in_progress','In Progress'],['resolved','Resolved']].map(([v,l])=>el('option',{value:v,text:l})));
    statusSelect.value=item.status||'pending';
    const approvalSelect=el('select',null,[['pending','Awaiting review'],['approved','Approved'],['rejected','Rejected']].map(([v,l])=>el('option',{value:v,text:l})));
    approvalSelect.value=item.approvalStatus||'pending';
    const verificationSelect=el('select',null,[['unverified','Unverified'],['verified','Verified'],['flagged','Flagged']].map(([v,l])=>el('option',{value:v,text:l})));
    verificationSelect.value=item.verificationStatus||'unverified';
    const noteInput=el('textarea',{placeholder:'Add private internal team note…'});
    const replyInput=el('textarea',{placeholder:'Record an authorized admin communication…'});
    const saveBtn=el('button',{type:'button',class:'btn-gold',text:'Save Profile Updates'});
    saveBtn.addEventListener('click',async()=>{
      const payload={};
      if(statusSelect.value!==(item.status||'pending'))payload.status=statusSelect.value;
      if(item.category==='community'&&approvalSelect.value!==(item.approvalStatus||'pending'))payload.approvalStatus=approvalSelect.value;
      if(item.category==='community'&&verificationSelect.value!==(item.verificationStatus||'unverified'))payload.verificationStatus=verificationSelect.value;
      if(noteInput.value.trim())payload.note=noteInput.value.trim();
      if(replyInput.value.trim())payload.reply=replyInput.value.trim();
      if(!Object.keys(payload).length){toast('No changes to save.',true);return;}
      saveBtn.disabled=true;
      try{const res=await api('/api/admin/submissions/'+encodeURIComponent(item.id),{method:'PATCH',body:JSON.stringify(payload)});toast('Member profile and activity history updated.');onUpdated(res.item);}
      catch(err){toast(err.message,true);}finally{saveBtn.disabled=false;}
    });
    const mailLink=el('a',{class:'btn-secondary btn-sm',href:'mailto:'+encodeURIComponent(item.email||''),text:'Compose Email'});
    const fields=[el('div',{class:'field-group'},[el('label',{text:'Record Status'}),statusSelect])];
    if(item.category==='community'){
      fields.push(el('div',{class:'field-group'},[el('label',{text:'Registration Decision'}),approvalSelect]));
      fields.push(el('div',{class:'field-group'},[el('label',{text:'Member Verification'}),verificationSelect]));
    }
    return el('div',{class:'collection-card'},[
      el('h3',{class:'panel-title',text:'Profile Management & Communication'}),
      ...fields,
      el('div',{class:'field-group'},[el('label',{text:'Internal Notes'}),noteInput]),
      el('div',{class:'field-group'},[el('label',{text:'Communication History Entry'}),replyInput]),
      el('div',{class:'action-row'},[saveBtn,mailLink])
    ]);
  }

  function buildTimelineSection(item) {
    const notes = item.notes || [];
    const replies = item.replies || [];
    const history = item.history || [];

    const container = el('div', { class: 'collection-card' }, [
      el('h3', { class: 'panel-title', text: 'Thread History & Internal Notes' })
    ]);

    if (replies.length) {
      container.appendChild(el('strong', { text: 'Admin Replies' }));
      container.appendChild(el('ul', { class: 'timeline-list' }, replies.map(r =>
        el('li', { class: 'timeline-item' }, [
          el('div', { class: 'timeline-meta', text: `${r.actor} · ${fmtDate(r.at)}` }),
          el('div', { text: r.text })
        ])
      )));
    }

    if (notes.length) {
      container.appendChild(el('strong', { text: 'Internal Notes' }));
      container.appendChild(el('ul', { class: 'timeline-list' }, notes.map(n =>
        el('li', { class: 'timeline-item' }, [
          el('div', { class: 'timeline-meta', text: `${n.actor} · ${fmtDate(n.at)}` }),
          el('div', { text: n.text })
        ])
      )));
    }

    container.appendChild(el('strong', { text: 'Audit Timeline' }));
    container.appendChild(el('ul', { class: 'timeline-list' }, history.map(h =>
      el('li', { class: 'timeline-item' }, [
        el('div', { class: 'timeline-meta', text: `${h.action} · ${h.actor} · ${fmtDate(h.at)}` }),
        el('div', { text: h.detail })
      ])
    )));

    return container;
  }

  // ==================== AUTH GATE & SHELL MODES ====================
  function hideBootScreen() {
    const boot = document.getElementById('boot-screen');
    if (boot) boot.hidden = true;
  }

  function showAuthGate(status) {
    hideBootScreen();
    state.configured = Boolean(status.configured);
    document.getElementById('app-shell').hidden = true;
    const gate = document.getElementById('auth-gate');
    gate.hidden = false;

    const unconf = document.getElementById('auth-unconfigured');
    const form = document.getElementById('login-form');
    const helperForm = document.getElementById('helper-login-form');
    const totpGroup = document.getElementById('login-totp-group');
    const title = document.getElementById('auth-title');

    if (!status.configured) {
      title.textContent = 'Server Configuration Required';
      unconf.hidden = false;
      form.hidden = true;
      if (helperForm) helperForm.hidden = true;
    } else {
      title.textContent = 'Administrator Sign In';
      unconf.hidden = true;
      form.hidden = false;
      if (helperForm) helperForm.hidden = false;
      totpGroup.hidden = !status.totpRequired;
    }
  }

  function showAppShell(status) {
    hideBootScreen();
    state.configured = true;
    state.user = status.user;
    state.integrations = status.integrations || {};
    document.getElementById('auth-gate').hidden = true;
    document.getElementById('app-shell').hidden = false;
    document.getElementById('config-banner').hidden = true;
    document.getElementById('sidebar-role').textContent = (status.user.role || 'admin').replace('_', ' ').toUpperCase();
    document.getElementById('sidebar-email').textContent = status.user.displayName || status.user.email || '';
    document.querySelectorAll('.nav-item').forEach(btn => {
      const mod = btn.dataset.module;
      btn.hidden = status.user.role === 'helper' ? !['dashboard', 'inbox', 'website', 'notifications'].includes(mod) : (mod === 'team' && status.user.role !== 'super_admin');
    });
    const logoutBtn = document.getElementById('logout-btn');
    if (logoutBtn) logoutBtn.textContent = 'Sign Out';

    const hashModule = window.location.hash.replace('#', '').trim();
    if (MODULES[hashModule]) state.activeModule = hashModule;
    selectModule(state.activeModule);
    refreshNotificationBadge();
    if(state.notificationTimer)clearInterval(state.notificationTimer);
    state.notificationTimer=setInterval(async()=>{await refreshNotificationBadge();if(state.activeModule==='notifications')loadModuleData();},20000);
  }

  function showLockedShell(status) {
    hideBootScreen();
    state.configured = false;
    state.user = null;
    state.integrations = status.integrations || {};
    document.getElementById('auth-gate').hidden = true;
    document.getElementById('app-shell').hidden = false;
    document.getElementById('config-banner').hidden = false;
    document.getElementById('sidebar-role').textContent = 'CONFIG REQUIRED';
    document.getElementById('sidebar-email').textContent = 'Protected APIs Locked (503)';
    document.getElementById('badge-customers').textContent = '—';
    document.getElementById('badge-open-tickets').textContent = '—';
    const logoutBtn = document.getElementById('logout-btn');
    if (logoutBtn) logoutBtn.textContent = 'Auth Setup';

    const hashModule = window.location.hash.replace('#', '').trim();
    if (MODULES[hashModule]) state.activeModule = hashModule;
    selectModule(state.activeModule);
  }

  function selectModule(mod) {
    if (!MODULES[mod]) mod = 'dashboard';
    if (state.user?.role === 'helper' && !['dashboard', 'inbox', 'website', 'notifications'].includes(mod)) mod = 'dashboard';
    if (state.user?.role !== 'super_admin' && mod === 'team') mod = 'dashboard';
    if (state.countdownTick) {
      clearInterval(state.countdownTick);
      state.countdownTick = null;
    }
    state.activeModule = mod;
    window.location.hash = `#${mod}`;
    document.getElementById('module-title').textContent = MODULES[mod];

    document.querySelectorAll('.nav-item').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.module === mod);
    });
    toggleSidebar(false);
    loadModuleData();
  }

  async function refreshSidebarBadges() {
    if (!state.user) return null;
    try {
      const ov = await api('/api/admin/overview');
      state.overview = ov;
      document.getElementById('badge-customers').textContent = String(ov.counts.total);
      document.getElementById('badge-open-tickets').textContent = String(ov.counts.openTickets);
      return ov;
    } catch {
      return null;
    }
  }

  async function fetchPublicJson(url, fallback) {
    try {
      const r = await fetch(url, { cache: 'no-store' });
      if (!r.ok) return fallback;
      return await r.json();
    } catch {
      return fallback;
    }
  }

  function buildLockedNotice(title, detail) {
    return el('div', { class: 'notice-panel notice-warn' }, [
      el('div', { class: 'notice-head' }, [
        el('h2', { text: title }),
        el('span', { class: 'status-pill status-pending', text: 'Locked · Auth Configuration Required' })
      ]),
      el('p', { text: detail }),
      el('div', { class: 'action-row', style: 'margin-top:12px' }, [
        el('button', { type: 'button', class: 'btn-secondary btn-sm', text: 'Open Security Setup Checklist', onClick: () => selectModule('security') }),
        el('a', { class: 'btn-gold btn-sm', href: '/admin/cms.html', text: 'Open Decap CMS (GitHub)' })
      ])
    ]);
  }

  async function loadModuleData() {
    const root = document.getElementById('module-root');
    root.replaceChildren(el('div', { class: 'panel-card', text: 'Loading module data…' }));

    // When server authentication is not configured yet, load ONLY public read-only data
    // and keep all protected admin APIs locked (zero auth bypass, zero customer data exposed).
    if (!state.user) {
      try {
        if (state.activeModule === 'intelligence') {
          root.replaceChildren(buildLockedNotice('Executive Intelligence Locked', 'Community records, financial reports and operational activity require an authenticated administrator session.'));
        } else if (state.activeModule === 'notifications') {
          root.replaceChildren(buildLockedNotice('Notification Centre Locked', 'Sign in to view protected operational notifications.'));
        } else if (state.activeModule === 'dashboard') {
          const [market, timer] = await Promise.all([
            fetchPublicJson('/api/market-data', { status: 'Unavailable' }),
            fetchPublicJson('/_data/launch-timer.json', { launch_date: '', launch_time: '20:00', status: 'idle' })
          ]);
          renderLockedDashboard(root, market, timer);
        } else if (state.activeModule === 'customers') {
          root.replaceChildren(buildLockedNotice(
            'Customer Management Locked',
            'Community registrations, contact inquiries, internal notes, and CSV/JSON exports are protected server-side (HTTP 503). Configure ADMIN_EMAIL, ADMIN_PASSWORD_HASH (or ADMIN_PASSWORD), and ADMIN_SESSION_SECRET to unlock authenticated access.'
          ));
        } else if (state.activeModule === 'inbox') {
          root.replaceChildren(buildLockedNotice(
            'Support Inbox Locked',
            'Customer support escalations and contact messages are stored securely on the server and remain locked until administrator credentials are configured and signed in.'
          ));
        } else if (state.activeModule === 'token') {
          const market = await fetchPublicJson('/api/market-data', { status: 'Unavailable' });
          renderTokenMonitor(root, market);
        } else if (state.activeModule === 'launch') {
          const timer = await fetchPublicJson('/_data/launch-timer.json', { launch_date: '', launch_time: '20:00', status: 'idle' });
          renderLaunchControl(root, timer);
        } else if (state.activeModule === 'website') {
          const [homepage, announcements, gallery, faq, collaborators] = await Promise.all([
            fetchPublicJson('/_data/homepage.json', {}),
            fetchPublicJson('/_data/announcements.json', { items: [] }),
            fetchPublicJson('/_data/gallery.json', { items: [] }),
            fetchPublicJson('/_data/faq.json', { items: [] }),
            fetchPublicJson('/_data/collaborators.json', { items: [] })
          ]);
          state.websiteData = { homepage, announcements, gallery, faq, collaborators };
          renderWebsiteManagement(root);
        } else if (state.activeModule === 'finance') {
          root.replaceChildren(buildLockedNotice('Financial Control Centre Locked', 'Wallet settings, fee records and monthly reports require an authenticated administrator session.'));
        } else if (state.activeModule === 'marketing') {
          root.replaceChildren(buildLockedNotice('Marketing & Social Media Locked', 'Campaign plans, content drafts and social metrics are protected and require an authenticated staff account with Marketing module access.'));
        } else if (state.activeModule === 'security') {
          renderLockedSecurityCentre(root);
        } else if (state.activeModule === 'settings') {
          renderLockedSettings(root);
        }
      } catch (err) {
        root.replaceChildren(el('div', { class: 'notice-panel notice-warn' }, [
          el('h2', { text: 'Unable to load public module preview' }),
          el('p', { text: err.message })
        ]));
      }
      return;
    }

    try {
      if (state.activeModule === 'notifications') {
        const data = await api('/api/admin/notifications');
        renderNotificationCentre(root, data);
      } else if (state.activeModule === 'intelligence') {
        const [ov, financeResult] = await Promise.allSettled([api('/api/admin/overview'), api('/api/admin/financial')]);
        if (ov.status !== 'fulfilled') throw ov.reason;
        renderExecutiveIntelligence(root, ov.value, financeResult.status === 'fulfilled' ? financeResult.value : null);
      } else if (state.activeModule === 'dashboard') {
        const ov = await api('/api/admin/overview');
        state.overview = ov;
        document.getElementById('badge-customers').textContent = String(ov.counts.total);
        document.getElementById('badge-open-tickets').textContent = String(ov.counts.openTickets);
        renderDashboard(root, ov);
      } else if (state.activeModule === 'customers') {
        const [data] = await Promise.all([api('/api/admin/submissions'), refreshSidebarBadges()]);
        state.submissions = data.items || [];
        renderCustomers(root);
      } else if (state.activeModule === 'inbox') {
        const [data] = await Promise.all([api('/api/admin/submissions'), refreshSidebarBadges()]);
        state.submissions = data.items || [];
        renderInbox(root);
      } else if (state.activeModule === 'token') {
        const [ov, market] = await Promise.all([refreshSidebarBadges(), api('/api/market-data').catch(() => null)]);
        renderTokenMonitor(root, ov?.market || market);
      } else if (state.activeModule === 'launch') {
        const ov = await refreshSidebarBadges();
        renderLaunchControl(root, ov?.timer || {});
      } else if (state.activeModule === 'website') {
        const data = await api('/api/admin/website');
        state.websiteData = data;
        renderWebsiteManagement(root);
      } else if (state.activeModule === 'security') {
        const data = await api('/api/admin/security');
        state.securityData = data;
        renderSecurityCentre(root, data);
      } else if (state.activeModule === 'settings') {
        const data = await api('/api/admin/settings');
        state.settingsData = data;
        renderSettings(root, data);
      } else if (state.activeModule === 'team') {
        const [data, security] = await Promise.all([api('/api/admin/helpers'), api('/api/admin/security').catch(() => ({ auditLogs: [] }))]);
        renderTeamAccess(root, data.items || [], security.auditLogs || security.logs || [], data.roles || []);
      } else if (state.activeModule === 'finance') {
        const data = await api('/api/admin/financial');
        renderFinancialCentre(root, data);
      } else if (state.activeModule === 'marketing') {
        const data = await api('/api/admin/marketing');
        renderMarketingCentre(root, data);
      }
    } catch (err) {
      root.replaceChildren(el('div', { class: 'notice-panel notice-warn' }, [
        el('h2', { text: 'Unable to load module' }),
        el('p', { text: err.message })
      ]));
    }
  }


  function renderMarketingCentre(root,data){
    const metrics=data.metrics||{},posts=data.posts||[],campaigns=data.campaigns||[],canManage=Boolean(data.canManage);
    const field=(label,type='text',value='')=>{const input=el('input',{type,value:String(value??'')});return {input,node:el('div',{class:'field-group'},[el('label',{text:label}),input])};};
    const metric=(platform,key)=>Number(metrics[platform]?.[key]||0);
    const totalFollowers=['instagram','facebook','x'].reduce((n,p)=>n+metric(p,'followers'),0);
    const kpis=[['TOTAL FOLLOWERS',totalFollowers.toLocaleString('en-IN'),'Combined manually entered'],['ACTIVE CAMPAIGNS',campaigns.filter(x=>x.status!=='archived').length,'Campaign workspace'],['CONTENT QUEUE',posts.filter(x=>x.status==='scheduled').length,'Scheduled items'],['DRAFT POSTS',posts.filter(x=>x.status==='draft').length,'Ready for review']];
    const socialAccounts=data.socialAccounts||[];const accountInputs={};const accountRows=socialAccounts.map((account)=>{const display=field(account.platform.toUpperCase()+' DISPLAY NAME','text',account.displayName);const handle=field(account.platform.toUpperCase()+' HANDLE','text',account.handle);const url=field(account.platform.toUpperCase()+' PROFILE URL','url',account.profileUrl);accountInputs[account.platform]={display,handle,url};return el('section',{class:'marketing-channel'},[el('div',{class:'marketing-channel-head'},[el('strong',{text:account.platform.toUpperCase()}),el('span',{class:'marketing-channel-status',text:'NOT AUTHORIZED'})]),display.node,handle.node,url.node,el('a',{href:account.profileUrl,target:'_blank',rel:'noopener noreferrer',class:'marketing-note',text:'Open public profile'})]);});const accountSave=el('button',{type:'button',class:'marketing-btn',text:'Save official account profiles',disabled:!data.canManageAccounts});accountSave.addEventListener('click',async()=>{accountSave.disabled=true;try{const accounts=Object.entries(accountInputs).map(([platform,v])=>({platform,displayName:v.display.input.value,handle:v.handle.input.value,profileUrl:v.url.input.value}));await api('/api/admin/marketing/social-accounts',{method:'PUT',body:JSON.stringify({accounts})});toast('Official profile records saved. API authorization is still required for live account access.');renderMarketingCentre(root,await api('/api/admin/marketing'));}catch(e){toast(e.message,true);accountSave.disabled=!data.canManageAccounts;}});const accountPanel=el('section',{class:'marketing-card'},[el('div',{class:'marketing-card-head'},[el('h2',{text:'Official Social Account Manager'}),el('span',{class:'marketing-data-source',text:'SUPER ADMIN ONLY'})]),el('p',{class:'marketing-note',text:'Manage the official public profile identities here. These records do not grant login, publishing or analytics access. Official platform OAuth/API credentials must be configured separately before accounts can be authorized.'}),el('div',{class:'marketing-channel-grid'},accountRows),accountSave]);
    const header=el('section',{class:'marketing-hero'},[el('div',{class:'marketing-hero-copy'},[el('p',{class:'marketing-eyebrow',text:'ZUBEEN GROWTH OPERATIONS'}),el('h1',{text:'Marketing Command Centre'}),el('p',{text:'Plan campaigns, organize content and track social performance in one workspace.'}),el('div',{class:'marketing-platform-pills'},['INSTAGRAM','FACEBOOK','X'].map(x=>el('span',{text:x})))]),el('div',{class:'marketing-hero-orbit'},[el('div',{class:'marketing-orbit-ring'}),el('div',{class:'marketing-orbit-core',text:'ZG'})])]);
    const statGrid=el('div',{class:'marketing-kpis'},kpis.map(([label,value,sub])=>el('section',{class:'marketing-stat'},[el('span',{text:label}),el('strong',{text:String(value)}),el('small',{text:sub})])));
    const chartBars=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'].map((m,i)=>el('div',{class:'marketing-bar-col'},[el('div',{class:'marketing-bar',style:'--bar:'+([22,34,29,48,42,65,55,72,58,82,68,94][i])+'%'}),el('small',{text:m})]));
    const performance=el('section',{class:'marketing-card marketing-performance'},[el('div',{class:'marketing-card-head'},[el('div',null,[el('p',{class:'marketing-eyebrow',text:'AUDIENCE INSIGHTS'}),el('h2',{text:'Social performance overview'})]),el('span',{class:'marketing-data-source',text:data.metricsSource==='manually entered'?'MANUAL DATA':'NO LIVE CONNECTION'})]),el('div',{class:'marketing-chart'},chartBars),el('p',{class:'marketing-note',text:'Decorative planning visual only. No live analytics provider is connected; update platform metrics below to display verified account figures.'})]);
    const channelCards=[['instagram','Instagram'],['facebook','Facebook'],['x','X']].map(([key,label])=>el('section',{class:'marketing-channel'},[el('div',{class:'marketing-channel-head'},[el('strong',{text:label}),el('span',{class:'marketing-channel-dot'})]),el('div',{class:'marketing-channel-numbers'},[['FOLLOWERS',metric(key,'followers')],['REACH',metric(key,'reach')],['ENGAGEMENT',metric(key,'engagement')+'%']].map(([k,v])=>el('div',null,[el('small',{text:k}),el('b',{text:String(v)})]))),el('span',{class:'marketing-channel-status',text:'METRICS '+(data.metricsSource==='manually entered'?'UPDATED MANUALLY':'NOT CONNECTED')})]));
    const metricsFields={};const metricInputs=['instagram','facebook','x'].map(p=>{const fs=['followers','reach','engagement'].map(k=>{const f=field(p.toUpperCase()+' '+k,'number',metric(p,k));f.input.min='0';f.input.step='any';metricsFields[p+'_'+k]=f.input;return f.node;});return el('div',{class:'marketing-metric-group'},[el('h3',{text:p.toUpperCase()}),...fs]);});
    const saveMetrics=el('button',{type:'button',class:'marketing-btn',text:'Save social metrics',disabled:!canManage});saveMetrics.addEventListener('click',async()=>{try{const payload={};for(const p of ['instagram','facebook','x'])payload[p]={followers:Number(metricsFields[p+'_followers'].value),reach:Number(metricsFields[p+'_reach'].value),engagement:Number(metricsFields[p+'_engagement'].value)};await api('/api/admin/marketing/metrics',{method:'PUT',body:JSON.stringify(payload)});toast('Social metrics saved.');const fresh=await api('/api/admin/marketing');renderMarketingCentre(root,fresh);}catch(e){toast(e.message,true);}});
    const metricPanel=el('section',{class:'marketing-card'},[el('div',{class:'marketing-card-head'},[el('h2',{text:'Social account metrics'}),el('span',{class:'marketing-data-source',text:'MANUAL ENTRY'})]),el('p',{class:'marketing-note',text:'Enter figures from your professional account insights. These are clearly labelled as manually entered until an official analytics integration is connected.'}),el('div',{class:'marketing-metrics-form'},metricInputs),saveMetrics]);
    const postPlatform=el('select',null,['instagram','facebook','x'].map(x=>el('option',{value:x,text:x.toUpperCase()}))),postCaption=el('textarea',{rows:'4',placeholder:'Write your post caption…'}),postStatus=el('select',null,[el('option',{value:'draft',text:'Save as draft'}),el('option',{value:'scheduled',text:'Add to schedule'} )]),postDate=field('SCHEDULE DATE & TIME','datetime-local');
    const savePost=el('button',{type:'button',class:'marketing-btn',text:'Save content'});savePost.addEventListener('click',async()=>{try{const r=await api('/api/admin/marketing/posts',{method:'POST',body:JSON.stringify({platform:postPlatform.value,caption:postCaption.value,status:postStatus.value,scheduledAt:postDate.input.value?new Date(postDate.input.value).toISOString():''})});toast('Content saved to '+r.item.status+' queue.');const fresh=await api('/api/admin/marketing');renderMarketingCentre(root,fresh);}catch(e){toast(e.message,true);}});
    const postPanel=el('section',{class:'marketing-card'},[el('p',{class:'marketing-eyebrow',text:'CONTENT STUDIO'}),el('h2',{text:'Create social post'}),el('div',{class:'marketing-post-form'},[el('div',{class:'field-group'},[el('label',{text:'PLATFORM'}),postPlatform]),el('div',{class:'field-group'},[el('label',{text:'CAPTION'}),postCaption]),el('div',{class:'field-group'},[el('label',{text:'STATUS'}),postStatus]),postDate.node]),el('div',{class:'marketing-actions'},[savePost])]);
    const postRows=posts.map(p=>el('article',{class:'marketing-post-row'},[el('div',{class:'marketing-post-badge',text:p.platform.toUpperCase()}),el('div',{class:'marketing-post-copy'},[el('strong',{text:p.caption.slice(0,130)}),el('small',{text:(p.status||'draft').toUpperCase()+' · '+(p.scheduledAt?new Date(p.scheduledAt).toLocaleString():'Not scheduled')})]),el('span',{class:'marketing-status',text:p.status.toUpperCase()})]));
    const queue=el('section',{class:'marketing-card'},[el('div',{class:'marketing-card-head'},[el('h2',{text:'Content calendar & queue'}),el('span',{class:'marketing-data-source',text:posts.length+' ITEMS'})]),...(postRows.length?postRows:[el('p',{class:'marketing-note',text:'No posts yet. Create a draft or add a scheduled item.'})])]);
    const campaignName=field('CAMPAIGN NAME'),objective=field('OBJECTIVE'),campaignPlatform=el('select',null,['instagram','facebook','x','multi'].map(x=>el('option',{value:x,text:x.toUpperCase()}))),createCampaign=el('button',{type:'button',class:'marketing-btn marketing-btn-outline',text:'Create campaign'});createCampaign.addEventListener('click',async()=>{try{await api('/api/admin/marketing/campaigns',{method:'POST',body:JSON.stringify({name:campaignName.input.value,objective:objective.input.value,platform:campaignPlatform.value})});toast('Campaign created.');const fresh=await api('/api/admin/marketing');renderMarketingCentre(root,fresh);}catch(e){toast(e.message,true);}});
    const campaignPanel=el('section',{class:'marketing-card'},[el('p',{class:'marketing-eyebrow',text:'CAMPAIGN MANAGER'}),el('h2',{text:'Campaign workspace'}),el('div',{class:'marketing-campaign-form'},[campaignName.node,objective.node,el('div',{class:'field-group'},[el('label',{text:'CHANNEL'}),campaignPlatform])]),createCampaign,...(campaigns.length?campaigns.map(x=>el('div',{class:'marketing-campaign-row'},[el('strong',{text:x.name}),el('span',{text:x.platform.toUpperCase()+' · '+x.status.toUpperCase()})])):[el('p',{class:'marketing-note',text:'No campaigns created yet.'})])]);
    root.replaceChildren(header,statGrid,el('div',{class:'marketing-grid'},[
      el('div',{class:'marketing-main-col'},[accountPanel,performance,el('div',{class:'marketing-channel-grid'},channelCards),metricPanel,postPanel,queue]),
      el('aside',{class:'marketing-side-col'},[
        campaignPanel,
        el('section',{class:'marketing-card marketing-reminder'},[
          el('span',{class:'marketing-reminder-icon',text:'✦'}),
          el('h3',{text:'Publish responsibly'}),
          el('p',{text:'This centre stores drafts and scheduling plans. It does not publish to Instagram, Facebook or X automatically. Connect approved platform APIs before enabling direct publishing.'})
        ])
      ])
    ]));
  }

  function renderFinancialCentre(root,data){
    const s=data.settings||{},a=s.allocation||{creator:40,operations:30,marketing:20,community:10},canManage=Boolean(data.canManage);
    const field=(label,value,type)=>{const input=el('input',{type:type||'text',value:value==null?'':String(value)});return {node:el('div',{class:'field-group'},[el('label',{text:label}),input]),input};};
    const card=(title,body)=>el('section',{class:'panel-card finance-card'},[el('h2',{class:'panel-title',text:title}),body]);
    const creator=field('Creator fee wallet public address',s.creatorWallet),treasury=field('Project treasury public address',s.treasuryWallet),alloc={};
    const allocNodes=['creator','operations','marketing','community'].map(k=>{const f=field(k+' allocation (%)',a[k],'number');f.input.min='0';f.input.max='100';f.input.step='1';alloc[k]=f.input;return f.node;});
    const save=el('button',{type:'button',class:'btn-gold',text:'Save wallet settings',disabled:!canManage});
    save.addEventListener('click',async()=>{save.disabled=true;try{const r=await api('/api/admin/financial/settings',{method:'PUT',body:JSON.stringify({creatorWallet:creator.input.value.trim(),treasuryWallet:treasury.input.value.trim(),allocation:Object.fromEntries(Object.entries(alloc).map(([k,v])=>[k,Number(v.value)]))})});toast('Financial settings saved.');renderFinancialCentre(root,{...data,settings:r.settings});}catch(e){toast(e.message,true);save.disabled=false;}});
    const wallets=card('Wallets & Fee Allocation',el('div',{class:'finance-form-grid'},[creator.node,treasury.node,...allocNodes,el('p',{class:'panel-desc',text:'Use public Solana addresses only. Creator and treasury addresses must differ. Allocation must total 100%. Private keys and recovery phrases are never requested.'}),el('div',{class:'action-row'},[save])]));
    const kind=el('select',null,[el('option',{value:'fee_receipt',text:'Creator fee receipt'}),el('option',{value:'expense',text:'Project expense'})]),category=el('select',null,['operations','marketing','community','other'].map(k=>el('option',{value:k,text:k})));
    const amount=field('Amount','0','number');amount.input.min='0.000000001';amount.input.step='any';const currency=el('select',null,['SOL','INR','USD'].map(k=>el('option',{value:k,text:k})));
    const date=field('Date (YYYY-MM-DD)',new Date().toISOString().slice(0,10)),description=field('Description / source',''),signature=field('Solana transaction signature (optional)','');
    const categoryWrap=el('div',{class:'field-group'},[el('label',{text:'Expense category'}),category]);categoryWrap.hidden=true;kind.addEventListener('change',()=>{categoryWrap.hidden=kind.value!=='expense';});
    const add=el('button',{type:'button',class:'btn-gold',text:'Record entry',disabled:!canManage});add.addEventListener('click',async()=>{add.disabled=true;try{await api('/api/admin/financial/entries',{method:'POST',body:JSON.stringify({kind:kind.value,category:category.value,amount:Number(amount.input.value),currency:currency.value,date:date.input.value,description:description.input.value,signature:signature.input.value})});toast('Entry recorded and audit-logged.');renderFinancialCentre(root,await api('/api/admin/financial'));}catch(e){toast(e.message,true);add.disabled=false;}});
    const entryCard=card('Record Verified Fees & Expenses',el('div',{class:'finance-form-grid'},[el('div',{class:'field-group'},[el('label',{text:'Entry type'}),kind]),categoryWrap,amount.node,el('div',{class:'field-group'},[el('label',{text:'Currency'}),currency]),date.node,description.node,signature.node,el('p',{class:'panel-desc',text:'Manual entries must be reconciled against platform records and receipts. SOL, INR and USD are reported separately; no live balance or profit is inferred.'}),el('div',{class:'action-row'},[add])]));
    const month=field('Reporting month (YYYY-MM)',new Date().toISOString().slice(0,7)),notes=field('Report notes','');
    const publish=el('button',{type:'button',class:'btn-gold',text:'Publish monthly report',disabled:!canManage});publish.addEventListener('click',async()=>{if(!await confirmAction('Publish monthly report','Publish '+month.input.value+' publicly? Published reports cannot be silently overwritten.'))return;publish.disabled=true;try{await api('/api/admin/financial/reports',{method:'POST',body:JSON.stringify({month:month.input.value,notes:notes.input.value})});toast('Monthly report published.');renderFinancialCentre(root,await api('/api/admin/financial'));}catch(e){toast(e.message,true);publish.disabled=false;}});
    const reportCard=card('Monthly Report Publication',el('div',{class:'finance-form-grid'},[month.node,notes.node,el('p',{class:'panel-desc',text:'Creates a dated public snapshot from entries recorded for the selected month.'}),el('div',{class:'action-row'},[publish])]));
    const entries=(data.entries||[]).slice(0,30);
    const table=el('div',{class:'table-wrap'});
    const tableNode=el('table',{class:'data-table'});
    const thead=el('thead');
    const headerRow=el('tr');
    ['Date','Type','Description','Amount','Currency','Transaction'].forEach(t=>headerRow.appendChild(el('th',{text:t})));
    thead.appendChild(headerRow);
    const tbody=el('tbody');
    entries.forEach(r=>{
      const row=el('tr');
      row.appendChild(el('td',{text:r.date}));
      row.appendChild(el('td',{text:r.kind==='fee_receipt'?'Creator fee':'Expense'}));
      row.appendChild(el('td',{text:r.description}));
      row.appendChild(el('td',{text:String(r.amount)}));
      row.appendChild(el('td',{text:r.currency}));
      row.appendChild(el('td',null,r.signature?el('a',{href:'https://explorer.solana.com/tx/'+encodeURIComponent(r.signature),target:'_blank',rel:'noopener',text:'View'}):'—'));
      tbody.appendChild(row);
    });
    tableNode.append(thead,tbody);
    table.appendChild(tableNode);
    const ledger=card('Recent Ledger Entries ('+entries.length+')',table);
    const reports=(data.reports||[]).map(r=>el('div',{class:'collection-card'},[el('div',{class:'panel-head'},[el('strong',{text:r.month}),el('span',{class:'status-pill status-ok',text:r.status})]),el('p',{class:'panel-desc',text:'Published '+fmtDate(r.publishedAt)+' · Creator fees '+r.creatorFeesSol+' SOL · '+r.entryCount+' source entries'})]));
    const archive=card('Report Archive',reports.length?el('div',null,reports):el('p',{class:'panel-desc',text:'No monthly reports published yet.'}));
    root.replaceChildren(el('div',{class:'notice-panel notice-warn'},[el('strong',{text:'Manual verification required'}),el('p',{text:'Only record confirmed creator-fee receipts and real expenses. Published reports are public snapshots. This module does not connect to wallet signing or infer balances.'})]),wallets,...(canManage?[entryCard,reportCard]:[]),ledger,archive,el('div',{class:'action-row'},[el('a',{class:'btn-secondary btn-sm',href:'/financial-transparency.html',target:'_blank',rel:'noopener',text:'Open public transparency page'})]));
  }

  function renderLockedDashboard(root, market, timer) {
    const kpis = el('section', { class: 'kpi-grid' }, [
      el('div', { class: 'kpi-card' }, [
        el('p', { class: 'kpi-label', text: 'Community Registrations' }),
        el('p', { class: 'kpi-value', text: 'LOCKED' }),
        el('p', { class: 'kpi-sub', text: 'Sign in required to read records' })
      ]),
      el('div', { class: 'kpi-card' }, [
        el('p', { class: 'kpi-label', text: 'Contact Requests' }),
        el('p', { class: 'kpi-value', text: 'LOCKED' }),
        el('p', { class: 'kpi-sub', text: 'Protected server-side (503)' })
      ]),
      el('div', { class: 'kpi-card' }, [
        el('p', { class: 'kpi-label', text: 'Support Tickets' }),
        el('p', { class: 'kpi-value', text: 'LOCKED' }),
        el('p', { class: 'kpi-sub', text: 'Protected server-side (503)' })
      ]),
      el('div', { class: 'kpi-card' }, [
        el('p', { class: 'kpi-label', text: 'Launch Timer Status' }),
        el('p', { class: 'kpi-value', text: (timer?.status || 'idle').toUpperCase() }),
        el('p', { class: 'kpi-sub', text: timer?.launch_date ? `${timer.launch_date} · ${timer.launch_time} IST` : 'Date not scheduled' })
      ])
    ]);

    const m = market || {};
    const tokenConfigured = Boolean(m.mint && m.wallet && m.wallet !== 'Not configured');
    const tokenCard = el('div', { class: 'panel-card' }, [
      el('div', { class: 'panel-head' }, [
        el('div', null, [
          el('h2', { class: 'panel-title', text: 'Verified Token Monitor Summary (Public Read-Only)' }),
          el('p', { class: 'panel-desc', text: 'Live status from /api/market-data without inventing figures.' })
        ]),
        el('button', { type: 'button', class: 'btn-secondary btn-sm', text: 'Open Monitor', onClick: () => selectModule('token') })
      ]),
      el('div', { class: 'collection-card' }, [
        el('div', { class: 'panel-head' }, [
          el('strong', { text: 'Monitor Readiness' }),
          el('span', {
            class: `status-pill ${tokenConfigured ? 'status-ok' : 'status-pending'}`,
            text: tokenConfigured ? 'Public Addresses Set' : 'Configuration Required'
          })
        ]),
        el('div', null, [el('strong', { text: 'Feed Status: ' }), el('span', { text: m.status || 'Configuration required' })]),
        el('div', null, [el('strong', { text: 'Price (USD): ' }), el('span', { class: 'mono-value', text: m.price || 'Awaiting valid mint' })]),
        el('div', null, [el('strong', { text: 'Mint: ' }), el('span', { class: 'mono-value', text: m.mint || 'Not configured' })])
      ])
    ]);

    const setupCard = buildLockedNotice(
      'Private Telemetry & Audit Activity Locked',
      'Submission analytics, customer records, and audit logs stay hidden while security environment variables are missing. Open Security Centre to review the required variables, or open Decap CMS to edit public GitHub site content.'
    );

    root.replaceChildren(kpis, el('div', { class: 'grid-2' }, [tokenCard, setupCard]));
  }

  async function renderLockedSecurityCentre(root) {
    // Re-check the authoritative server status when opening Security Centre.
    // A failed initial status request must not leave a configured server looking unconfigured.
    try {
      const liveStatus = await api('/api/admin/auth/status');
      state.integrations = liveStatus.integrations || state.integrations || {};
      if (liveStatus.configured) {
        showAuthGate(liveStatus);
        return;
      }
    } catch (err) {
      // Keep the secure locked view if the server status cannot be verified.
    }

    const isConfigured = Boolean(state.integrations.adminAuth);
    const statusGrid = el('section', { class: 'kpi-grid' }, [
      el('div', { class: 'kpi-card' }, [
        el('p', { class: 'kpi-label', text: 'Admin Auth Status' }),
        el('p', { class: 'kpi-value', text: isConfigured ? 'CONFIGURED' : 'NOT SET' }),
        el('p', { class: 'kpi-sub', text: isConfigured ? 'Server credentials detected; administrator sign-in required' : 'Set ADMIN_EMAIL, PASSWORD_HASH & SESSION_SECRET' })
      ]),
      el('div', { class: 'kpi-card' }, [
        el('p', { class: 'kpi-label', text: 'Two-Factor Auth (TOTP)' }),
        el('p', { class: 'kpi-value', text: state.integrations.twoFactorTotp ? 'ACTIVE' : 'OPTIONAL' }),
        el('p', { class: 'kpi-sub', text: 'Set ADMIN_TOTP_SECRET to enforce 6-digit codes' })
      ]),
      el('div', { class: 'kpi-card' }, [
        el('p', { class: 'kpi-label', text: 'Protected Admin APIs' }),
        el('p', { class: 'kpi-value', text: isConfigured ? 'AUTH REQUIRED' : 'LOCKED' }),
        el('p', { class: 'kpi-sub', text: isConfigured ? 'Sign in to access protected admin APIs' : 'Returning HTTP 503 with zero data exposure' })
      ]),
      el('div', { class: 'kpi-card' }, [
        el('p', { class: 'kpi-label', text: 'GitHub OAuth (CMS)' }),
        el('p', { class: 'kpi-value', text: state.integrations.githubOAuth ? 'READY' : 'ENV NEEDED' }),
        el('p', { class: 'kpi-sub', text: 'Decap CMS available at /admin/cms.html' })
      ])
    ]);

    const envCard = el('div', { class: 'panel-card' }, [
      el('div', { class: 'panel-head' }, [
        el('h2', { class: 'panel-title', text: 'Required Host Environment Variables' }),
        el('span', { class: `status-pill ${isConfigured ? 'status-ok' : 'status-pending'}`, text: isConfigured ? 'Server Configured' : 'Configuration Required' })
      ]),
      el('p', { class: 'panel-desc', text: isConfigured ? 'Server credentials are present. Return to Administrator Sign In to authenticate.' : 'Add these variables in your server environment and restart the app to unlock Administrator Sign In:' }),
      el('ul', { class: 'env-list' }, [
        el('li', null, [el('code', { text: 'ADMIN_EMAIL' }), ' — Authorized administrator email address']),
        el('li', null, [el('code', { text: 'ADMIN_PASSWORD_HASH' }), ' (or ', el('code', { text: 'ADMIN_PASSWORD' }), ') — Salted scrypt hash (scrypt$salt$hex)']),
        el('li', null, [el('code', { text: 'ADMIN_SESSION_SECRET' }), ' — Random HMAC signing key (16+ characters)']),
        el('li', null, [el('code', { text: 'ADMIN_TOTP_SECRET' }), ' — Not required; two-factor authentication is disabled'])
      ])
    ]);

    const rbacCard = buildRbacMatrixCard();
    const lockedLogs = buildLockedNotice(
      'Audit Logs, Login History & Backup Locked',
      'Audit trails, login IP records, and database backup downloads require active authentication.'
    );
    const signInBtn = el('button', { type: 'button', class: 'btn-gold', text: 'Recheck & Open Administrator Sign In', onClick: async () => { try { const liveStatus = await api('/api/admin/auth/status'); if (liveStatus.configured) showAuthGate(liveStatus); else toast('Admin credentials are not configured on the server.', true); } catch (err) { toast(err.message || 'Could not verify server status.', true); } } });
    root.replaceChildren(statusGrid, envCard, ...(isConfigured ? [signInBtn] : []), rbacCard, lockedLogs);
  }

  function renderLockedSettings(root) {
    const connectionItems = [
      ['Persistent Disk Store (private_data/)', Boolean(state.integrations.persistentDiskStore), 'Active'],
      ['External Hosted DB (Firebase/Cloud SQL)', false, 'Not configured (declined)'],
      ['Server Admin Authentication', Boolean(state.integrations.adminAuth), 'Configuration Required'],
      ['Two-Factor Authentication (TOTP)', Boolean(state.integrations.twoFactorTotp), 'Optional'],
      ['GitHub OAuth (Decap CMS)', Boolean(state.integrations.githubOAuth), 'Needs GITHUB_CLIENT_ID/SECRET']
    ];

    const connCard = el('div', { class: 'panel-card' }, [
      el('h2', { class: 'panel-title', text: 'Public Integration Readiness' }),
      el('p', { class: 'panel-desc', text: 'Profile preferences and full RPC/SMTP diagnostics unlock after server authentication is configured.' }),
      el('div', { class: 'table-wrap', style: 'margin-top:14px' }, [
        el('table', { class: 'data-table' }, [
          el('thead', null, [el('tr', null, [el('th', { text: 'Integration' }), el('th', { text: 'Status' })])]),
          el('tbody', null, connectionItems.map(([label, ok, alt]) => el('tr', null, [
            el('td', { text: label }),
            el('td', null, [
              el('span', {
                class: `status-pill ${ok ? 'status-ok' : 'status-pending'}`,
                text: ok ? 'Connected / Active' : alt
              })
            ])
          ])))
        ])
      ])
    ]);

    root.replaceChildren(connCard);
  }

  // ==================== REAL-TIME NOTIFICATION CENTRE ====================
  function updateNotificationBadge(count){
    state.notificationUnread=Math.max(0,Number(count)||0);
    const badge=document.getElementById('badge-notifications');
    if(badge){badge.textContent=state.notificationUnread>99?'99+':String(state.notificationUnread);badge.hidden=state.notificationUnread===0;}
    const bell=document.getElementById('notification-bell');
    const count=document.getElementById('notification-bell-count');
    if(bell)bell.setAttribute('aria-label',state.notificationUnread+' unread notifications');
    if(count){count.textContent=state.notificationUnread>99?'99+':String(state.notificationUnread);count.hidden=state.notificationUnread===0;}
  }
  async function refreshNotificationBadge(){
    if(!state.user)return;
    try{const data=await api('/api/admin/notifications');updateNotificationBadge(data.unreadCount);}
    catch{}
  }
  function renderNotificationCentre(root,data){
    updateNotificationBadge(data.unreadCount);
    const items=Array.isArray(data.items)?data.items:[];
    const filter=el('select',{class:'notification-filter'},[
      el('option',{value:'all',text:'All notifications'}),
      el('option',{value:'unread',text:'Unread only'})
    ]);
    const list=el('div',{class:'notification-list'});
    const markAll=el('button',{type:'button',class:'btn-gold btn-sm',text:'Mark all as read'});
    const draw=()=>{
      const shown=items.filter(x=>filter.value==='all'||!x.read);
      list.replaceChildren(...(shown.length?shown.map(item=>{
        const row=el('article',{class:'notification-row '+(item.read?'is-read':'is-unread')},[
          el('div',{class:'notification-mark '+(item.level==='warning'?'is-warning':'')}),
          el('div',{class:'notification-copy'},[
            el('div',{class:'notification-meta'},[el('span',{class:'notification-kind',text:String(item.kind||'event').toUpperCase()}),el('time',{text:fmtDate(item.at)})]),
            el('strong',{text:item.title||'Notification'}),
            el('p',{text:item.detail||'No additional details.'})
          ]),
          !item.read?el('button',{type:'button',class:'btn-secondary btn-sm',text:'Mark read',onClick:async()=>{try{await api('/api/admin/notifications/read',{method:'POST',body:JSON.stringify({ids:[item.id]})});item.read=true;updateNotificationBadge(Math.max(0,state.notificationUnread-1));draw();}catch(err){toast(err.message,true);}}}):el('span',{class:'notification-read-label',text:'READ'})
        ]);
        row.addEventListener('click',e=>{if(e.target.closest('button'))return;if(item.href&&item.href.startsWith('#'))selectModule(item.href.slice(1));});
        return row;
      }):[el('div',{class:'notification-empty'},[el('strong',{text:'You are all caught up'}),el('p',{text:'New registrations, support requests and important admin events will appear here automatically.'})])]));
    };
    filter.addEventListener('change',draw);
    markAll.addEventListener('click',async()=>{markAll.disabled=true;try{await api('/api/admin/notifications/read',{method:'POST',body:JSON.stringify({all:true})});items.forEach(x=>x.read=true);updateNotificationBadge(0);draw();toast('All notifications marked as read.');}catch(err){toast(err.message,true);}finally{markAll.disabled=false;}});
    const header=el('section',{class:'notification-hero'},[
      el('div',null,[el('p',{class:'notification-kicker',text:'ZG / OPERATIONS SIGNALS'}),el('h2',{text:'Notification Centre'}),el('p',{text:'New community registrations, support requests and important administrative events.'})]),
      el('div',{class:'notification-live'},[el('i'),el('span',{text:'AUTO-REFRESH · 20 SEC'})])
    ]);
    root.replaceChildren(header,el('section',{class:'notification-toolbar'},[
      el('div',{class:'notification-summary'},[el('strong',{text:String(data.unreadCount||0)}),el('span',{text:'UNREAD ALERTS'})]),
      filter,markAll
    ]),list,el('p',{class:'notification-footnote',text:'Notifications are generated from saved server records and audit logs. Financial notifications reflect entries recorded by an administrator; they do not indicate blockchain payment confirmation.'}));
    draw();
  }

  // ==================== EXECUTIVE INTELLIGENCE ====================
  function renderExecutiveIntelligence(root, ov, finance) {
    const counts = ov.counts || {};
    const growthData = ov.registrationGrowth || {};
    const pendingApprovals = Number(ov.pendingApprovals ?? 0);
    const openSupport = Number(counts.supportOpen ?? 0);
    const growth = [Number(growthData.today ?? 0), Number(growthData.week ?? 0), Number(growthData.month ?? 0)];
    const total = Number(counts.registrations ?? 0);
    const reports = finance?.reports || [];
    const latest = reports.find(x => x.status === 'published') || null;
    const alerts = [];
    if (pendingApprovals) alerts.push({ level: 'warn', title: pendingApprovals + ' member approvals pending', detail: 'Community registrations awaiting review.' });
    if (openSupport) alerts.push({ level: 'warn', title: openSupport + ' support requests open', detail: 'Unresolved support conversations need attention.' });
    if (!latest) alerts.push({ level: 'info', title: 'No published monthly finance report', detail: 'Publish a reviewed monthly report in Financial Control Centre.' });
    alerts.push({ level: 'info', title: 'Website analytics not connected', detail: 'Visitor and traffic metrics are unavailable until an analytics provider is connected.' });

    const card = (label, value, sub, cls='') => el('section', { class: 'intel-stat '+cls }, [
      el('span', { class: 'intel-label', text: label }),
      el('strong', { class: 'intel-value', text: String(value) }),
      el('small', { class: 'intel-sub', text: sub })
    ]);
    const header = el('section', { class: 'intel-hero' }, [
      el('div', null, [
        el('p', { class: 'intel-kicker', text: 'ZG / OPERATIONS INTELLIGENCE' }),
        el('h2', { text: 'Executive Intelligence' }),
        el('p', { text: 'A consolidated operational picture from saved community, support and finance records.' })
      ]),
      el('div', { class: 'intel-live' }, [el('i'), el('span', { text: 'LIVE DATA · IST' })])
    ]);
    const stats = el('div', { class: 'intel-stats' }, [
      card('TOTAL COMMUNITY', total.toLocaleString('en-IN'), 'Persisted registrations'),
      card('NEW TODAY', growth[0], 'Registrations today · IST'),
      card('NEW THIS WEEK', growth[1], 'Registrations this week'),
      card('NEW THIS MONTH', growth[2], 'Registrations this month'),
      card('PENDING APPROVALS', pendingApprovals, 'Awaiting Super Admin review', 'intel-warn'),
      card('OPEN SUPPORT', openSupport, 'Unresolved support requests', 'intel-purple')
    ]);
    const chart = (title, source) => {
      const points = Array.isArray(source) ? source.map(v=>Number(v)||0) : [0,0,0,0,0,0,0];
      const max = Math.max(1,...points), width=360, height=118, pad=12;
      const denominator = Math.max(points.length - 1, 1);
      const path = points.map((v,i)=>`${i?'L':'M'} ${pad+i*(width-2*pad)/denominator} ${height-pad-(v/max)*(height-2*pad)}`).join(' ');
      const svg = svgEl('svg',{viewBox:'0 0 360 118',class:'intel-line',role:'img','aria-label':title+' registration trend'},[
        svgEl('line',{x1:12,y1:106,x2:348,y2:106,stroke:'rgba(255,255,255,.12)'}),
        svgEl('path',{d:path,fill:'none',stroke:'#c6ff45','stroke-width':'3','stroke-linecap':'round','stroke-linejoin':'round'}),
        ...points.map((v,i)=>svgEl('circle',{cx:pad+i*(width-2*pad)/denominator,cy:height-pad-(v/max)*(height-2*pad),r:3.5,fill:'#c6ff45'}))
      ]);
      return el('section',{class:'intel-panel'},[
        el('div',{class:'intel-panel-head'},[el('h3',{text:title}),el('span',{text:'REGISTRATIONS'})]),
        svg,
        el('div',{class:'intel-chart-foot'},[el('span',{text:points.length+' intervals'}),el('strong',{text:points.reduce((a,b)=>a+b,0)+' total'})])
      ]);
    };
    const growthPanel=el('div',{class:'intel-grid-two'},[
      chart('Daily growth · 7 days',growthData.daily),
      chart('Weekly growth · 4 weeks',growthData.weekly),
      chart('Monthly growth · 6 months',growthData.monthly)
    ]);
    const financePanel=el('section',{class:'intel-panel'},[
      el('div',{class:'intel-panel-head'},[el('h3',{text:'Financial overview'}),el('span',{text:finance?'SAVED RECORDS':'RESTRICTED'})]),
      el('div',{class:'intel-finance-row'},[
        el('div',null,[el('small',{text:'PUBLISHED MONTHLY REPORTS'}),el('strong',{text:String(reports.length)})]),
        el('div',null,[el('small',{text:'LATEST REPORT'}),el('strong',{text:latest?.month||'Not published'})]),
        el('div',null,[el('small',{text:'CREATOR FEES (SOL)'}),el('strong',{text:latest?String(latest.creatorFeesSol??0):'—'})])
      ]),
      el('p',{class:'intel-muted',text:finance?'Figures reflect published reports only. Open Financial Control Centre for report details.':'Your role cannot view finance records, or the finance service is unavailable.'})
    ]);
    const trafficPanel=el('section',{class:'intel-panel'},[
      el('div',{class:'intel-panel-head'},[el('h3',{text:'Website traffic & visitors'}),el('span',{class:'intel-status-off',text:'NOT CONNECTED'})]),
      el('div',{class:'intel-traffic-empty'},[el('strong',{text:'— Visitors'}),el('p',{text:'Connect Google Analytics 4 or another approved analytics source to display visitors, sessions, sources and page views. No traffic figures are being fabricated.'})])
    ]);
    const activity=Array.isArray(ov.recentActivity)?ov.recentActivity:[];
    const activityPanel=el('section',{class:'intel-panel'},[
      el('div',{class:'intel-panel-head'},[el('h3',{text:'Live project activity'}),el('span',{text:activity.length+' EVENTS'})]),
      el('div',{class:'intel-activity'},activity.length?activity.slice(0,8).map(x=>el('div',{class:'intel-activity-row'},[
        el('i'),el('div',null,[el('strong',{text:x.action||'Activity'}),el('p',{text:(x.detail||x.target||'System event')+' · '+(x.actor||'System')}),el('small',{text:x.at?new Date(x.at).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'}):'Timestamp unavailable'})])
      ])): [el('p',{class:'intel-muted',text:'No activity events have been recorded yet.'})])
    ]);
    const alertPanel=el('section',{class:'intel-panel'},[
      el('div',{class:'intel-panel-head'},[el('h3',{text:'Important alerts & notifications'}),el('span',{text:alerts.length+' ITEMS'})]),
      el('div',{class:'intel-alerts'},alerts.map(a=>el('div',{class:'intel-alert '+a.level},[el('i'),el('div',null,[el('strong',{text:a.title}),el('p',{text:a.detail})])])))
    ]);
    root.replaceChildren(header,stats,growthPanel,financePanel,trafficPanel,el('div',{class:'intel-grid-two'},[activityPanel,alertPanel]));
  }

  // ==================== 1. EXECUTIVE DASHBOARD ====================
  function renderDashboard(root, ov) {
    const c = ov.counts;
    const totalSafe = Math.max(c.total, 1);

    const kpis = el('section', { class: 'kpi-grid' }, [
      el('div', { class: 'kpi-card' }, [
        el('p', { class: 'kpi-label', text: 'Community Registrations' }),
        el('p', { class: 'kpi-value', text: String(c.registrations) }),
        el('p', { class: 'kpi-sub', text: 'Verified form records' })
      ]),
      el('div', { class: 'kpi-card' }, [
        el('p', { class: 'kpi-label', text: 'Contact Requests' }),
        el('p', { class: 'kpi-value', text: String(c.contacts) }),
        el('p', { class: 'kpi-sub', text: 'General & partnership inquiries' })
      ]),
      el('div', { class: 'kpi-card' }, [
        el('p', { class: 'kpi-label', text: 'Open / Resolved Tickets' }),
        el('p', { class: 'kpi-value', text: `${c.openTickets} / ${c.resolved}` }),
        el('p', { class: 'kpi-sub', text: `${c.supportTotal} support escalations` })
      ]),
      el('div', { class: 'kpi-card' }, [
        el('p', { class: 'kpi-label', text: 'Launch Timer Status' }),
        el('p', { class: 'kpi-value', text: (ov.timer?.status || 'idle').toUpperCase() }),
        el('p', { class: 'kpi-sub', text: ov.timer?.launch_date ? `${ov.timer.launch_date} · ${ov.timer.launch_time} IST` : 'Date not scheduled' })
      ])
    ]);

    // SVG Category Chart
    const svgBars = [
      { label: 'Community', value: c.registrations, x: 35, fill: '#D6B46A' },
      { label: 'Contact', value: c.contacts, x: 145, fill: '#C7CBD1' },
      { label: 'Support', value: c.supportTotal, x: 255, fill: '#C49A45' }
    ];
    const maxVal = Math.max(1, c.registrations, c.contacts, c.supportTotal);
    const svg = svgEl('svg', { class: 'svg-chart', viewBox: '0 0 360 155', role: 'img', 'aria-label': 'Submissions by category chart' }, [
      svgEl('line', { x1: '20', y1: '122', x2: '340', y2: '122', stroke: 'rgba(199,203,209,0.2)', 'stroke-width': '1' }),
      ...svgBars.flatMap(bar => {
        const h = Math.round((bar.value / maxVal) * 84);
        const y = 122 - h;
        return [
          svgEl('rect', { x: bar.x, y, width: '68', height: Math.max(h, 4), rx: '4', fill: bar.fill }),
          svgEl('text', { x: bar.x + 34, y: Math.max(y - 6, 14), 'text-anchor': 'middle', fill: '#F5F3ED', 'font-size': '12', 'font-family': 'JetBrains Mono' }, [document.createTextNode(String(bar.value))]),
          svgEl('text', { x: bar.x + 34, y: '142', 'text-anchor': 'middle', fill: '#C7CBD1', 'font-size': '11', 'font-family': 'DM Sans' }, [document.createTextNode(bar.label)])
        ];
      })
    ]);

    // SVG Ticket Status Donut Ring
    const donutRadius = 46;
    const donutCirc = 2 * Math.PI * donutRadius;
    const segments = [
      { label: 'Pending', value: c.pending, color: '#E2A94B' },
      { label: 'In Progress', value: c.inProgress, color: '#D6B46A' },
      { label: 'Resolved', value: c.resolved, color: '#53B987' }
    ];
    let arcOffset = 0;
    const donutCircles = [
      svgEl('circle', { cx: '66', cy: '66', r: donutRadius, fill: 'none', stroke: 'rgba(199,203,209,0.12)', 'stroke-width': '14' })
    ];
    if (c.total > 0) {
      for (const seg of segments) {
        if (!seg.value) continue;
        const frac = seg.value / c.total;
        const dash = frac * donutCirc;
        donutCircles.push(svgEl('circle', {
          cx: '66',
          cy: '66',
          r: donutRadius,
          fill: 'none',
          stroke: seg.color,
          'stroke-width': '14',
          'stroke-dasharray': `${dash} ${donutCirc - dash}`,
          'stroke-dashoffset': String(-arcOffset),
          transform: 'rotate(-90 66 66)'
        }));
        arcOffset += dash;
      }
    }
    donutCircles.push(
      svgEl('text', { x: '66', y: '63', 'text-anchor': 'middle', fill: '#F5F3ED', 'font-size': '18', 'font-weight': '800', 'font-family': 'Manrope' }, [document.createTextNode(String(c.total))]),
      svgEl('text', { x: '66', y: '80', 'text-anchor': 'middle', fill: '#8E939D', 'font-size': '9', 'font-family': 'JetBrains Mono' }, [document.createTextNode('TOTAL')])
    );
    const donutSvg = svgEl('svg', { class: 'donut-svg', viewBox: '0 0 132 132', role: 'img', 'aria-label': 'Ticket status donut chart' }, donutCircles);

    const breakdownCard = el('div', { class: 'panel-card' }, [
      el('div', { class: 'panel-head' }, [
        el('div', null, [
          el('h2', { class: 'panel-title', text: 'Record & Ticket Distribution' }),
          el('p', { class: 'panel-desc', text: 'Live breakdown of persisted submissions and queue resolution.' })
        ])
      ]),
      el('div', { class: 'chart-bars' }, [
        buildBarRow('Pending Review', c.pending, totalSafe, 'chart-fill'),
        buildBarRow('In Progress', c.inProgress, totalSafe, 'chart-fill chart-fill-silver'),
        buildBarRow('Resolved', c.resolved, totalSafe, 'chart-fill chart-fill-success')
      ]),
      el('div', { class: 'viz-grid', style: 'margin-top:14px' }, [
        el('div', { class: 'svg-chart-wrap' }, [svg]),
        el('div', { class: 'donut-wrap' }, [
          donutSvg,
          el('div', { class: 'donut-legend' }, segments.map(s => el('div', { class: 'legend-item' }, [
            el('span', { class: 'legend-dot', style: `background:${s.color}` }),
            el('span', { text: `${s.label}: ${s.value}` })
          ])))
        ])
      ])
    ]);

    const m = ov.market || {};
    const tokenConfigured = Boolean(m.mint && m.wallet && m.wallet !== 'Not configured');
    const tokenCard = el('div', { class: 'panel-card' }, [
      el('div', { class: 'panel-head' }, [
        el('div', null, [
          el('h2', { class: 'panel-title', text: 'Verified Token Monitor Summary' }),
          el('p', { class: 'panel-desc', text: 'Read-only Solana RPC and DexScreener status.' })
        ]),
        el('button', { type: 'button', class: 'btn-secondary btn-sm', text: 'Open Monitor', onClick: () => selectModule('token') })
      ]),
      el('div', { class: 'collection-card' }, [
        el('div', { class: 'panel-head' }, [
          el('strong', { text: 'Monitor Readiness' }),
          el('span', {
            class: `status-pill ${tokenConfigured ? 'status-ok' : 'status-pending'}`,
            text: tokenConfigured ? 'Public Addresses Set' : 'Configuration Required'
          })
        ]),
        el('div', null, [el('strong', { text: 'Feed Status: ' }), el('span', { text: m.status || 'Configuration required' })]),
        el('div', null, [el('strong', { text: 'Price (USD): ' }), el('span', { class: 'mono-value', text: m.price || 'Awaiting valid mint' })]),
        el('div', null, [el('strong', { text: 'Verified Supply: ' }), el('span', { class: 'mono-value', text: m.supply || 'Not available' })]),
        el('div', null, [el('strong', { text: 'Admin Wallet Holdings: ' }), el('span', { class: 'mono-value', text: m.holdings || 'Not available' })]),
        el('div', null, [el('strong', { text: 'Mint: ' }), el('span', { class: 'mono-value', text: m.mint || 'Not configured' })])
      ]),
      el('div', { class: 'action-row' }, [
        el('button', { type: 'button', class: 'btn-secondary btn-sm', text: 'Manage Customer Records', onClick: () => selectModule('customers') }),
        el('button', { type: 'button', class: 'btn-secondary btn-sm', text: 'Launch Control (IST)', onClick: () => selectModule('launch') })
      ])
    ]);

    const logs = ov.recentActivity || [];
    const activityCard = el('div', { class: 'panel-card' }, [
      el('div', { class: 'panel-head' }, [
        el('div', null, [
          el('h2', { class: 'panel-title', text: 'Recent Admin Activity' }),
          el('p', { class: 'panel-desc', text: 'Immutable audit trail of authenticated actions.' })
        ]),
        el('button', { type: 'button', class: 'btn-secondary btn-sm', text: 'View Security Logs', onClick: () => selectModule('security') })
      ]),
      logs.length
        ? el('div', { class: 'table-wrap' }, [
            el('table', { class: 'data-table' }, [
              el('thead', null, [el('tr', null, [
                el('th', { text: 'Time (IST)' }),
                el('th', { text: 'Actor' }),
                el('th', { text: 'Action' }),
                el('th', { text: 'Detail' })
              ])]),
              el('tbody', null, logs.map(log => el('tr', null, [
                el('td', { text: fmtDate(log.at) }),
                el('td', { text: `${log.actor} (${log.role})` }),
                el('td', { class: 'mono-value', text: log.action }),
                el('td', { text: log.detail || log.target })
              ])))
            ])
          ])
        : el('p', { class: 'kpi-sub', text: 'No administrative actions logged yet.' })
    ]);

    const quickActions = el('section', { class: 'panel-card quick-actions-card' }, [
      el('div', { class: 'panel-head' }, [
        el('div', null, [
          el('h2', { class: 'panel-title', text: 'Operations Quick Launch' }),
          el('p', { class: 'panel-desc', text: 'Jump directly to common Command Centre tasks.' })
        ])
      ]),
      el('div', { class: 'quick-actions-grid' }, [
        el('button', { type: 'button', class: 'quick-action', onClick: () => selectModule('customers') }, [
          el('span', { class: 'quick-action-icon', text: '01' }),
          el('strong', { text: 'Review Members' }),
          el('small', { text: 'Registrations & records' })
        ]),
        el('button', { type: 'button', class: 'quick-action', onClick: () => selectModule('inbox') }, [
          el('span', { class: 'quick-action-icon', text: '02' }),
          el('strong', { text: 'Open Support Inbox' }),
          el('small', { text: 'Messages & escalations' })
        ]),
        el('button', { type: 'button', class: 'quick-action', onClick: () => selectModule('website') }, [
          el('span', { class: 'quick-action-icon', text: '03' }),
          el('strong', { text: 'Manage Website' }),
          el('small', { text: 'Pages & announcements' })
        ]),
        el('button', { type: 'button', class: 'quick-action', onClick: () => selectModule('security') }, [
          el('span', { class: 'quick-action-icon', text: '04' }),
          el('strong', { text: 'Security & Audit' }),
          el('small', { text: 'Sessions & activity logs' })
        ]),
        el('a', { class: 'quick-action', href: '/api/admin/export?format=csv' }, [
          el('span', { class: 'quick-action-icon', text: 'CSV' }),
          el('strong', { text: 'Export Records' }),
          el('small', { text: 'Download CSV report' })
        ]),
        isSuperAdmin() ? el('a', { class: 'quick-action', href: '/api/admin/backup' }, [
          el('span', { class: 'quick-action-icon', text: 'BK' }),
          el('strong', { text: 'Full Backup' }),
          el('small', { text: 'Download recovery bundle' })
        ]) : null
      ])
    ]);

    root.replaceChildren(kpis, quickActions, el('div', { class: 'grid-2' }, [breakdownCard, tokenCard]), activityCard);
  }

  function buildBarRow(label, value, total, fillClass) {
    const pct = Math.min(100, Math.round((value / Math.max(total, 1)) * 100));
    const fill = el('div', { class: fillClass });
    fill.style.width = `${pct}%`;
    return el('div', { class: 'chart-row' }, [
      el('div', { class: 'chart-row-head' }, [
        el('span', { text: label }),
        el('strong', { text: `${value} (${pct}%)` })
      ]),
      el('div', { class: 'chart-track' }, [fill])
    ]);
  }

  // ==================== 2. CUSTOMER MANAGEMENT ====================
  function renderCustomers(root) {
    const f = state.customerFilters;
    const allMembers = state.submissions.filter(item => item.category === 'community');
    const emailCounts = new Map();
    allMembers.forEach(item => { const key=String(item.email||'').trim().toLowerCase(); if(key) emailCounts.set(key,(emailCounts.get(key)||0)+1); });
    const duplicates = new Set([...emailCounts].filter(([,n])=>n>1).map(([email])=>email));
    const filtered = state.submissions.filter(item => {
      if (f.category && item.category !== f.category) return false;
      if (f.status && item.status !== f.status) return false;
      if (f.approval && (item.approvalStatus || 'pending') !== f.approval) return false;
      if (f.verification && (item.verificationStatus || 'unverified') !== f.verification) return false;
      if (f.q) {
        const q=f.q.toLowerCase();
        if (![item.name,item.email,item.cityOrTown,item.interest,item.subject,item.message].some(v=>String(v||'').toLowerCase().includes(q))) return false;
      }
      return true;
    });
    const mkSelect=(options,value,onChange)=>{const s=el('select',null,options.map(([v,l])=>el('option',{value:v,text:l})));s.value=value||'';s.addEventListener('change',()=>onChange(s.value));return s;};
    const search=el('input',{type:'search',placeholder:'Search member, email, city, interest or message…',value:f.q});
    search.addEventListener('input',()=>{state.customerFilters.q=search.value;renderCustomers(root);});
    const cat=mkSelect([['','All records'],['community','Community members'],['contact','Contact requests'],['support','Support tickets']],f.category,v=>{f.category=v;renderCustomers(root);});
    const approval=mkSelect([['','All approval states'],['pending','Awaiting review'],['approved','Approved'],['rejected','Rejected']],f.approval,v=>{f.approval=v;renderCustomers(root);});
    const verification=mkSelect([['','All verification states'],['unverified','Unverified'],['verified','Verified'],['flagged','Flagged']],f.verification,v=>{f.verification=v;renderCustomers(root);});
    const approved=allMembers.filter(x=>x.approvalStatus==='approved').length;
    const pending=allMembers.filter(x=>(x.approvalStatus||'pending')==='pending').length;
    const verified=allMembers.filter(x=>x.verificationStatus==='verified').length;
    const duplicateRows=allMembers.filter(x=>duplicates.has(String(x.email||'').trim().toLowerCase())).length;
    const stat=(label,value,sub)=>el('section',{class:'crm-stat'},[el('span',{text:label}),el('strong',{text:String(value)}),el('small',{text:sub})]);
    const toolbar=el('div',{class:'crm-toolbar'},[search,cat,approval,verification]);
    const actions=el('div',{class:'crm-export-actions'},[
      el('a',{class:'btn-secondary btn-sm',href:'/api/admin/export?format=csv&category=community',text:'Export CSV'}),
      el('button',{type:'button',class:'btn-secondary btn-sm',text:'Export / Save PDF',onClick:()=>window.print()}),
      el('button',{type:'button',class:'btn-secondary btn-sm',text:'Print member list',onClick:()=>window.print()})
    ]);
    const rows=filtered.map(item=>{
      const isMember=item.category==='community';
      const email=String(item.email||'').trim().toLowerCase();
      const dup=isMember&&email&&duplicates.has(email);
      const approvalStatus=item.approvalStatus||'pending';
      const verifyStatus=item.verificationStatus||'unverified';
      const approveBtn=isMember&&canEdit()?el('button',{type:'button',class:'btn-gold btn-sm',text:'Approve',onClick:()=>updateMemberState(item,{approvalStatus:'approved'},root)}):null;
      const rejectBtn=isMember&&canEdit()?el('button',{type:'button',class:'btn-outline-danger btn-sm',text:'Reject',onClick:()=>updateMemberState(item,{approvalStatus:'rejected'},root)}):null;
      return el('tr',{class:dup?'crm-duplicate-row':''},[
        el('td',null,[el('strong',{text:item.name||'Unnamed member'}),el('div',{class:'kpi-sub',text:item.email||'No email'}),dup?el('span',{class:'crm-duplicate-flag',text:'POSSIBLE DUPLICATE'}):null]),
        el('td',null,[el('span',{class:'status-pill status-'+approvalStatus,text:approvalStatus}),el('div',{class:'kpi-sub',text:verifyStatus.toUpperCase()})]),
        el('td',{text:item.cityOrTown||'—'}),
        el('td',{text:item.interest||'—'}),
        el('td',{text:fmtDate(item.createdAt)}),
        el('td',null,[el('div',{class:'crm-row-actions'},[el('button',{type:'button',class:'btn-secondary btn-sm',text:'Profile',onClick:()=>openRecordDrawer(item)}),approveBtn,rejectBtn])])
      ]);
    });
    const table=filtered.length?el('div',{class:'table-wrap crm-table-wrap'},[el('table',{class:'data-table crm-table'},[
      el('thead',null,[el('tr',null,['MEMBER / EMAIL','MEMBERSHIP STATUS','LOCATION','INTEREST','REGISTERED (IST)','ACTIONS'].map(x=>el('th',{text:x})))]),
      el('tbody',null,rows)
    ])]):el('div',{class:'crm-empty'},[el('strong',{text:'No matching records'}),el('p',{text:'Try changing your search or filters.'})]);
    root.replaceChildren(
      el('section',{class:'crm-hero'},[
        el('div',null,[el('p',{class:'crm-eyebrow',text:'ZUBEEN COMMUNITY OPERATIONS'}),el('h2',{text:'Advanced Customer & Community CRM'}),el('p',{text:'Member profiles, approvals, verification and relationship history in one workspace.'})]),
        el('div',{class:'crm-hero-mark',text:'ZG / CRM'})
      ]),
      el('div',{class:'crm-stats'},[
        stat('TOTAL MEMBERS',allMembers.length,'Community registrations'),
        stat('PENDING APPROVAL',pending,'Awaiting decision'),
        stat('APPROVED',approved,'Accepted registrations'),
        stat('VERIFIED',verified,'Identity status confirmed'),
        stat('POSSIBLE DUPLICATES',duplicateRows,'Matching email addresses')
      ]),
      el('section',{class:'panel-card crm-directory'},[
        el('div',{class:'panel-head'},[el('div',null,[el('h2',{class:'panel-title',text:'Community Directory · '+filtered.length}),el('p',{class:'panel-desc',text:'Open a profile to review submitted details, internal notes, communication records and activity history. Duplicate flags are advisory and require manual review.'})]),actions]),
        toolbar,table
      ])
    );
  }

  async function updateMemberState(item, patch, root) {
    try {
      const result=await api('/api/admin/submissions/'+encodeURIComponent(item.id),{method:'PATCH',body:JSON.stringify(patch)});
      const idx=state.submissions.findIndex(x=>x.id===item.id);
      if(idx>=0) state.submissions[idx]=result.item;
      toast('Member record updated.');
      renderCustomers(root);
    } catch(err) { toast(err.message,true); }
  }

  // ==================== 3. SUPPORT INBOX ====================
  function renderInbox(root) {
    const tabs = [
      { id: 'all', label: 'All Messages' },
      { id: 'community', label: 'Community' },
      { id: 'contact', label: 'Contact' },
      { id: 'support', label: 'Support' }
    ];

    const filtered = state.submissions.filter(s => {
      if (state.inboxCategory !== 'all' && s.category !== state.inboxCategory) return false;
      if (state.inboxStatus && s.status !== state.inboxStatus) return false;
      return true;
    });
    let active = filtered.find(s => s.id === state.selectedInboxId) || filtered[0] || null;
    if (active) state.selectedInboxId = active.id;

    const statusFilter = el('select', { 'aria-label': 'Filter inbox by ticket status' }, [
      el('option', { value: '', text: 'All Statuses' }),
      el('option', { value: 'pending', text: 'Pending' }),
      el('option', { value: 'in_progress', text: 'In Progress' }),
      el('option', { value: 'resolved', text: 'Resolved' })
    ]);
    statusFilter.value = state.inboxStatus;
    statusFilter.addEventListener('change', () => {
      state.inboxStatus = statusFilter.value;
      state.selectedInboxId = null;
      renderInbox(root);
    });

    const tabRow = el('div', { class: 'tab-row' }, [
      ...tabs.map(t => {
        const btn = el('button', {
          type: 'button',
          class: state.inboxCategory === t.id ? 'tab-btn active' : 'tab-btn',
          text: `${t.label} (${t.id === 'all' ? state.submissions.length : state.submissions.filter(s => s.category === t.id).length})`
        });
        btn.addEventListener('click', () => {
          state.inboxCategory = t.id;
          state.selectedInboxId = null;
          renderInbox(root);
        });
        return btn;
      }),
      statusFilter
    ]);

    const listPane = el('div', { class: 'inbox-list' }, filtered.length
      ? filtered.map(item => {
          const card = el('button', {
            type: 'button',
            class: active && active.id === item.id ? 'inbox-item selected' : 'inbox-item'
          }, [
            el('div', { class: 'inbox-item-top' }, [
              el('span', { class: 'inbox-item-title', text: item.name }),
              el('span', { class: `status-pill status-${item.status}`, text: statusLabel(item.status) })
            ]),
            el('div', { class: 'inbox-item-meta', text: `${categoryLabel(item.category)} · ${item.subject || item.interest || item.email}` }),
            el('div', { class: 'inbox-item-meta', text: fmtDate(item.createdAt) })
          ]);
          card.addEventListener('click', () => {
            state.selectedInboxId = item.id;
            renderInbox(root);
          });
          return card;
        })
      : el('p', { class: 'kpi-sub', text: 'No messages match this category and status filter.' })
    );

    const detailPane = el('div', { class: 'thread-box' });
    if (!active) {
      detailPane.appendChild(el('div', { class: 'collection-card', text: 'Select a message from the left list to read details, log replies, or update ticket status.' }));
    } else {
      detailPane.appendChild(el('div', { class: 'collection-card' }, [
        el('div', { class: 'panel-head' }, [
          el('div', null, [
            el('h3', { class: 'panel-title', text: `${active.name} (${active.email})` }),
            el('p', { class: 'panel-desc', text: `${categoryLabel(active.category)} · Received ${fmtDate(active.createdAt)}` })
          ]),
          el('span', { class: `status-pill status-${active.status}`, text: statusLabel(active.status) })
        ]),
        active.cityOrTown ? el('div', null, [el('strong', { text: 'City/Town: ' }), active.cityOrTown]) : null,
        active.interest ? el('div', null, [el('strong', { text: 'Interest: ' }), active.interest]) : null,
        active.subject ? el('div', null, [el('strong', { text: 'Subject: ' }), active.subject]) : null,
        el('div', { class: 'message-bubble', text: active.message || '(No message body provided)' })
      ]));
      if (canEdit()) {
        detailPane.appendChild(buildRecordActionForm(active, updated => {
          state.selectedInboxId = updated.id;
          loadModuleData();
        }));
      }
      detailPane.appendChild(buildTimelineSection(active));
    }

    root.replaceChildren(el('div', { class: 'panel-card' }, [
      el('div', { class: 'panel-head' }, [
        el('div', null, [
          el('h2', { class: 'panel-title', text: 'Categorized Support & Communications Inbox' }),
          el('p', { class: 'panel-desc', text: 'Replies are persisted permanently in ticket history. Automated outbound SMTP requires SMTP_HOST; otherwise use the Email Client Draft helper.' })
        ]),
        tabRow
      ]),
      el('div', { class: 'inbox-split' }, [listPane, detailPane])
    ]));
  }

  // ==================== 4. TOKEN MONITOR ====================
  function renderTokenMonitor(root, marketData) {
    const m = marketData || {};
    const statsGrid = el('section', { class: 'kpi-grid' }, [
      el('div', { class: 'kpi-card' }, [
        el('p', { class: 'kpi-label', text: 'Market Price (USD)' }),
        el('p', { class: 'kpi-value', text: m.price || '—' }),
        el('p', { class: 'kpi-sub', text: m.status || 'Awaiting valid mint' })
      ]),
      el('div', { class: 'kpi-card' }, [
        el('p', { class: 'kpi-label', text: 'Total Supply' }),
        el('p', { class: 'kpi-value', text: m.supply || '—' }),
        el('p', { class: 'kpi-sub', text: 'Verified via Solana RPC' })
      ]),
      el('div', { class: 'kpi-card' }, [
        el('p', { class: 'kpi-label', text: 'Admin Wallet Holdings' }),
        el('p', { class: 'kpi-value', text: m.holdings || '—' }),
        el('p', { class: 'kpi-sub', text: 'Read-only SPL account balance' })
      ]),
      el('div', { class: 'kpi-card' }, [
        el('p', { class: 'kpi-label', text: '24h Sells / Cap' }),
        el('p', { class: 'kpi-value', text: m.sells || '—' }),
        el('p', { class: 'kpi-sub', text: m.cap ? `Cap: ${m.cap}` : 'DexScreener 24h feed' })
      ])
    ]);

    const formCard = el('div', { class: 'panel-card' });
    const enabledCheck = el('input', { type: 'checkbox', checked: m.enabled !== false });
    const mintInput = el('input', { type: 'text', value: m.mint || '', placeholder: 'Public Solana SPL Mint Address (Base58)' });
    const walletInput = el('input', { type: 'text', value: (m.wallet && m.wallet !== 'Not configured') ? m.wallet : '', placeholder: 'Public Admin Phantom Wallet Address (Base58)' });

    const saveBtn = el('button', { type: 'button', class: 'btn-gold', text: 'Save Public Token Configuration', disabled: !isSuperAdmin() });
    saveBtn.addEventListener('click', async () => {
      const ok = await confirmAction(
        'Update Public Solana Monitor',
        'Verify that only public Base58 token mint and public wallet addresses are entered. Never enter private keys or seed phrases.'
      );
      if (!ok) return;
      saveBtn.disabled = true;
      try {
        const res = await api('/api/admin/market-config', {
          method: 'POST',
          body: JSON.stringify({
            enabled: enabledCheck.checked,
            mint_address: mintInput.value.trim(),
            admin_wallet_address: walletInput.value.trim()
          })
        });
        toast('Solana monitor configuration updated.');
        renderTokenMonitor(root, res.market);
      } catch (err) {
        toast(err.message, true);
      } finally {
        saveBtn.disabled = !isSuperAdmin();
      }
    });

    formCard.append(
      el('div', { class: 'panel-head' }, [
        el('div', null, [
          el('h2', { class: 'panel-title', text: 'Read-Only Solana Configuration' }),
          el('p', { class: 'panel-desc', text: m.updated || 'Public token mint and wallet addresses only. Private keys and recovery phrases are strictly prohibited.' })
        ]),
        el('span', { class: m.status === 'Live market feed connected' ? 'status-pill status-ok' : 'status-pill status-pending', text: m.status || 'Standby' })
      ]),
      el('div', { class: 'form-grid' }, [
        el('div', { class: 'field-group form-grid-full' }, [
          el('label', { class: 'checkbox-row' }, [enabledCheck, el('span', { text: 'Enable public market dashboard on homepage' })])
        ]),
        el('div', { class: 'field-group' }, [
          el('label', { text: 'Public Solana Token Mint Address' }),
          mintInput
        ]),
        el('div', { class: 'field-group' }, [
          el('label', { text: 'Public Admin Wallet Address (Read-Only)' }),
          walletInput
        ])
      ]),
      el('div', { class: 'action-row', style: 'margin-top:16px' }, [
        saveBtn,
        !isSuperAdmin() ? el('span', { class: 'kpi-sub', text: 'Super Admin role required to modify Solana addresses.' }) : null
      ])
    );

    root.replaceChildren(statsGrid, formCard);
  }

  // ==================== 5. LAUNCH CONTROL ====================
  function renderLaunchControl(root, timer) {
    if (state.countdownTick) {
      clearInterval(state.countdownTick);
      state.countdownTick = null;
    }

    const dateInput = el('input', { type: 'date', value: timer.launch_date || '' });
    const timeInput = el('input', { type: 'time', value: timer.launch_time || '20:00' });

    const dVal = el('span', { class: 'countdown-num', text: '--' });
    const hVal = el('span', { class: 'countdown-num', text: '--' });
    const mVal = el('span', { class: 'countdown-num', text: '--' });
    const sVal = el('span', { class: 'countdown-num', text: '--' });

    const updatePreview = () => {
      if (timer.status !== 'running' || !/^\d{4}-\d{2}-\d{2}$/.test(timer.launch_date || '')) {
        dVal.textContent = '00';
        hVal.textContent = '00';
        mVal.textContent = '00';
        sVal.textContent = '00';
        return;
      }
      const timeMatch = String(timer.launch_time || '20:00').trim().match(/^([01]?\d|2[0-3]):([0-5]\d)$/);
      const timeClean = timeMatch ? `${timeMatch[1].padStart(2, '0')}:${timeMatch[2]}` : '20:00';
      const targetMs = Date.parse(`${timer.launch_date}T${timeClean}:00+05:30`);
      const diff = Math.max(0, Math.floor((targetMs - Date.now()) / 1000));
      dVal.textContent = String(Math.floor(diff / 86400)).padStart(2, '0');
      hVal.textContent = String(Math.floor((diff % 86400) / 3600)).padStart(2, '0');
      mVal.textContent = String(Math.floor((diff % 3600) / 60)).padStart(2, '0');
      sVal.textContent = String(diff % 60).padStart(2, '0');
    };
    updatePreview();
    if (timer.status === 'running') {
      state.countdownTick = setInterval(updatePreview, 1000);
    }

    const runAction = async (nextStatus, isReset = false) => {
      const actionVerb = isReset ? 'reset' : nextStatus === 'running' ? 'start' : 'stop';
      const ok = await confirmAction(
        `Confirm Countdown ${actionVerb.toUpperCase()}`,
        isReset
          ? 'Resetting clears the scheduled launch date and returns the homepage countdown to idle.'
          : nextStatus === 'running'
            ? `Start live homepage countdown targeting ${dateInput.value} at ${timeInput.value} IST?`
            : 'Stop and pause the public launch countdown?'
      );
      if (!ok) return;

      try {
        const res = await api('/api/admin/launch-timer', {
          method: 'POST',
          body: JSON.stringify({
            status: nextStatus,
            launch_date: isReset ? '' : dateInput.value,
            launch_time: timeInput.value || '20:00',
            reset: isReset
          })
        });
        toast(`Launch timer updated (${res.timer.status}).`);
        renderLaunchControl(root, res.timer);
      } catch (err) {
        toast(err.message, true);
      }
    };

    const startBtn = el('button', { type: 'button', class: 'btn-gold', text: 'Start Countdown', disabled: !canEdit() });
    const stopBtn = el('button', { type: 'button', class: 'btn-secondary', text: 'Stop Countdown', disabled: !canEdit() });
    const resetBtn = el('button', { type: 'button', class: 'btn-outline-danger', text: 'Reset Timer', disabled: !canEdit() });

    startBtn.addEventListener('click', () => runAction('running', false));
    stopBtn.addEventListener('click', () => runAction('stopped', false));
    resetBtn.addEventListener('click', () => runAction('idle', true));

    const statusBadgeClass = timer.status === 'running' ? 'status-ok' : timer.status === 'stopped' ? 'status-failed' : 'status-pending';

    root.replaceChildren(el('div', { class: 'panel-card' }, [
      el('div', { class: 'panel-head' }, [
        el('div', null, [
          el('h2', { class: 'panel-title', text: 'Coin Launch Countdown Control (IST)' }),
          el('p', { class: 'panel-desc', text: 'Updates _data/launch-timer.json directly and synchronizes with the public homepage countdown.' })
        ]),
        el('span', { class: `status-pill ${statusBadgeClass}`, text: `Status: ${(timer.status || 'idle').toUpperCase()}` })
      ]),
      el('div', { class: 'countdown-preview', 'aria-label': 'Live IST countdown preview' }, [
        el('div', { class: 'countdown-unit' }, [dVal, el('span', { class: 'countdown-lbl', text: 'Days' })]),
        el('div', { class: 'countdown-unit' }, [hVal, el('span', { class: 'countdown-lbl', text: 'Hours' })]),
        el('div', { class: 'countdown-unit' }, [mVal, el('span', { class: 'countdown-lbl', text: 'Minutes' })]),
        el('div', { class: 'countdown-unit' }, [sVal, el('span', { class: 'countdown-lbl', text: 'Seconds' })])
      ]),
      el('div', { class: 'form-grid', style: 'margin-top:16px' }, [
        el('div', { class: 'field-group' }, [el('label', { text: 'Launch Date (IST · YYYY-MM-DD)' }), dateInput]),
        el('div', { class: 'field-group' }, [el('label', { text: 'Launch Time (IST · 24-hour HH:MM)' }), timeInput])
      ]),
      el('div', { class: 'action-row', style: 'margin-top:16px' }, [startBtn, stopBtn, resetBtn])
    ]));
  }

  // ==================== 6. WEBSITE MANAGEMENT ====================
  function renderWebsiteManagement(root) {
    const data = state.websiteData || { homepage: {}, announcements: { items: [] }, gallery: { items: [] }, faq: { items: [] }, collaborators: { items: [] } };
    const sections = [
      { id: 'homepage', label: 'Homepage & Social Links' },
      { id: 'announcements', label: 'Announcements' },
      { id: 'gallery', label: 'Community Gallery' },
      { id: 'faq', label: 'FAQ' },
      { id: 'collaborators', label: 'Collaborators' }
    ];

    const decapCard = el('div', { class: 'panel-card' }, [
      el('div', { class: 'panel-head' }, [
        el('div', null, [
          el('h2', { class: 'panel-title', text: 'Decap CMS & GitHub Repository Sync' }),
          el('p', { class: 'panel-desc', text: 'Commit directly to officialzubeencoin-ui/zubeen-zg-website via Decap CMS or edit live JSON files below.' })
        ]),
        el('div', { class: 'action-row' }, [
          el('span', {
            class: state.integrations.githubOAuth ? 'status-pill status-ok' : 'status-pill status-pending',
            text: state.integrations.githubOAuth ? 'GitHub OAuth Ready' : 'GitHub OAuth Env Needed'
          }),
          el('a', { class: 'btn-gold btn-sm', href: '/admin/cms.html', text: 'Open Decap CMS Editor' })
        ])
      ])
    ]);

    const tabs = el('div', { class: 'tab-row' }, sections.map(s => {
      const btn = el('button', {
        type: 'button',
        class: state.websiteSection === s.id ? 'tab-btn active' : 'tab-btn',
        text: s.label
      });
      btn.addEventListener('click', () => {
        state.websiteSection = s.id;
        renderWebsiteManagement(root);
      });
      return btn;
    }));

    const editorCard = el('div', { class: 'panel-card' }, [
      el('div', { class: 'panel-head' }, [
        el('h2', { class: 'panel-title', text: sections.find(s => s.id === state.websiteSection)?.label || 'Editor' }),
        tabs
      ])
    ]);

    if (state.websiteSection === 'homepage') {
      editorCard.appendChild(buildHomepageEditor(data.homepage || {}, root));
    } else if (state.websiteSection === 'announcements') {
      editorCard.appendChild(buildCollectionEditor('announcements', data.announcements?.items || [], [
        { key: 'title', label: 'Title', type: 'text' },
        { key: 'date', label: 'Date (YYYY-MM-DD)', type: 'date' },
        { key: 'body', label: 'Announcement', type: 'textarea' },
        { key: 'image', label: 'Image Path / URL (optional)', type: 'text' },
        { key: 'published', label: 'Published on website', type: 'checkbox' }
      ], () => ({ title: '', date: new Date().toISOString().slice(0, 10), body: '', image: '', published: true }), root));
    } else if (state.websiteSection === 'gallery') {
      editorCard.appendChild(buildCollectionEditor('gallery', data.gallery?.items || [], [
        { key: 'caption', label: 'Caption', type: 'text' },
        { key: 'image', label: 'Image Path / URL', type: 'text' },
        { key: 'alt', label: 'Alt Text', type: 'text' },
        { key: 'published', label: 'Show on website', type: 'checkbox' }
      ], () => ({ caption: '', image: '/images/uploads/', alt: '', published: true }), root));
    } else if (state.websiteSection === 'faq') {
      editorCard.appendChild(buildCollectionEditor('faq', data.faq?.items || [], [
        { key: 'question', label: 'Question', type: 'text' },
        { key: 'answer', label: 'Answer', type: 'textarea' },
        { key: 'published', label: 'Published', type: 'checkbox' }
      ], () => ({ question: '', answer: '', published: true }), root));
    } else if (state.websiteSection === 'collaborators') {
      editorCard.appendChild(el('p', { class: 'panel-desc', text: 'Add approved collaborators only. Use profile photos you have permission to publish. Entries appear publicly only when Published is enabled.' }));
      editorCard.appendChild(buildCollectionEditor('collaborators', data.collaborators?.items || [], [
        { key: 'name', label: 'Full Name', type: 'text' },
        { key: 'role', label: 'Role / Contribution', type: 'text' },
        { key: 'image', label: 'Profile Photo URL or Upload Path', type: 'text' },
        { key: 'bio', label: 'Short Bio', type: 'textarea' },
        { key: 'profile_url', label: 'Public Profile URL (optional)', type: 'url' },
        { key: 'published', label: 'Show on public website', type: 'checkbox' }
      ], () => ({ name: '', role: '', image: '', bio: '', profile_url: '', published: false }), root));
    }

    root.replaceChildren(decapCard, editorCard);
  }

  function buildHomepageEditor(hp, root) {
    const inputs = {
      tagline: el('input', { type: 'text', value: hp.tagline || '' }),
      about: el('textarea', { value: hp.about || '' }),
      roadmap1: el('input', { type: 'text', value: hp.roadmap1 || '' }),
      roadmap2: el('input', { type: 'text', value: hp.roadmap2 || '' }),
      roadmap3: el('input', { type: 'text', value: hp.roadmap3 || '' }),
      email: el('input', { type: 'email', value: hp.email || '' }),
      announcement: el('textarea', { value: hp.announcement || '' }),
      show_announcement: el('input', { type: 'checkbox', checked: Boolean(hp.show_announcement) }),
      instagram: el('input', { type: 'url', value: hp.instagram || '' }),
      facebook: el('input', { type: 'url', value: hp.facebook || '' }),
      x_url: el('input', { type: 'url', value: hp.x_url || '' }),
      hero_image: el('input', { type: 'text', value: hp.hero_image || '' })
    };
    inputs.about.value = hp.about || '';
    inputs.announcement.value = hp.announcement || '';

    const saveBtn = el('button', { type: 'button', class: 'btn-gold', text: 'Save Homepage Content', disabled: !canEdit() });
    saveBtn.addEventListener('click', async () => {
      saveBtn.disabled = true;
      try {
        const payload = {
          tagline: inputs.tagline.value.trim(),
          about: inputs.about.value.trim(),
          roadmap1: inputs.roadmap1.value.trim(),
          roadmap2: inputs.roadmap2.value.trim(),
          roadmap3: inputs.roadmap3.value.trim(),
          email: inputs.email.value.trim(),
          announcement: inputs.announcement.value.trim(),
          show_announcement: inputs.show_announcement.checked,
          instagram: inputs.instagram.value.trim(),
          facebook: inputs.facebook.value.trim(),
          x_url: inputs.x_url.value.trim(),
          hero_image: inputs.hero_image.value.trim()
        };
        const res = await api('/api/admin/website', {
          method: 'PUT',
          body: JSON.stringify({ section: 'homepage', data: payload })
        });
        state.websiteData.homepage = res.data;
        toast('Homepage content saved.');
        renderWebsiteManagement(root);
      } catch (err) {
        toast(err.message, true);
      } finally {
        saveBtn.disabled = !canEdit();
      }
    });

    return el('div', null, [
      el('div', { class: 'form-grid' }, [
        el('div', { class: 'field-group form-grid-full' }, [el('label', { text: 'Tagline' }), inputs.tagline]),
        el('div', { class: 'field-group form-grid-full' }, [el('label', { text: 'About Text' }), inputs.about]),
        el('div', { class: 'field-group' }, [el('label', { text: 'Roadmap Stage 1' }), inputs.roadmap1]),
        el('div', { class: 'field-group' }, [el('label', { text: 'Roadmap Stage 2' }), inputs.roadmap2]),
        el('div', { class: 'field-group' }, [el('label', { text: 'Roadmap Stage 3' }), inputs.roadmap3]),
        el('div', { class: 'field-group' }, [el('label', { text: 'Contact Email' }), inputs.email]),
        el('div', { class: 'field-group form-grid-full' }, [el('label', { text: 'Banner Announcement Text' }), inputs.announcement]),
        el('div', { class: 'field-group form-grid-full' }, [
          el('label', { class: 'checkbox-row' }, [inputs.show_announcement, el('span', { text: 'Show homepage announcement banner' })])
        ]),
        el('div', { class: 'field-group' }, [el('label', { text: 'Instagram URL' }), inputs.instagram]),
        el('div', { class: 'field-group' }, [el('label', { text: 'Facebook URL' }), inputs.facebook]),
        el('div', { class: 'field-group' }, [el('label', { text: 'X (Twitter) URL' }), inputs.x_url]),
        el('div', { class: 'field-group' }, [el('label', { text: 'Hero Image Path (optional)' }), inputs.hero_image])
      ]),
      el('div', { class: 'action-row', style: 'margin-top:16px' }, [saveBtn])
    ]);
  }

  function buildCollectionEditor(sectionKey, itemsList, fields, factory, root) {
    const items = itemsList.map(item => ({ ...item }));
    const wrapper = el('div');

    const renderList = () => {
      wrapper.replaceChildren();
      items.forEach((item, index) => {
        const card = el('div', { class: 'collection-card' });
        const head = el('div', { class: 'panel-head' }, [
          el('strong', { text: `Entry #${index + 1}` }),
          el('button', {
            type: 'button',
            class: 'btn-outline-danger btn-sm',
            text: 'Remove',
            disabled: !canEdit(),
            onClick: () => {
              items.splice(index, 1);
              renderList();
            }
          })
        ]);
        card.appendChild(head);

        const grid = el('div', { class: 'form-grid' });
        for (const field of fields) {
          if (field.type === 'checkbox') {
            const cb = el('input', { type: 'checkbox', checked: Boolean(item[field.key]) });
            cb.addEventListener('change', () => { item[field.key] = cb.checked; });
            grid.appendChild(el('div', { class: 'field-group form-grid-full' }, [
              el('label', { class: 'checkbox-row' }, [cb, el('span', { text: field.label })])
            ]));
          } else if (field.type === 'textarea') {
            const ta = el('textarea');
            ta.value = item[field.key] || '';
            ta.addEventListener('input', () => { item[field.key] = ta.value; });
            grid.appendChild(el('div', { class: 'field-group form-grid-full' }, [el('label', { text: field.label }), ta]));
          } else {
            const inp = el('input', { type: field.type || 'text', value: item[field.key] || '' });
            inp.addEventListener('input', () => { item[field.key] = inp.value; });
            grid.appendChild(el('div', { class: 'field-group' }, [el('label', { text: field.label }), inp]));
          }
        }
        card.appendChild(grid);
        wrapper.appendChild(card);
      });

      const addBtn = el('button', {
        type: 'button',
        class: 'btn-secondary',
        text: '+ Add Entry',
        disabled: !canEdit(),
        onClick: () => {
          items.unshift(factory());
          renderList();
        }
      });

      const saveBtn = el('button', {
        type: 'button',
        class: 'btn-gold',
        text: `Save ${sectionKey.toUpperCase()}`,
        disabled: !canEdit(),
        onClick: async () => {
          saveBtn.disabled = true;
          try {
            const res = await api('/api/admin/website', {
              method: 'PUT',
              body: JSON.stringify({ section: sectionKey, data: { items } })
            });
            state.websiteData[sectionKey] = res.data;
            toast(`${sectionKey} updates saved.`);
            renderWebsiteManagement(root);
          } catch (err) {
            toast(err.message, true);
          } finally {
            saveBtn.disabled = !canEdit();
          }
        }
      });

      wrapper.appendChild(el('div', { class: 'action-row' }, [addBtn, saveBtn]));
    };

    renderList();
    return wrapper;
  }

  // ==================== 7. SECURITY CENTRE ====================
  function renderSecurityCentre(root, data) {
    const sec = data.security || {};
    const statusGrid = el('section', { class: 'kpi-grid' }, [
      el('div', { class: 'kpi-card' }, [
        el('p', { class: 'kpi-label', text: 'Password Hashing' }),
        el('p', { class: 'kpi-value', text: sec.passwordHashMode === 'scrypt' ? 'SCRYPT' : 'ENV KEY' }),
        el('p', { class: 'kpi-sub', text: sec.passwordHashMode === 'scrypt' ? 'Salted scrypt verified' : 'Using ADMIN_PASSWORD env' })
      ]),
      el('div', { class: 'kpi-card' }, [
        el('p', { class: 'kpi-label', text: 'Two-Factor Auth (TOTP)' }),
        el('p', { class: 'kpi-value', text: sec.twoFactorEnabled ? 'ACTIVE' : 'DISABLED' }),
        el('p', { class: 'kpi-sub', text: sec.twoFactorEnabled ? '6-digit RFC 6238 enforced' : 'Not enforced for admin sign-in' })
      ]),
      el('div', { class: 'kpi-card' }, [
        el('p', { class: 'kpi-label', text: 'RBAC Session Role' }),
        el('p', { class: 'kpi-value', text: (sec.currentRole || 'viewer').toUpperCase() }),
        el('p', { class: 'kpi-sub', text: sec.sessionSigning || 'Signed HttpOnly Cookie' })
      ]),
      el('div', { class: 'kpi-card' }, [
        el('p', { class: 'kpi-label', text: 'Login History Rows' }),
        el('p', { class: 'kpi-value', text: String((data.loginHistory || []).length) }),
        el('p', { class: 'kpi-sub', text: `${(data.auditLogs || []).length} audit entries stored` })
      ])
    ]);

    const fileInput = el('input', { type: 'file', accept: 'application/json' });
    const restoreBtn = el('button', { type: 'button', class: 'btn-outline-danger', text: 'Restore From JSON Backup', disabled: !isSuperAdmin() });
    restoreBtn.addEventListener('click', async () => {
      const file = fileInput.files?.[0];
      if (!file) {
        toast('Choose a valid ZUBEEN JSON backup file first.', true);
        return;
      }
      const ok = await confirmAction(
        'Restore Database & CMS Backup',
        'Restoring overwrites current submissions, settings, and _data JSON files with the uploaded backup bundle. Continue?'
      );
      if (!ok) return;
      try {
        const parsed = JSON.parse(await file.text());
        const res = await api('/api/admin/restore', {
          method: 'POST',
          body: JSON.stringify(parsed)
        });
        toast(`Restored ${res.restoredSubmissions} submissions and site data.`);
        loadModuleData();
      } catch (err) {
        toast(err.message, true);
      }
    });

    const backupCard = el('div', { class: 'panel-card' }, [
      el('div', { class: 'panel-head' }, [
        el('div', null, [
          el('h2', { class: 'panel-title', text: 'Database Backup & Recovery' }),
          el('p', { class: 'panel-desc', text: 'Download a full persistent snapshot of submissions, audit trails, settings, and _data CMS JSON files.' })
        ]),
        isSuperAdmin()
          ? el('a', { class: 'btn-gold btn-sm', href: '/api/admin/backup', text: 'Download JSON Backup' })
          : el('span', { class: 'kpi-sub', text: 'Super Admin required for backup & restore' })
      ]),
      el('div', { class: 'toolbar' }, [fileInput, restoreBtn])
    ]);

    const auditCard = el('div', { class: 'panel-card' }, [
      el('h2', { class: 'panel-title', text: 'Audit Logs' }),
      el('div', { class: 'table-wrap', style: 'margin-top:12px' }, [
        el('table', { class: 'data-table' }, [
          el('thead', null, [el('tr', null, [
            el('th', { text: 'Time (IST)' }),
            el('th', { text: 'Actor' }),
            el('th', { text: 'Action' }),
            el('th', { text: 'Target' }),
            el('th', { text: 'Detail' })
          ])]),
          el('tbody', null, (data.auditLogs || []).map(row => el('tr', null, [
            el('td', { text: fmtDate(row.at) }),
            el('td', { text: `${row.actor} (${row.role})` }),
            el('td', { class: 'mono-value', text: row.action }),
            el('td', { text: row.target || '—' }),
            el('td', { text: row.detail || '—' })
          ])))
        ])
      ])
    ]);

    const loginCard = el('div', { class: 'panel-card' }, [
      el('h2', { class: 'panel-title', text: 'Login History' }),
      el('div', { class: 'table-wrap', style: 'margin-top:12px' }, [
        el('table', { class: 'data-table' }, [
          el('thead', null, [el('tr', null, [
            el('th', { text: 'Time (IST)' }),
            el('th', { text: 'Email' }),
            el('th', { text: 'Outcome' }),
            el('th', { text: 'IP' })
          ])]),
          el('tbody', null, (data.loginHistory || []).map(row => el('tr', null, [
            el('td', { text: fmtDate(row.at) }),
            el('td', { text: row.email || '—' }),
            el('td', null, [
              el('span', {
                class: `status-pill ${row.outcome === 'success' ? 'status-ok' : row.outcome === 'logout' ? 'status-pending' : 'status-failed'}`,
                text: row.outcome
              })
            ]),
            el('td', { class: 'mono-value', text: row.ip || '—' })
          ])))
        ])
      ])
    ]);

    const rbacCard = buildRbacMatrixCard();
    root.replaceChildren(statusGrid, rbacCard, backupCard, el('div', { class: 'grid-2' }, [auditCard, loginCard]));
  }

  function buildRbacMatrixCard() {
    return el('div', { class: 'panel-card' }, [
      el('div', { class: 'panel-head' }, [
        el('div', null, [
          el('h2', { class: 'panel-title', text: 'Role-Based Access Control (RBAC) & Session Hardening' }),
          el('p', { class: 'panel-desc', text: 'Server-enforced permissions checked on every API endpoint. Login attempts are rate-limited (8 failures / 15 min per IP) and sign-out revokes active tokens immediately.' })
        ])
      ]),
      el('div', { class: 'table-wrap' }, [
        el('table', { class: 'data-table' }, [
          el('thead', null, [el('tr', null, [
            el('th', { text: 'Role' }),
            el('th', { text: 'Dashboard & Logs' }),
            el('th', { text: 'Tickets, Timer & CMS' }),
            el('th', { text: 'Solana Config & Backup/Restore' })
          ])]),
          el('tbody', null, [
            ['super_admin', 'Full Access', 'Read & Write', 'Full Access'],
            ['moderator', 'Read Access', 'Read & Write', 'Restricted (403)'],
            ['viewer', 'Read Access', 'Read-Only (403)', 'Restricted (403)']
          ].map(row => el('tr', null, row.map((cell, idx) =>
            idx === 0 ? el('td', { class: 'mono-value', text: cell }) : el('td', { text: cell })
          ))))
        ])
      ])
    ]);
  }

  function renderTeamAccess(root, helpers, audit = [], roles = []) {
    const mods=[['dashboard','Executive Dashboard'],['customers','Community CRM'],['inbox','Support Inbox'],['token','Solana Monitor'],['launch','Launch Control'],['website','Website Management'],['security','Security Centre'],['team','Identity & Access'],['finance','Financial Control Centre'],['marketing','Marketing & Social Media']];
    const active=helpers.filter(x=>x.active).length,suspended=helpers.length-active,field=(label,input)=>el('div',{class:'field-group'},[el('label',{text:label}),input]);
    const name=el('input',{type:'text',placeholder:'Staff member display name',maxlength:'80'}),password=el('input',{type:'password',placeholder:'Permanent password · min 12 characters',minlength:'12',autocomplete:'new-password'}),role=el('select',null,roles.map(x=>el('option',{value:x.id,text:x.name}))),idType=el('select',null,['ZG-HLP','ZG-SUP','ZG-COM','ZG-CNT','ZG-FIN','ZG-OPS','CUSTOM ID'].map(x=>el('option',{value:x,text:x}))),customId=el('input',{placeholder:'Optional exact custom ID'});
    const created=el('p',{class:'panel-desc iam-created',text:'Passwords do not expire automatically. Super Admin can reset them at any time.'}),create=el('button',{type:'button',class:'btn-gold',text:'＋ Create Staff Identity'});
    create.addEventListener('click',async()=>{if(!name.value.trim()||password.value.length<12){toast('Enter a name and password of at least 12 characters.',true);return;}try{const r=await api('/api/admin/helpers',{method:'POST',body:JSON.stringify({displayName:name.value.trim(),password:password.value,role:role.value,idType:idType.value==='CUSTOM ID'?'ZG-HLP':idType.value,customId:customId.value.trim()})});created.textContent='Created ID: '+r.item.id+' · Password is non-expiring. Share securely; it cannot be viewed again.';name.value='';password.value='';customId.value='';const fresh=await api('/api/admin/helpers');renderTeamAccess(root,fresh.items||[],audit,fresh.roles||[]);toast('Staff identity created.');}catch(e){toast(e.message,true);}});
    const summary=el('div',{class:'iam-kpis'},[['IDENTITIES',helpers.length,'Registered staff'],['ACTIVE AGENTS',active,'Enabled'],['SUSPENDED',suspended,'Blocked'],['ACCESS MODEL','RBAC','Server-enforced']].map(([a,b,d])=>el('section',{class:'iam-kpi'},[el('span',{class:'iam-kpi-label',text:a}),el('strong',{class:'iam-kpi-value',text:String(b)}),el('small',{text:d})])));
    const createCard=el('section',{class:'panel-card iam-create-card'},[el('div',{class:'iam-section-head'},[el('h2',{class:'panel-title',text:'Create staff identity'}),el('span',{class:'iam-tag iam-tag-gold',text:'SUPER ADMIN ONLY'})]),el('p',{class:'panel-desc',text:'Choose an ID type or provide an exact custom ID, assign a role and set a permanent password.'}),el('div',{class:'iam-form-grid'},[field('DISPLAY NAME',name),field('STAFF ID TYPE',idType),field('CUSTOM ID · OPTIONAL',customId),field('ROLE',role),field('PERMANENT PASSWORD',password)]),el('div',{class:'iam-scope'},[el('span',{text:'PASSWORD POLICY'}),el('strong',{text:'No expiry · Super Admin reset · Hashed storage'})]),el('div',{class:'action-row'},[create]),created]);
    const roleCards=roles.map(r=>{const selects={};const grid=el('div',{class:'iam-permission-grid'});mods.forEach(([k,label])=>{const sel=el('select',null,['none','read','write'].map(v=>el('option',{value:v,text:v.toUpperCase(),selected:r.permissions?.[k]===v})));selects[k]=sel;grid.append(el('div',{class:'iam-permission-cell'},[el('label',{text:label}),sel]));});const save=el('button',{type:'button',class:'btn-secondary btn-sm',text:'Save permissions'});save.addEventListener('click',async()=>{try{const permissions={};mods.forEach(([k])=>permissions[k]=selects[k].value);await api('/api/admin/roles/'+encodeURIComponent(r.id),{method:'PATCH',body:JSON.stringify({permissions})});toast('Permissions saved for '+r.name);}catch(e){toast(e.message,true);}});return el('section',{class:'iam-role-card'},[el('div',{class:'iam-section-head'},[el('strong',{text:r.name}),el('span',{class:'iam-tag',text:r.id})]),grid,save]);});
    const roleName=el('input',{placeholder:'New custom role name'}),newRole=el('button',{type:'button',class:'btn-secondary btn-sm',text:'＋ Create Custom Role'});newRole.addEventListener('click',async()=>{if(!roleName.value.trim())return toast('Enter a role name.',true);try{const permissions={};mods.forEach(([k])=>permissions[k]='none');await api('/api/admin/roles',{method:'POST',body:JSON.stringify({name:roleName.value.trim(),permissions})});const fresh=await api('/api/admin/helpers');renderTeamAccess(root,fresh.items||[],audit,fresh.roles||[]);toast('Custom role created with no access by default.');}catch(e){toast(e.message,true);}});
    const rolePanel=el('section',{class:'panel-card'},[el('div',{class:'iam-section-head'},[el('h2',{class:'panel-title',text:'Custom roles & module permissions'}),el('span',{class:'iam-tag',text:'NONE · READ · WRITE'})]),el('p',{class:'panel-desc',text:'Permissions are checked by server APIs: NONE blocks, READ allows viewing, WRITE allows changes.'}),el('div',{class:'iam-new-role'},[roleName,newRole]),...roleCards]);
    const rows=helpers.map(item=>{const status=el('span',{class:'status-pill '+(item.active?'status-ok':'status-failed'),text:item.active?'ACTIVE':'SUSPENDED'}),roleEdit=el('select',null,roles.map(r=>el('option',{value:r.id,text:r.name,selected:r.id===item.role})));roleEdit.addEventListener('change',async()=>{try{await api('/api/admin/helpers/'+encodeURIComponent(item.id),{method:'PATCH',body:JSON.stringify({role:roleEdit.value})});toast('Role updated.');}catch(e){toast(e.message,true);}});const toggle=el('button',{type:'button',class:'btn-secondary btn-sm',text:item.active?'Suspend':'Reactivate'});toggle.addEventListener('click',async()=>{try{await api('/api/admin/helpers/'+encodeURIComponent(item.id),{method:'PATCH',body:JSON.stringify({active:!item.active})});const fresh=await api('/api/admin/helpers');renderTeamAccess(root,fresh.items||[],audit,fresh.roles||[]);}catch(e){toast(e.message,true);}});const reset=el('button',{type:'button',class:'btn-secondary btn-sm',text:'Reset password'});reset.addEventListener('click',async()=>{const p=window.prompt('Enter new permanent password (minimum 12 characters).');if(!p)return;try{await api('/api/admin/helpers/'+encodeURIComponent(item.id),{method:'PATCH',body:JSON.stringify({password:p})});toast('Password reset successfully.');}catch(e){toast(e.message,true);}});return el('tr',null,[el('td',{class:'mono-value',text:item.id}),el('td',{text:item.displayName}),el('td',null,[roleEdit]),el('td',null,[status]),el('td',null,[el('div',{class:'action-row'},[toggle,reset])])]);});
    const accounts=el('section',{class:'panel-card'},[el('h2',{class:'panel-title',text:'Staff account directory'}),el('div',{class:'table-wrap'},[el('table',{class:'data-table'},[el('thead',null,[el('tr',null,['STAFF ID','IDENTITY','ROLE','STATUS','ACTIONS'].map(x=>el('th',{text:x})))]),el('tbody',null,rows)])])]);
    const activity=(audit||[]).slice(0,6).map(x=>el('div',{class:'iam-activity-row'},[el('span',{class:'iam-activity-dot'}),el('strong',{text:x.action||'Security event'}),el('small',{text:(x.actor||'System')+' · '+fmtDate(x.at)})]));
    root.replaceChildren(summary,el('div',{class:'iam-layout'},[el('div',{class:'iam-main-column'},[createCard,rolePanel,accounts]),el('div',{class:'iam-side-column'},[el('section',{class:'panel-card'},[el('h2',{class:'panel-title',text:'Recent security activity'}),...activity])])]));
  }
  function renderSettings(root, data) {
    const s = data.settings || {};
    const conn = data.connections || {};

    const nameInput = el('input', { type: 'text', value: s.adminDisplayName || '' });
    const regCheck = el('input', { type: 'checkbox', checked: Boolean(s.notifyRegistrations) });
    const contactCheck = el('input', { type: 'checkbox', checked: Boolean(s.notifyContact) });
    const supportCheck = el('input', { type: 'checkbox', checked: Boolean(s.notifySupport) });
    const digestSelect = el('select', null, [
      el('option', { value: 'realtime', text: 'Real-time (when SMTP configured)' }),
      el('option', { value: 'daily', text: 'Daily Summary' }),
      el('option', { value: 'weekly', text: 'Weekly Summary' })
    ]);
    digestSelect.value = s.digestFrequency || 'daily';

    const saveBtn = el('button', { type: 'button', class: 'btn-gold', text: 'Save Settings', disabled: !canEdit() });
    saveBtn.addEventListener('click', async () => {
      saveBtn.disabled = true;
      try {
        const res = await api('/api/admin/settings', {
          method: 'PUT',
          body: JSON.stringify({
            adminDisplayName: nameInput.value.trim(),
            notifyRegistrations: regCheck.checked,
            notifyContact: contactCheck.checked,
            notifySupport: supportCheck.checked,
            digestFrequency: digestSelect.value
          })
        });
        state.settingsData.settings = res.settings;
        toast('Admin preferences saved.');
      } catch (err) {
        toast(err.message, true);
      } finally {
        saveBtn.disabled = !canEdit();
      }
    });

    const profileCard = el('div', { class: 'panel-card' }, [
      el('h2', { class: 'panel-title', text: 'Admin Profile & Notification Preferences' }),
      el('p', { class: 'panel-desc', text: `Signed in as ${data.profile?.email || ''} (${data.profile?.role || ''})` }),
      el('div', { class: 'form-grid', style: 'margin-top:14px' }, [
        el('div', { class: 'field-group' }, [el('label', { text: 'Display Name' }), nameInput]),
        el('div', { class: 'field-group' }, [el('label', { text: 'Digest Cadence' }), digestSelect]),
        el('div', { class: 'field-group form-grid-full' }, [
          el('label', { class: 'checkbox-row' }, [regCheck, el('span', { text: 'Flag new community registrations in inbox' })]),
          el('label', { class: 'checkbox-row' }, [contactCheck, el('span', { text: 'Flag new contact requests in inbox' })]),
          el('label', { class: 'checkbox-row' }, [supportCheck, el('span', { text: 'Flag escalated chatbot support tickets' })])
        ])
      ]),
      el('div', { class: 'action-row', style: 'margin-top:14px' }, [saveBtn])
    ]);

    const connectionItems = [
      ['Persistent Disk Store (private_data/)', conn.persistentDiskStore, 'Active'],
      ['External Hosted DB (Firebase/Cloud SQL)', conn.hostedDatabase, 'Not configured (declined)'],
      ['Server Admin Authentication', conn.adminAuthentication, 'Configured'],
      ['Two-Factor Authentication (TOTP)', conn.twoFactorTotp, 'Disabled by configuration'],
      ['GitHub OAuth (Decap CMS)', conn.githubOAuth, 'Needs GITHUB_CLIENT_ID/SECRET'],
      ['Solana Mainnet RPC', conn.solanaRpc, 'Unreachable'],
      ['DexScreener API', conn.dexScreenerApi, 'Unreachable'],
      ['Outbound Email (SMTP)', conn.outboundEmailSmtp, 'Needs SMTP_HOST env']
    ];

    const connCard = el('div', { class: 'panel-card' }, [
      el('h2', { class: 'panel-title', text: 'API & Integration Status' }),
      el('p', { class: 'panel-desc', text: 'Live verified service connectivity checks.' }),
      el('div', { class: 'table-wrap', style: 'margin-top:14px' }, [
        el('table', { class: 'data-table' }, [
          el('thead', null, [el('tr', null, [el('th', { text: 'Integration' }), el('th', { text: 'Status' })])]),
          el('tbody', null, connectionItems.map(([label, ok, alt]) => el('tr', null, [
            el('td', { text: label }),
            el('td', null, [
              el('span', {
                class: `status-pill ${ok ? 'status-ok' : 'status-pending'}`,
                text: ok ? 'Connected / Active' : alt
              })
            ])
          ])))
        ])
      ])
    ]);

    root.replaceChildren(profileCard, connCard);
  }

  // ==================== BOOTSTRAP ====================
  async function init() {
    updateIstClock();
    setInterval(updateIstClock, 1000);

    document.getElementById('sidebar-toggle')?.addEventListener('click', () => toggleSidebar(true));
    document.getElementById('sidebar-close')?.addEventListener('click', () => toggleSidebar(false));
    document.getElementById('sidebar-backdrop')?.addEventListener('click', () => toggleSidebar(false));
    document.getElementById('drawer-close')?.addEventListener('click', closeDrawer);
    document.getElementById('drawer-backdrop')?.addEventListener('click', closeDrawer);
    document.getElementById('refresh-module-btn')?.addEventListener('click', loadModuleData);
    document.getElementById('notification-bell')?.addEventListener('click',()=>selectModule('notifications'));

    document.querySelectorAll('.nav-item').forEach(btn => {
      btn.addEventListener('click', () => selectModule(btn.dataset.module));
    });
    document.querySelector('.brand-lockup')?.addEventListener('click', e => {
      e.preventDefault();
      selectModule('dashboard');
    });

    document.getElementById('helper-login-form')?.addEventListener('submit', async e => {
      e.preventDefault();
      const button = document.getElementById('helper-login-submit');
      const errBox = document.getElementById('helper-login-error');
      button.disabled = true; errBox.hidden = true;
      try {
        await api('/api/admin/auth/helper-login', { method: 'POST', body: JSON.stringify({
          id: document.getElementById('helper-login-id').value.trim(),
          password: document.getElementById('helper-login-password').value
        }) });
        document.getElementById('helper-login-password').value = '';
        const status = await api('/api/admin/auth/status');
        showAppShell(status);
      } catch (err) { errBox.textContent = err.message; errBox.hidden = false; }
      finally { button.disabled = false; }
    });

    document.getElementById('login-form')?.addEventListener('submit', async e => {
      e.preventDefault();
      const errBox = document.getElementById('login-error');
      const submitBtn = document.getElementById('login-submit');
      errBox.hidden = true;
      submitBtn.disabled = true;

      try {
        await api('/api/admin/auth/login', {
          method: 'POST',
          body: JSON.stringify({
            email: document.getElementById('login-email').value.trim(),
            password: document.getElementById('login-password').value,
            totp: document.getElementById('login-totp').value.trim()
          })
        });
        document.getElementById('login-password').value = '';
        document.getElementById('login-totp').value = '';
        const status = await api('/api/admin/auth/status');
        showAppShell(status);
      } catch (err) {
        errBox.textContent = err.message;
        errBox.hidden = false;
      } finally {
        submitBtn.disabled = false;
      }
    });

    document.getElementById('github-totp-submit')?.addEventListener('click', async () => {
      const button = document.getElementById('github-totp-submit');
      const errBox = document.getElementById('login-error');
      button.disabled = true;
      try {
        await api('/api/admin/auth/github/complete', {
          method: 'POST',
          body: JSON.stringify({ totp: document.getElementById('login-totp').value.trim() })
        });
        document.getElementById('login-totp').value = '';
        const status = await api('/api/admin/auth/status');
        showAppShell(status);
      } catch (err) {
        errBox.textContent = err.message;
        errBox.hidden = false;
      } finally {
        button.disabled = false;
      }
    });

    document.getElementById('config-banner-btn')?.addEventListener('click', () => selectModule('security'));

    document.getElementById('logout-btn')?.addEventListener('click', async () => {
      if (!state.configured && !state.user) {
        selectModule('security');
        return;
      }
      try {
        await api('/api/admin/auth/logout', { method: 'POST' });
      } catch {
        // Proceed to sign-in view cleanly
      }
      state.user = null;
      if(state.notificationTimer){clearInterval(state.notificationTimer);state.notificationTimer=null;}
      updateNotificationBadge(0);
      const status = await api('/api/admin/auth/status').catch(() => ({ configured: true, authenticated: false }));
      showAuthGate(status);
      toast('Signed out securely.');
    });

    const githubResult = new URLSearchParams(window.location.search);
    if (githubResult.get('github') === 'error') {
      const messages = {
        not_configured: 'GitHub admin login is not configured on the server.',
        invalid_state: 'GitHub sign-in expired or failed its security check. Please try again.',
        oauth_failed: 'GitHub authorization failed. Please try again.',
        oauth_denied: 'GitHub authorization was cancelled.',
        identity_check_failed: 'Could not verify the GitHub account. Please try again.',
        not_authorized: 'This GitHub account does not match the authorized administrator email.'
      };
      const errBox = document.getElementById('login-error');
      if (errBox) { errBox.textContent = messages[githubResult.get('reason')] || 'GitHub sign-in failed.'; errBox.hidden = false; }
      window.history.replaceState({}, '', '/admin/');
    } else if (githubResult.get('github') === 'totp') {
      const totpGroup = document.getElementById('login-totp-group');
      const totpButton = document.getElementById('github-totp-submit');
      if (totpGroup) totpGroup.hidden = false;
      if (totpButton) totpButton.hidden = false;
      const errBox = document.getElementById('login-error');
      if (errBox) { errBox.textContent = 'GitHub verified. Enter your 6-digit authenticator code to finish signing in.'; errBox.hidden = false; }
      window.history.replaceState({}, '', '/admin/');
    } else if (githubResult.get('github') === 'success') {
      window.history.replaceState({}, '', '/admin/');
    }

    try {
      const status = await api('/api/admin/auth/status');
      state.integrations = status.integrations || {};
      if (status.authenticated && status.user) {
        showAppShell(status);
      } else if (status.configured) {
        showAuthGate(status);
      } else {
        showLockedShell(status);
      }
    } catch (err) {
      // A temporary status-check failure must never strand the administrator
      // on the public locked shell. Show the sign-in gate; the server still
      // enforces credentials and authorization on every protected request.
      showAuthGate({ configured: true, authenticated: false, totpRequired: false });
      const errBox = document.getElementById('login-error');
      if (errBox) {
        errBox.textContent = 'Could not verify the current session. Please sign in; protected data remains locked until authentication succeeds.';
        errBox.hidden = false;
      }
    }
  }

  document.addEventListener('DOMContentLoaded', init);
})();
