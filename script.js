document.getElementById('year').textContent=new Date().getFullYear();
const menu=document.getElementById('menu');
const nav=document.getElementById('nav');
menu.addEventListener('click',()=>nav.classList.toggle('open'));
nav.querySelectorAll('a').forEach(a=>a.addEventListener('click',()=>nav.classList.remove('open')));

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
