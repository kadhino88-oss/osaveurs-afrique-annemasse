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
    const button=ticker.querySelector('[data-ticker-pause]');
    const viewport=ticker.querySelector('.saveurs-ticker-window');
    const icon=button?.querySelector('span');
    if(!button||!icon||!viewport)continue;
    let stationary=reduced.matches,paused=stationary;
    const paint=()=>{
      ticker.dataset.static=String(stationary);
      ticker.dataset.paused=String(paused);
      if(stationary)viewport.setAttribute('tabindex','0');
      else viewport.removeAttribute('tabindex');
      const label=paused?'Démarrer le défilement':'Mettre le défilement en pause';
      button.setAttribute('aria-label',label);
      button.title=label;
      icon.textContent=paused?'▶':'Ⅱ';
    };
    button.addEventListener('click',()=>{
      if(stationary){viewport.scrollLeft=0;stationary=false;paused=false;}
      else paused=!paused;
      paint();
    });
    reduced.addEventListener('change',()=>{
      stationary=reduced.matches;paused=stationary;paint();
    });
    paint();ticker.dataset.ready='true';button.hidden=false;
  }
  if (!reduced.matches && 'IntersectionObserver' in window) {
    const reveal = new IntersectionObserver(entries => entries.forEach(entry => {
      if (entry.isIntersecting) { entry.target.classList.add('has-entered');reveal.unobserve(entry.target); }
    }),{threshold:0.16});
    document.querySelectorAll('.section-title,.gallery-grid,.photo-cards,.restaurant-map,.event-copy').forEach(el=>reveal.observe(el));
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
(() => {
  for (const carousel of document.querySelectorAll('[data-dish-carousel]')) {
    const track=carousel.querySelector('[data-dish-track]');
    const cards=[...track.querySelectorAll('[data-dish-card]')];
    const controls=carousel.querySelector('[data-dish-controls]');
    const play=controls.querySelector('[data-dish-play]');
    const count=controls.querySelector('[data-dish-count]');
    const status=carousel.querySelector('[data-dish-status]');
    if(cards.length<2)return;
    const dots=cards.map(()=>document.createElement('i'));
    controls.querySelector('.dish-carousel-dots').replaceChildren(...dots);
    const reduced=matchMedia('(prefers-reduced-motion: reduce)');
    let index=0, destination=null, paused=reduced.matches, visible=false, hovering=false, focused=false, timer;
    const position=card=>card.offsetLeft-track.clientLeft;
    const paint=()=>{
      count.textContent=(index+1)+' / '+cards.length;
      dots.forEach((dot,n)=>dot.classList.toggle('is-current',n===index));
      cards.forEach((card,n)=>card.classList.toggle('is-featured',n===index));
    };
    const nearest=()=>cards.reduce((best,card,n)=>Math.abs(position(card)-track.scrollLeft)<Math.abs(position(cards[best])-track.scrollLeft)?n:best,0);
    const stop=()=>{clearTimeout(timer);timer=undefined;};
    const schedule=()=>{stop();if(!paused&&!reduced.matches&&visible&&!hovering&&!focused&&!document.hidden)timer=setTimeout(()=>go(index+1),4100);};
    const reflect=()=>{play.textContent=paused?'▶':'Ⅱ';play.setAttribute('aria-label',paused?'Reprendre le carrousel':'Pause du carrousel');play.title=play.getAttribute('aria-label');schedule();};
    const go=(n,manual=false)=>{
      index=(n+cards.length)%cards.length;destination=index;
      const left=position(cards[index]);
      track.scrollTo({left,behavior:reduced.matches?'instant':'smooth'});
      if(Math.abs(track.scrollLeft-left)<2)destination=null;
      paint();
      if(manual)status.textContent='Plat '+(index+1)+' sur '+cards.length+' : '+cards[index].querySelector('strong').textContent+'.';
      schedule();
    };
    const interact=()=>{destination=null;paused=true;reflect();};
    for(const [selector,step] of [['[data-dish-prev]',-1],['[data-dish-next]',1]]){
      controls.querySelector(selector).addEventListener('click',()=>{paused=true;go(index+step,true);reflect();});
    }
    play.addEventListener('click',()=>{paused=!paused;if(reduced.matches&& !paused){go(index+1,true);paused=true;}reflect();});
    track.addEventListener('pointerdown',e=>{if(e.pointerType==='touch')interact();},{passive:true});
    track.addEventListener('wheel',e=>{if(Math.abs(e.deltaX)>Math.abs(e.deltaY)||e.shiftKey)interact();},{passive:true});
    track.addEventListener('scroll',()=>{
      if(destination!==null){if(Math.abs(position(cards[destination])-track.scrollLeft)<3)destination=null;return;}
      index=nearest();paint();
    },{passive:true});
    track.addEventListener('keydown',e=>{if(!['ArrowLeft','ArrowRight'].includes(e.key))return;e.preventDefault();paused=true;go(index+(e.key==='ArrowRight'?1:-1),true);reflect();});
    carousel.addEventListener('pointerenter',e=>{if(e.pointerType==='mouse'){hovering=true;schedule();}});
    carousel.addEventListener('pointerleave',()=>{hovering=false;schedule();});
    carousel.addEventListener('focusin',()=>{focused=true;schedule();});
    carousel.addEventListener('focusout',e=>{if(!carousel.contains(e.relatedTarget)){focused=false;schedule();}});
    document.addEventListener('visibilitychange',schedule);
    reduced.addEventListener('change',()=>{paused=reduced.matches;reflect();});
    if('IntersectionObserver' in window)new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;schedule();},{threshold:.35}).observe(track);
    else visible=true;
    controls.hidden=false;play.hidden=reduced.matches;
    reduced.addEventListener('change',()=>{play.hidden=reduced.matches;});
    carousel.dataset.ready='true';paint();reflect();
  }
})();
