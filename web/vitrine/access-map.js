for (const region of document.querySelectorAll('[data-access-map]')) {
  const viewport = region.querySelector('[data-map-viewport]');
  const img = viewport.querySelector('img');
  const status = region.querySelector('[data-map-status]');
  const levels = [1, 1.5, 2, 2.5];
  let z = 0, x = 0, y = 0, pointer;
  const plus = region.querySelector('[data-map-action="plus"]');
  const minus = region.querySelector('[data-map-action="minus"]');
  const reset = region.querySelector('[data-map-action="reset"]');
  function draw(announce = false) {
    const scale = levels[z];
    const bx = viewport.clientWidth * (scale - 1) / 2;
    const by = viewport.clientHeight * (scale - 1) / 2;
    x = Math.max(-bx, Math.min(bx, x));
    y = Math.max(-by, Math.min(by, y));
    img.style.transform = `translate(${x}px, ${y}px) scale(${scale})`;
    viewport.classList.toggle('zoomed', z > 0);
    plus.disabled = z === levels.length - 1;
    minus.disabled = reset.disabled = z === 0;
    if (announce) status.textContent = `Zoom ${Math.round(scale * 100)} %`;
  }
  function zoom(delta) { z = Math.max(0, Math.min(levels.length - 1, z + delta)); draw(true); }
  plus.addEventListener('click', () => zoom(1));
  minus.addEventListener('click', () => zoom(-1));
  reset.addEventListener('click', () => { z = x = y = 0; draw(true); });
  viewport.addEventListener('keydown', event => {
    const directions = {ArrowLeft:[45,0], ArrowRight:[-45,0], ArrowUp:[0,45], ArrowDown:[0,-45]};
    if (event.key === '+' || event.key === '=') { event.preventDefault(); zoom(1); }
    else if (event.key === '-') { event.preventDefault(); zoom(-1); }
    else if (z && Object.hasOwn(directions, event.key)) {
      event.preventDefault(); x += directions[event.key][0]; y += directions[event.key][1]; draw();
    }
  });
  viewport.addEventListener('pointerdown', event => {
    if (!z || !event.isPrimary || event.button !== 0) return;
    pointer = {id:event.pointerId, x:event.clientX - x, y:event.clientY - y};
    viewport.setPointerCapture(event.pointerId);
  });
  viewport.addEventListener('pointermove', event => {
    if (pointer?.id !== event.pointerId) return;
    x = event.clientX - pointer.x; y = event.clientY - pointer.y; draw();
  });
  for (const eventName of ['pointerup','pointercancel','lostpointercapture']) viewport.addEventListener(eventName, () => { pointer = undefined; });
  new ResizeObserver(() => draw()).observe(viewport);
  region.querySelector('[data-map-controls]').hidden = false;
  draw();
}
