'use strict';
(() => {
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  for (const carousel of document.querySelectorAll('[data-carousel]')) {
    const slides = [...carousel.querySelectorAll('.hero-slide')];
    const caption = carousel.querySelector('[data-slide-caption]');
    const buttons = carousel.querySelector('.carousel-controls');
    const toggle = carousel.querySelector('[data-slide-toggle]');
    let i = 0, timer, paused = reduced.matches, hovering = false, focused = false, visible = true;
    const display = next => {
      i = (next + slides.length) % slides.length;
      slides.forEach((slide,j) => { slide.classList.toggle('is-current',j===i); slide.setAttribute('aria-hidden',String(j!==i)); });
      caption.textContent = slides[i].dataset.caption;
    };
    const schedule = () => {
      clearInterval(timer);
      if (!paused && !hovering && !focused && visible && !document.hidden) timer = setInterval(() => display(i+1),5200);
    };
    const sync = () => { toggle.textContent = paused ? 'Reprendre' : 'Pause'; schedule(); };
    carousel.querySelector('[data-slide-prev]').onclick = () => { display(i-1); paused=true; sync(); };
    carousel.querySelector('[data-slide-next]').onclick = () => { display(i+1); paused=true; sync(); };
    toggle.onclick = () => { paused=!paused; sync(); };
    carousel.addEventListener('pointerenter', e => { if(e.pointerType==='mouse') {hovering=true;schedule();} });
    carousel.addEventListener('pointerleave', () => { hovering=false;schedule(); });
    carousel.addEventListener('focusin', () => { focused=true;schedule(); });
    carousel.addEventListener('focusout', e => { if(!carousel.contains(e.relatedTarget)){focused=false;schedule();} });
    document.addEventListener('visibilitychange',schedule);
    reduced.addEventListener('change',() => { paused=reduced.matches; sync(); });
    if ('IntersectionObserver' in window) new IntersectionObserver(([entry])=>{ visible=entry.isIntersecting;schedule(); }).observe(carousel);
    buttons.hidden=false; sync();
  }
  for (const ticker of document.querySelectorAll('[data-saveurs-ticker]')) {
    const button = ticker.querySelector('[data-ticker-pause]');
    const icon = button?.querySelector('span');
    if (!button || !icon) continue;
    const setPaused = paused => {
      ticker.dataset.paused = String(paused);
      button.setAttribute('aria-pressed', String(paused));
      button.title = paused ? 'Reprendre le défilement' : 'Mettre le défilement en pause';
      icon.textContent = paused ? '▶' : 'Ⅱ';
    };
    setPaused(false);
    button.addEventListener('click', () => setPaused(ticker.dataset.paused !== 'true'));
    ticker.dataset.ready = 'true'; button.hidden = false;
  }
  if (!reduced.matches && 'IntersectionObserver' in window) {
    const reveal = new IntersectionObserver(entries => entries.forEach(entry => {
      if (entry.isIntersecting) { entry.target.classList.add('has-entered');reveal.unobserve(entry.target); }
    }),{threshold:0.16});
    document.querySelectorAll('.section-title,.gallery-grid,.photo-cards,.restaurant-map,.event-copy').forEach(el=>reveal.observe(el));
  }
})();

(() => {
 for(const area of document.querySelectorAll('[data-map-choice]')){
  const trigger=area.querySelector('[data-map-on]'), off=area.querySelector('[data-map-off]'), host=area.querySelector('[data-map-host]'), template=area.querySelector('template');
  if(!trigger||!off||!host||!template)continue;
  trigger.hidden=false;
  trigger.addEventListener('click',()=>{host.replaceChildren(template.content.cloneNode(true));trigger.hidden=true;off.hidden=false;off.focus();});
  off.addEventListener('click',()=>{host.replaceChildren();off.hidden=true;trigger.hidden=false;trigger.focus();});
 }
})();
(() => {
 const hero=document.querySelector('[data-film-hero]'), media=hero?.querySelector('[data-hero-film]'), toggle=document.querySelector('[data-film-control]');
 if(!media||!toggle)return;
 const lowMotion=matchMedia('(prefers-reduced-motion: reduce)');
 let stopped=lowMotion.matches||navigator.connection?.saveData===true;
 const update=()=>{toggle.hidden=false;toggle.textContent=media.paused?'Lire la vidéo du restaurant':'Mettre la vidéo en pause';};
 const play=()=>{if(!media.getAttribute('src'))media.src=media.dataset.src;media.muted=true;media.play().catch(update);};
 media.addEventListener('play',update);media.addEventListener('pause',update);media.addEventListener('error',update);
 toggle.addEventListener('click',()=>{if(media.paused){stopped=false;play();}else{stopped=true;media.pause();}});
 lowMotion.addEventListener('change',e=>{if(e.matches){stopped=true;media.pause();}update();});
 document.addEventListener('visibilitychange',()=>{if(document.hidden)media.pause();else if(!stopped)play();});
 update();if(!stopped)play();
})();