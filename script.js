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
