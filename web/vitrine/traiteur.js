(() => {
  const form = document.querySelector('#evenement');
  if (!form) return;
  const date = document.querySelector('#date-event'), output = document.querySelector('#event-result'), message = document.querySelector('#event-message'), email = document.querySelector('#event-email');
  const d = new Date();
  const fmt = n => String(n).padStart(2,'0');
  date.min = `${d.getFullYear()}-${fmt(d.getMonth()+1)}-${fmt(d.getDate())}`;
  form.hidden = false;
  form.addEventListener('input', () => { output.hidden = true; email.removeAttribute('href'); });
  form.addEventListener('submit', ev => {
    ev.preventDefault();
    if (!form.reportValidity()) return;
    const type = document.querySelector('#occasion').value, persons = document.querySelector('#convives').value;
    const when = document.querySelector('#heure-event')?.value;
    const detail = document.querySelector('#details-event').value.trim();
    const text = ['Bonjour,','',when ? 'Je souhaite réserver une table chez O’Saveurs d’Afrique.' : 'Je souhaite des renseignements pour un événement à O’Saveurs d’Afrique.','Occasion : '+type,'Date souhaitée : '+date.value.split('-').reverse().join('/'),...(when ? ['Heure souhaitée : '+when] : []),'Nombre de convives : '+persons, ...(detail ? ['Précisions : '+detail] : []),'',when ? 'Pourriez-vous me confirmer la disponibilité ?' : 'Pourriez-vous me préciser les possibilités, les tarifs et la disponibilité ?','','Merci.'].join('\n');
    message.value = text;
    email.href = 'mailto:osaveursdafriqueannemasse@gmail.com?subject='+encodeURIComponent((when ? 'Demande de réservation de table' : 'Demande groupe ou traiteur'))+'&body='+encodeURIComponent(text);
    output.hidden = false;
  });
})();
