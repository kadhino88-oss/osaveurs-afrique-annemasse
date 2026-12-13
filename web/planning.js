(() => {
 'use strict';
 const q=(s)=>document.querySelector(s);
 const root=q('#ops'), status=q('#message'), day=q('#day');
 const staff=root.dataset.mode==='staff';
 const prefix='/api/reservations';
 const now=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Paris',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
 const parisClock=new Intl.DateTimeFormat('fr-FR',{timeZone:'Europe/Paris',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
 const previousDay=(d)=>{const date=new Date(d+'T12:00:00Z');date.setUTCDate(date.getUTCDate()-1);return date.toISOString().slice(0,10);};
 const minutes=(value)=>{if(!/^\d{2}:\d{2}$/.test(value))return NaN;const [h,m]=value.split(':').map(Number);return h*60+m;};
 const clock=(m)=>[Math.floor((m%1440)/60),m%60].map(x=>String(x).padStart(2,'0')).join(':');
 const hhmm=(m)=>clock(m)+(m>=1440?' (lendemain)':'');
 const node=(tag,text,cls)=>{const el=document.createElement(tag);el.textContent=text;if(cls)el.className=cls;return el;};
 const tell=(s)=>{if(status.textContent!==s)status.textContent=s;};
 let token=0, editing=null, inflight=false, bookingAttempt=null;
 day.value=now;
 if(!staff)day.min=minutes(parisClock.format(new Date()))<60?previousDay(now):now;
 async function api(url,body){
  const response=await fetch(prefix+url,body===undefined?{cache:'no-store'}:{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body),cache:'no-store'});
  if(response.status===401){if(staff)window.location.assign('/admin/connexion/');throw new Error(staff?'Session terminée.':'Créneaux indisponibles en ligne. Appelez le restaurant.');}
  if(!response.headers.get('content-type')?.includes('application/json'))throw new Error('Planning non configuré ou accès expiré.');
  const data=await response.json(); if(!response.ok)throw new Error(data.error||'Planning indisponible.');
  return data;
 }
 const book=q('#book');
 function cancelEdit(){editing=null;bookingAttempt=null;if(book){book.querySelector('h3').textContent='Inscrire une réservation';q('#stop-edit').hidden=true;}}
 async function refresh(){
  const n=++token, d=day.value;
  if(!d){tell('Choisissez une date.');return;}
  try{
   if(!staff){
    const guests=q('#guests').valueAsNumber;
    if(!Number.isInteger(guests)||guests<1||guests>20){tell('Choisissez un nombre de personnes de 1 à 20.');q('#slots').replaceChildren();return;}
    if(guests>8){q('#slots').replaceChildren();tell('Pour plus de 8 personnes ou un événement, contactez le restaurant. Les grandes tables se préparent sur demande.');return;}
    const data=await api('/disponibilites?jour='+encodeURIComponent(d)+'&personnes='+guests);
    if(n!==token)return;
    const timestamp=new Date();
    const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Paris',year:'numeric',month:'2-digit',day:'2-digit'}).format(timestamp);
    const current=minutes(parisClock.format(timestamp));
    const upcoming=data.slots.filter(({start})=>d>today||(d===today&&start>=current)||(d===previousDay(today)&&start>=1440+current));
    q('#slots').replaceChildren(...upcoming.map(({start,available})=>{const row=node('li','');row.append(node('span',hhmm(start)),node('strong',available?'Disponible selon le planning':'Complet',available?'is-ready':'is-full'));return row;}));
    tell(upcoming.length?'':'Aucun créneau à venir pour cette date. Essayez une autre date ou appelez le restaurant.');
    return;
   }
   const data=await api('/equipe/planning?jour='+encodeURIComponent(d));
   if(n!==token)return;
   const owner=data.role==='owner';
   document.querySelectorAll('[data-owner-only]').forEach(el=>{el.hidden=!owner;});
   if(owner){
    const current=data.regular[0]?.duration;
    const duration=q('#duration-default input');
    if(document.activeElement!==duration&&current)duration.value=current;
   }
   const qty={};for(const t of data.tables){if(t.enabled)qty[t.seats]=(qty[t.seats]||0)+1;}
   const total=Object.entries(qty).reduce((n,[seats,k])=>n+Number(seats)*k,0);
   q('#tables').textContent=data.tables.length?data.tables.length+' tables · '+total+' places. '+Object.entries(qty).map(([seats,k])=>k+' × '+seats+' places').join(' · '):'Aucune table configurée.';
   q('#preset').hidden=Boolean(data.regular.length);
   q('#services').textContent=data.services.length?data.services.map(s=>hhmm(s.opens)+' à '+hhmm(s.closes)+' · '+s.duration+' min').join(' · '):'Aucun service configuré pour cette date.';
   q('#bookings').replaceChildren(...data.bookings.map(b=>{
    const li=node('li','');li.append(node('span',hhmm(b.starts)+' à '+hhmm(b.ends)+' · '+b.guests+' pers. · '+b.tableName+' · réf. '+b.id.slice(0,8)));
    const move=node('button','Déplacer','button plain');move.type='button';move.onclick=()=>{editing=b.id;bookingAttempt=null;book.elements.start.value=clock(b.starts);book.elements.nextDay.checked=b.starts>=1440;book.elements.guests.value=b.guests;book.querySelector('h3').textContent='Déplacer la réservation';q('#stop-edit').hidden=false;book.elements.start.focus();};
    const drop=node('button','Annuler','button plain');drop.type='button';drop.onclick=()=>{if(window.confirm('Annuler la réservation de '+hhmm(b.starts)+' ?'))void save('/annuler',{id:b.id},'Réservation annulée.');};
    li.append(move,drop);return li;
   }));
  }catch(e){if(n===token){if(!staff)q('#slots').replaceChildren();else document.querySelectorAll('[data-owner-only]').forEach(el=>{el.hidden=true;});tell(e.message||'Planning indisponible.');}}
 }
 async function save(route,body,success){
  if(inflight)return false;
  inflight=true;
  try{await api('/equipe'+route,body);await refresh();tell(success);return true;}
  catch(e){tell(e.message||'Impossible d’enregistrer.');return false;}
  finally{inflight=false;}
 }
 day.addEventListener('change',()=>{if(!staff)q('#slots').replaceChildren();else if(!editing)cancelEdit();void refresh();});
 if(staff){
  q('#stop-edit').onclick=cancelEdit;
  q('#issue-code').onclick=async()=>{
   if(!window.confirm('Générer un nouveau code et déconnecter la tablette actuelle ?'))return;
   try{const response=await fetch('/auth/tablette-code',{method:'POST',headers:{'content-type':'application/json'},body:'{}'});const out=await response.json();if(!response.ok)throw new Error(out.error);q('#new-code').textContent=out.code;q('#issued').hidden=false;}catch(e){tell(e.message||'Code non généré.');}
  };
  q('#sign-out').onclick=async()=>{try{const r=await fetch('/auth/deconnexion',{method:'POST',headers:{'content-type':'application/json'},body:'{}'});if(!r.ok)throw new Error('Déconnexion impossible.');window.location.assign('/admin/connexion/');}catch(e){tell(e.message);}};

  q('#duration-default').onsubmit=async(e)=>{e.preventDefault();const duration=e.currentTarget.elements.duration.valueAsNumber;await save('/duree-standard',{duration},'Durée standard enregistrée : '+duration+' min.');};
  q('#preset').onclick=()=>void save('/configuration-restaurant',{confirm:true},'Salle configurée : 21 tables et 102 places.');
  q('#table').onsubmit=async(e)=>{e.preventDefault();const f=e.currentTarget; if(await save('/table',{name:f.elements.name.value,seats:f.elements.seats.valueAsNumber},'Table ajoutée.'))f.reset();};
  q('#service').onsubmit=async(e)=>{e.preventDefault();const f=e.currentTarget;await save('/service',{day:day.value,opens:minutes(f.elements.opens.value),closes:minutes(f.elements.closes.value)+(f.elements.closeNext.checked?1440:0),duration:f.elements.duration.valueAsNumber},'Service ajouté.');};
  book.onsubmit=async(e)=>{e.preventDefault();const d={day:day.value,start:minutes(book.elements.start.value)+(book.elements.nextDay.checked?1440:0),guests:book.elements.guests.valueAsNumber},sig=JSON.stringify(d);if(!editing&&bookingAttempt?.sig!==sig)bookingAttempt={sig,id:crypto.randomUUID()};if(await save(editing?'/deplacer':'/inscrire',{...d,id:editing??bookingAttempt.id},editing?'Réservation déplacée.':'Réservation enregistrée.'))cancelEdit();};
 }else{
  q('#guests').addEventListener('change',()=>{q('#slots').replaceChildren();void refresh();});
  setInterval(()=>{if(!document.hidden)void refresh();},12000);
 }
 if('serviceWorker' in navigator)navigator.serviceWorker.register('/service-worker.js').catch(()=>{});
 void refresh();
})();
