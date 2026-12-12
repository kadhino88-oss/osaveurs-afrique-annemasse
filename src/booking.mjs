const JSON_HEADERS={'content-type':'application/json; charset=utf-8','cache-control':'private, no-store','x-content-type-options':'nosniff'};
const reply=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:JSON_HEADERS});
const isInt=(v,lo,hi)=>Number.isInteger(v)&&v>=lo&&v<=hi;
const goodDay=(s)=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&!Number.isNaN(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s;
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
const formError=()=>reply({error:'Saisie invalide.'},400);
const all=async(db,sql,...args)=>(await db.prepare(sql).bind(...args).all()).results;
const results=async(db,sql,...arg)=>(await all(db,sql,...arg))[0]??null;
// BOOKING_ROLE is passed by the server-side gateway only, never derived from request headers.
const staffRole=(_req,env)=>env.BOOKING_ROLE==='dg'?'owner':env.BOOKING_ROLE==='tablette'?'staff':null;
const ROOM=Object.freeze([[2,4],[4,8],[6,5],[8,4]]);
const PRESET=ROOM.flatMap(([seats,qty])=>Array.from({length:qty},(_,i)=>({name:`T${seats}-${String(i+1).padStart(2,'0')}`,seats})));
const NORMAL={opens:660,closes:1500,duration:90};
// The service is attached to its opening date. A specifically configured date replaces the weekly default.
const effective=`SELECT opens,closes,duration FROM services WHERE day=?1
 UNION ALL SELECT opens,closes,duration FROM regular_services
 WHERE weekday=CAST(strftime('%w',?1) AS INTEGER) AND NOT EXISTS(SELECT 1 FROM services WHERE day=?1)`;
const overlap=`b.day BETWEEN date(?1,'-1 day') AND date(?1,'+1 day')
 AND b.starts+1440*(julianday(b.day)-julianday(?1))<`;
const endedAfter=`b.ends+1440*(julianday(b.day)-julianday(?1))>`;
const rejectOverlap=`NOT EXISTS(SELECT 1 FROM bookings b WHERE b.table_id=t.id AND b.cancelled=0 AND ${overlap}s.duration+?2 AND ${endedAfter}?2 AND (?4 IS NULL OR b.id<>?4))`;
const allocation=`SELECT t.id AS table_id,s.duration FROM (${effective}) s CROSS JOIN room_tables t WHERE t.enabled=1 AND t.seats>=?3 AND ?2>=s.opens AND ?2+s.duration<=s.closes AND (?2-s.opens)%15=0 AND ${rejectOverlap} ORDER BY t.seats,t.id LIMIT 1`;
function validateSlot(v){
 return goodDay(v.day)&&isInt(v.start,0,2879)&&isInt(v.guests,1,20);
}
async function staffData(db,day){
 const tables=await all(db,'SELECT id,name,seats,enabled FROM room_tables ORDER BY seats,id');
 const services=await all(db, effective+' ORDER BY opens',day);
 const regular=await all(db,'SELECT weekday,opens,closes,duration FROM regular_services ORDER BY weekday,opens');
 const bookings=await all(db,'SELECT b.id,b.starts,b.ends,b.guests,t.name AS tableName FROM bookings b JOIN room_tables t ON b.table_id=t.id WHERE b.day=? AND b.cancelled=0 ORDER BY b.starts,b.table_id',day);
 return {tables,services,bookings,regular};
}
async function route(req,env){
 const url=new URL(req.url); const path=url.pathname,db=env.DB;
 if(!db) return reply({error:'Planning non configuré.'},503);
 if(path==='/api/reservations/disponibilites'&&req.method==='GET'){
  const day=url.searchParams.get('jour'),guests=Number(url.searchParams.get('personnes'));
  if(!goodDay(day)||!isInt(guests,1,20))return formError();
  const rows=await all(db,`WITH RECURSIVE effective(opens,closes,duration) AS (${effective}), slots(st,dur,cl) AS (
    SELECT opens,duration,closes FROM effective
    UNION ALL SELECT st+15,dur,cl FROM slots WHERE st+15+dur<=cl)
    SELECT st AS start, EXISTS(SELECT 1 FROM room_tables t WHERE t.enabled=1 AND t.seats>=?2 AND NOT EXISTS (
      SELECT 1 FROM bookings b WHERE b.table_id=t.id AND b.cancelled=0 AND ${overlap}slots.st+slots.dur AND ${endedAfter}slots.st)) AS available
    FROM slots WHERE st+dur<=cl ORDER BY st`,day,guests);
  return reply({day,slots:rows.map(x=>({start:x.start,available:Boolean(x.available)}))});
 }
 if(!path.startsWith('/api/reservations/equipe/'))return reply({error:'Page introuvable.'},404);
 const role=await staffRole(req,env);
 if(!role)return reply({error:'Accès réservé à l’équipe autorisée.'},403);
 if(req.method==='GET'&&path.endsWith('/planning')){
  const day=url.searchParams.get('jour');if(!goodDay(day))return formError();
  const planning=await staffData(db,day);
  return reply({...planning,role});
 }
 if(req.method!=='POST')return reply({error:'Méthode non autorisée.'},405);
 const action=path.split('/').at(-1);
 if(role!=='owner'&&!['inscrire','deplacer','annuler'].includes(action))return reply({error:'Réglage réservé au propriétaire.'},403);
 if(req.headers.get('origin')!==url.origin||!/^application\/json(?:;|$)/i.test(req.headers.get('content-type')||''))return reply({error:'Requête refusée.'},403);
 if(Number(req.headers.get('content-length'))>4096)return reply({error:'Requête trop grande.'},413);
 const bytes=await req.text();if(bytes.length>4096)return reply({error:'Requête trop grande.'},413);
 let v;try{v=JSON.parse(bytes);}catch{return formError();}if(!v||typeof v!=='object'||Array.isArray(v))return formError();
 if(action==='duree-standard'){
  if(!isInt(v.duration,30,240))return formError();
  const r=await all(db,`UPDATE regular_services SET duration=?1
   WHERE NOT EXISTS(SELECT 1 FROM regular_services WHERE closes-opens<?1)
   RETURNING weekday`,v.duration);
  return r.length?reply({duration:v.duration}):reply({error:'Aucun service régulier compatible.'},409);
 }
 if(path==='/api/reservations/equipe/configuration-restaurant'){
  if(v.confirm!==true)return formError();
  const tables=await all(db,'SELECT name,seats FROM room_tables');
  const regular=await all(db,'SELECT opens,closes,duration FROM regular_services');
  if(tables.some(row=>!PRESET.some(p=>p.name===row.name&&p.seats===row.seats))||
     regular.some(row=>Object.keys(NORMAL).some(k=>row[k]!==NORMAL[k])))
   return reply({error:'Une autre configuration existe déjà ; elle n’a pas été écrasée.'},409);
  const statements=PRESET.map(t=>db.prepare('INSERT INTO room_tables(name,seats) VALUES(?,?) ON CONFLICT(name) DO NOTHING').bind(t.name,t.seats));
  for(let weekday=0;weekday<7;weekday++)statements.push(db.prepare('INSERT INTO regular_services(weekday,opens,closes,duration) VALUES(?,?,?,?) ON CONFLICT(weekday,opens) DO NOTHING').bind(weekday,NORMAL.opens,NORMAL.closes,NORMAL.duration));
  await db.batch(statements);
  return reply({tables:PRESET.length,seats:PRESET.reduce((n,t)=>n+t.seats,0),...NORMAL});
 }
 if(path.endsWith('/table')){
  const name=typeof v.name==='string'?v.name.trim():'';
  if(!/^[\p{L}\p{N} .'-]{1,32}$/u.test(name)||!isInt(v.seats,1,20))return formError();
  // New table only. Preserve existing capacities for confirmed bookings.
  const r=await results(db,'INSERT INTO room_tables(name,seats) VALUES(?,?) ON CONFLICT(name) DO NOTHING RETURNING id',name,v.seats);
  return r?reply(r,201):reply({error:'Cette table existe déjà.'},409);
 }
 if(path.endsWith('/service')){
  if(!goodDay(v.day)||!isInt(v.opens,0,1439)||!isInt(v.closes,1,v.opens+1440)||!isInt(v.duration,30,240)||v.closes-v.opens<v.duration)return formError();
  const r=await results(db,`INSERT INTO services(day,opens,closes,duration)
   SELECT ?1,?2,?3,?4 WHERE NOT EXISTS(SELECT 1 FROM services WHERE day=?1 AND opens<?3 AND closes>?2)
   RETURNING day`,v.day,v.opens,v.closes,v.duration);
  return r?reply(r,201):reply({error:'Ce service chevauche un service existant.'},409);
 }
 if(path.endsWith('/inscrire')){
  if(!validateSlot(v)||typeof v.id!=='string'||!UUID.test(v.id))return formError();
  const r=await results(db,`INSERT INTO bookings(id,table_id,day,starts,ends,guests)
   SELECT ?4,z.table_id,?1,?2,?2+z.duration,?3 FROM (${allocation.replace(' AND (?4 IS NULL OR b.id<>?4)','')}) z WHERE 1
   ON CONFLICT(id) DO NOTHING RETURNING id`,v.day,v.start,v.guests,v.id);
  if(r)return reply(r,201);
  const same=await results(db,'SELECT id FROM bookings WHERE id=? AND day=? AND starts=? AND guests=? AND cancelled=0',v.id,v.day,v.start,v.guests);
  return same?reply(same):reply({error:'Aucune table disponible pour ce créneau.'},409);
 }
 if(path.endsWith('/deplacer')){
  if(!validateSlot(v)||typeof v.id!=='string'||!UUID.test(v.id))return formError();
  const r=await results(db,`WITH z AS MATERIALIZED (${allocation})
   UPDATE bookings SET day=?1,starts=?2,ends=?2+(SELECT duration FROM z),guests=?3,table_id=(SELECT table_id FROM z)
   WHERE id=?4 AND cancelled=0 AND EXISTS(SELECT 1 FROM z) RETURNING id`,v.day,v.start,v.guests,v.id);
  return r?reply(r):reply({error:'Déplacement impossible : créneau complet ou réservation introuvable.'},409);
 }
 if(path.endsWith('/annuler')){
  if(typeof v.id!=='string'||!UUID.test(v.id))return formError();
  const r=await results(db,'UPDATE bookings SET cancelled=1 WHERE id=? AND cancelled=0 RETURNING id',v.id);
  return r?reply(r):reply({error:'Réservation introuvable ou déjà annulée.'},404);
 }
 return reply({error:'Page introuvable.'},404);
}
export default {async fetch(req,env){
 try{return await route(req,env);}
 catch(e){console.error('Erreur planning',e?.name);return reply({error:'Planning indisponible. Réservation par téléphone.'},503);}
}};
