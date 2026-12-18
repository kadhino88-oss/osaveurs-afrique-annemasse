(() => {
  const tools = document.querySelector('.filter-tools'), field = document.querySelector('#recherche');
  if (!tools || !field) return;
  const groups = [...document.querySelectorAll('[data-category]')], entries = [...document.querySelectorAll('.menu-entry')];
  const norm = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  const keys = new Map(entries.map(el => [el, norm([el.dataset.name,el.querySelector('.dish-copy')?.textContent].filter(Boolean).join(' '))]));
  const state = document.querySelector('#resultats');
  function render() {
    const terms = norm(field.value).split(/\s+/).filter(Boolean);
    for (const row of entries) row.hidden = !terms.every(term => keys.get(row).includes(term));
    for (const group of groups) group.hidden = !group.querySelector('.menu-entry:not([hidden])');
    for (const link of document.querySelectorAll('.full-chips a')) link.hidden = document.getElementById(link.hash.slice(1)).hidden;
    for (const extra of document.querySelectorAll('.featured-plates,[data-menu-extra]')) extra.hidden = terms.length > 0;
    const count = entries.filter(row => !row.hidden).length;
    state.textContent = terms.length ? (count ? `${count} résultat${count > 1 ? 's' : ''}` : 'Aucun plat trouvé. Essayez un autre mot.') : '';
  }
  tools.hidden = false;
  field.addEventListener('input', render);
  document.querySelector('#effacer').addEventListener('click', () => { field.value = ''; render(); field.focus(); });
})();
