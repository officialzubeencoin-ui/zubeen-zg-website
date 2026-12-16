document.getElementById('year').textContent=new Date().getFullYear();
const menu=document.getElementById('menu');
const nav=document.getElementById('nav');
menu.addEventListener('click',()=>nav.classList.toggle('open'));
nav.querySelectorAll('a').forEach(a=>a.addEventListener('click',()=>nav.classList.remove('open')));

// Load editable homepage content managed through ZUBEEN Admin.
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
  })
  .catch(error => console.warn('Using built-in homepage content:', error));