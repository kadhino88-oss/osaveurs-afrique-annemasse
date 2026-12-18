import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import {createServer} from 'node:http';
import worker from '../src/index.mjs';
const root=new URL('../',import.meta.url);
const dgCode='verification-locale-aucune-cle-de-deploiement';
const day='2027-01-26';
function environment(){
 const sqlite=new DatabaseSync(':memory:');
 for(const file of ['0000_tables.sql','0001_service_regulier.sql','0002_connexion.sql'])sqlite.exec(readFileSync(new URL('migrations/'+file,root),'utf8'));
 const DB={prepare(sql){
  const stmt=sqlite.prepare(sql);
  return{bind(...args){
   const key=[...new Set([...sql.matchAll(/\?(\d+)/g)].map(x=>x[1]))];
   const bound=key.length?[Object.fromEntries(key.map(k=>[k,args[Number(k)-1]]))]:args;
   return {all:async()=>({results:stmt.all(...bound)}),run:async()=>{const v=stmt.run(...bound);return {...v,meta:{changes:v.changes}};}};
  }};
 },async batch(items){sqlite.exec('BEGIN');try{const out=[];for(const x of items)out.push(await x.all());sqlite.exec('COMMIT');return out;}catch(e){sqlite.exec('ROLLBACK');throw e;}}};
 const ASSETS={async fetch(req){
  const p=new URL(req.url).pathname;
  const f=new URL('web'+p,root);if(!f.href.startsWith(new URL('web/',root).href))throw Error('fixture path');
  try{return new Response(req.method==='HEAD'?null:readFileSync(f),{headers:{'content-type':p.endsWith('.html')?'text/html; charset=utf-8':'application/octet-stream'}});}
  catch{return new Response('Not found',{status:404});}
 }};
 return {sqlite,DB,ASSETS,DG_SETUP_CODE:dgCode};
}
async function http(t,env=environment()){
 const server=createServer(async(req,res)=>{
  try{
   const parts=[];for await(const part of req)parts.push(part);
   const u='http://127.0.0.1:'+server.address().port+req.url;
   const shape={method:req.method,headers:req.headers};
   if(parts.length)shape.body=Buffer.concat(parts);
   const result=await worker.fetch(new Request(u,shape),env);
   res.writeHead(result.status,Object.fromEntries(result.headers));res.end(Buffer.from(await result.arrayBuffer()));
  }catch(e){res.writeHead(500);res.end(e.name);}
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 t.after(()=>new Promise(resolve=>server.close(resolve)));
 const origin='http://127.0.0.1:'+server.address().port;
 async function call(path,{data,session,headers={}}={}){
  if(session)headers.cookie=session;
  if(data)headers={'content-type':'application/json',origin,...headers};
  return fetch(origin+path,{method:data?'POST':'GET',headers,body:data?JSON.stringify(data):undefined,redirect:'manual'});
 }
 return {call,env};
}
const api='/api/reservations';
const staff=api+'/equipe';
const boot=(call,session)=>call(staff+'/configuration-restaurant',{data:{confirm:true},session});
async function login(call,role,code){
 const r=await call('/auth/connexion',{data:{role,code}});
 const cookie=r.headers.get('set-cookie');
 return {r,cookie,session:cookie?.split(';')[0]};
}
test('standalone HTTP: gates deny guests and forged headers, without ChatGPT sign-in',async t=>{
 const {call}=await http(t);
 assert.match(await (await call('/admin/connexion/')).text(),/Aucun compte ChatGPT nécessaire/);
 assert.equal((await call('/admin/')).status,303);
 assert.equal((await call('/tables.html')).status,404);
 assert.equal((await call('/disponibilites/')).status,303);
 assert.equal((await call('/app.webmanifest')).status,200);
 assert.equal((await call('/service-worker.js')).status,200);
 const forged={ 'oai-authenticated-user-id':'dg','oai-authenticated-user-email':'dg@example.invalid' };
 assert.equal((await call(staff+'/planning?jour='+day,{headers:forged})).status,401);
 assert.equal((await login(call,'dg','abcdefghijklmnopqrstuvwxy1234567')).r.status,401);
 const dg=await login(call,'dg',dgCode);assert.equal(dg.r.status,200);
 for(const attr of ['HttpOnly','SameSite=Strict','Secure','Path=/'])assert.ok(dg.cookie.includes(attr));
 const app=await call('/admin/',{session:dg.session});
 assert.equal(app.status,200);assert.ok(app.headers.get('cache-control').includes('no-store'));
 assert.equal((await call('/auth/tablette-code',{data:{},session:dg.session,headers:{origin:'https://elsewhere.invalid'}})).status,403);
});
test('DG configures and revokes the tablet; table cannot alter room; shared availability syncs',async t=>{
 const {call,env}=await http(t);
 const dg=await login(call,'dg',dgCode);
 const p=await boot(call,dg.session);
 assert.deepEqual(await p.json(),{tables:21,seats:102,opens:660,closes:1500,duration:90});
 const code=(await (await call('/auth/tablette-code',{data:{},session:dg.session})).json()).code;
 assert.match(code,/^[a-zA-Z0-9_-]{43}$/);
 assert.notEqual(env.sqlite.prepare('SELECT digest FROM tablet_access').get().digest,code);
 const tb=await login(call,'tablette',code);assert.equal(tb.r.status,200);
 const get=await call(staff+'/planning?jour='+day,{session:tb.session});assert.equal((await get.json()).role,'staff');
 assert.equal((await call('/auth/tablette-code',{data:{},session:tb.session})).status,403);
 assert.equal((await call(staff+'/duree-standard',{data:{duration:60},session:tb.session})).status,403);
 const id=[];
 for(let i=0;i<4;i++){id.push(randomUUID());assert.equal((await call(staff+'/inscrire',{data:{day,start:1170,guests:8,id:id[i]},session:tb.session})).status,201);}
 const availability=async()=>((await (await call(api+'/disponibilites?jour='+day+'&personnes=8',{session:dg.session})).json()).slots).find(s=>s.start===1170).available;
 assert.equal(await availability(),false);
 assert.equal((await call(staff+'/inscrire',{data:{day,start:1170,guests:8,id:randomUUID()},session:tb.session})).status,409);
 assert.equal((await call(staff+'/deplacer',{data:{day,start:1260,guests:8,id:id[0]},session:tb.session})).status,200);
 assert.equal(await availability(),true);
 for(const v of id)assert.equal((await call(staff+'/annuler',{data:{id:v},session:tb.session})).status,200);
 const replacement=(await(await call('/auth/tablette-code',{data:{},session:dg.session})).json()).code;
 assert.notEqual(replacement,code);
 assert.equal((await call(staff+'/planning?jour='+day,{session:tb.session})).status,401);
 assert.equal((await login(call,'tablette',code)).r.status,401);
 assert.equal((await login(call,'tablette',replacement)).r.status,200);
 assert.equal((await call('/auth/deconnexion',{data:{},session:dg.session})).status,200);
 assert.equal((await call(staff+'/planning?jour='+day,{session:dg.session})).status,401);
 assert.equal(env.sqlite.prepare('SELECT count(*) AS n FROM bookings WHERE cancelled=0').get().n,0);
});
test('repeated invalid code attempts are throttled; never store clear codes',async t=>{
 const {call,env}=await http(t);
 for(let i=0;i<12;i++)assert.equal((await login(call,'tablette','wrong-long-unpredictable-not-our-code')).r.status,401);
 const blocked=await login(call,'tablette','wrong-long-unpredictable-not-our-code');assert.equal(blocked.r.status,429);
 assert.equal(env.sqlite.prepare('SELECT attempts FROM auth_attempts').get().attempts,12);
 assert.equal(env.sqlite.prepare('SELECT count(*) AS n FROM access_sessions').get().n,0);
});

test('seven vitrine pages and /admin use one origin; private preview stays gated',async t=>{
 const {call,env}=await http(t);
 const dg=await login(call,'dg',dgCode);
 for(const p of ['/','/restaurant/','/carte/','/reserver/','/traiteur/','/contact/','/informations/']){
  const r=await call(p,{session:dg.session});assert.equal(r.status,200,p);
  const html=await r.text();assert.match(html,/id="contenu"/);assert.match(html,/href="\/admin\/"/);
  assert.match(html,/noindex, nofollow/);assert.doesNotMatch(html,/demo-disponibilites|__SITE_ORIGIN__/);
  assert.equal((await call(p)).status,303,p);
 }
 assert.equal((await call('/assets/carte/tchepe-du-restaurant.webp')).status,401);
 assert.equal((await call('/assets/carte/tchepe-du-restaurant.webp',{session:dg.session})).status,200);
 assert.equal((await call('/vitrine/index.html')).status,404);
 assert.equal((await call('/sitemap.xml')).status,404);
 assert.equal((await call('/menu.js',{session:dg.session})).status,200);
 // Production mode is a separate, explicit HTTPS origin setting.
 const host='https://restaurant.example.invalid';
 const published={...env,VITRINE_PUBLIC:'enabled',SITE_ORIGIN:host};
 const request=(p,config=published)=>worker.fetch(new Request(host+p),config);
 const home=await request('/');assert.equal(home.status,200);
 const markup=await home.text();assert.match(markup,/rel="canonical" href="https:\/\/restaurant.example.invalid\/"/);
 assert.equal(home.headers.get('x-robots-tag'),null);assert.doesNotMatch(markup,/Aperçu privé/);
 assert.equal((await request('/admin/')).status,303);
 assert.match(await (await request('/robots.txt')).text(),/Disallow: \/admin\//);
 const sitemap=await (await request('/sitemap.xml')).text();assert.equal((sitemap.match(/<loc>/g)||[]).length,7);
 assert.doesNotMatch(sitemap,/admin/);
 assert.equal((await request('/assets/carte/tchepe-du-restaurant.webp')).status,200);
 assert.equal((await request('/disponibilites/')).status,303);
 const active={...published,PUBLIC_AVAILABILITY:'enabled'};
 assert.equal((await request('/disponibilites/',active)).status,200);
 assert.match(await (await request('/reserver/',active)).text(),/href="\/disponibilites\//);
 assert.equal((await boot(call,dg.session)).status,200);
 const publicSlots=await request(api+'/disponibilites?jour='+day+'&personnes=4',active);
 assert.equal(publicSlots.status,200);
 const slots=await publicSlots.json();
 assert.deepEqual(Object.keys(slots).sort(),['day','slots']);assert.ok(slots.slots.length>0);
 assert.ok(slots.slots.every(s=>Object.keys(s).sort().join(',')==='available,start'));
 assert.equal((await request(staff+'/planning?jour='+day,active)).status,401);
 const bad=await request('/',{...published,SITE_ORIGIN:'https://other.invalid'});
 assert.equal(bad.status,303);
});

test('Le code DG peut être une phrase de passe ponctuée sans changer le code tablette',async t=>{
 const env=environment();
 const pass='Fiction ! Exemple sûr, pour tests.';
 env.DG_SETUP_CODE=' '+pass+'\n';
 const {call}=await http(t,env);
 assert.equal((await login(call,'dg','trop-court')).r.status,401);
 assert.equal((await login(call,'dg',pass+'?')).r.status,401);
 const dg=await login(call,'dg',pass);
 assert.equal(dg.r.status,200);
 const reply=await call('/auth/tablette-code',{data:{},session:dg.session});
 assert.equal(reply.status,200);
 const code=(await reply.json()).code;
 assert.equal((await login(call,'tablette',pass)).r.status,401);
 assert.equal((await login(call,'tablette',code)).r.status,200);
});

test('carte : même accès restaurant, modifications persistées et carte publique mise à jour',async t=>{
 const {call}=await http(t);
 assert.equal((await call('/api/carte/')).status,401);
 assert.equal((await call('/admin/carte/')).status,303);
 const {session}=await login(call,'dg',dgCode);
 assert.equal((await call('/admin/carte/',{session})).status,200);
 const menu=await (await call('/api/carte/',{session})).json();
 assert.equal(menu.items.length,54);
 assert.equal(menu.items.find(x=>x.id==='plat-eau-bouteille')?.price,'2');
 const old=menu.items.find(x=>x.name==='Mafé poulet');
 const change={...old,price:'18,50',name:'Mafé poulet recette de test & famille'};
 assert.equal((await call('/api/carte/',{data:change,session,headers:{origin:'https://autre.example'}})).status,403);
 assert.equal((await call('/api/carte/',{data:{...change,photo:'https://autre.example/photo.webp'},session})).status,400);
 assert.equal((await call('/api/carte/',{data:change,session})).status,200);
 assert.equal((await call('/api/carte/',{data:change,session})).status,409);
 const changed=await (await call('/carte/',{session})).text();
 assert.match(changed,/Mafé poulet recette de test &amp; famille/);
 assert.match(changed,/18,50 €/);
 const home=await (await call('/',{session})).text();
 assert.match(home,/data-dish-carousel/);
 assert.match(home,/<strong>Mafé poulet recette de test &amp; famille<\/strong>[\s\S]{0,180}<b>18,50 €<\/b>/);
 assert.match(home,/data-hero-film><source src="\/assets\/film-accueil\.mp4"/);
 assert.equal([...home.matchAll(/<video autoplay muted loop playsinline[^>]*>/g)].length,2);
 assert.doesNotMatch(home,/<video[^>]+\bcontrols\b|data-film-control|Voir la vidéo originale|Vidéo originale :/);
 assert.equal((home.match(/<a[^>]+class="button [^"]+"[^>]*>Réserver une table<\/a>/g)||[]).length,1);
 assert.doesNotMatch(home,/class="mobile-actions"|class="ticker-stop"/);
 assert.match(home,/source src="\/assets\/fb-assiettes-en-video\.mp4"/);
 const hide={...change,shown:false,version:1};
 assert.equal((await call('/api/carte/',{data:hide,session})).status,200);
 assert.doesNotMatch(await (await call('/carte/',{session})).text(),/Mafé poulet recette de test/);
 assert.doesNotMatch(await (await call('/',{session})).text(),/data-dish-card[^>]*>[\s\S]{0,180}mafe-poulet-arachide-maison/);
 const fresh=await (await call('/api/carte/',{data:{...old,id:null,version:0,name:'Menu test local'},session})).json();
 assert.equal(fresh.ok,true);
 assert.match(await (await call('/carte/',{session})).text(),/Menu test local/);
});
test('plan sans traceur sur accès et réservation, avec zoom et itinéraire',async t=>{
 const {call}=await http(t);
 const {session}=await login(call,'dg',dgCode);
 for(const path of ['/contact/','/reserver/']){
  const res=await call(path,{session});
  assert.equal(res.status,200);
  const html=await res.text();
  assert.match(html,/data-map-viewport/);
  assert.match(html,/data-map-action="plus"/);
  assert.match(html,/src="\/access-map.js"/);
  assert.doesNotMatch(html,/<iframe[^>]+google/);
  assert.match(html,/href="https:\/\/www\.google\.com\/maps\//);
 }
 const script=await call('/access-map.js',{session});
 assert.equal(script.status,200);
 assert.match(await script.text(),/setPointerCapture/);
});

test('photos réelles : ancienne illustration retirée sans perdre la modification équipe',async t=>{
 const env=environment();
 const {call}=await http(t,env);
 const {session}=await login(call,'dg',dgCode);
 const before=await (await call('/api/carte/',{session})).json();
 assert.equal(before.items.length,54);
 assert.equal(before.items.filter(x=>!['boissons','desserts'].includes(x.category)&&x.photo).length,34);
 assert.equal(before.items.filter(x=>['boissons','desserts'].includes(x.category)&&x.photo).length,19);
 assert.equal(before.items.filter(x=>x.category==='accompagnements'&&x.photo).length,8);
 assert.equal(before.items.find(x=>x.name==='Tchèpe rouge au poisson').photo,'/assets/carte/tchepe-poisson-maison.webp');
 const tchepePoulet=before.items.find(x=>x.id==='plat-tchepe-poulet');
 assert.equal(tchepePoulet.price,before.items.find(x=>x.name==='Tchèpe rouge au poisson').price);
 assert.equal(tchepePoulet.photo,'/assets/carte/tchepe-poulet-maison.webp');
 assert.equal((await call(tchepePoulet.photo,{session})).status,200);
 assert.equal(before.items.find(x=>x.name==='Poulet braisé').photo,'/assets/carte/poulet-braise-riz-blanc-maison.webp');
 assert.equal(before.items.find(x=>x.name==='Tchèpe rouge à la viande').photo,'/assets/carte/tchepe-viande-maison.webp');
 assert.equal(before.items.find(x=>x.name==='Spaghetti rognon ou gésiers').photo,'/assets/carte/spaghettis-rognon-maison.webp');
 assert.equal(before.items.find(x=>x.name==='Capitaine braisé').photo,'/assets/carte/capitaine-braise-attieke-maison.webp');
 assert.equal(before.items.find(x=>x.name==='Tilapia braisé').photo,'/assets/carte/tilapia-braise-maison.webp');
 assert.equal(before.items.find(x=>x.name==='Sauce simple').photo,'/assets/carte/sauce-simple-maison.webp');
 assert.equal(before.items.find(x=>x.name==='Pintade braisée').photo,'/assets/carte/pintade-braisee-maison.webp');
 assert.equal((await call('/assets/carte/pintade-braisee-maison.webp',{session})).status,200);
 assert.equal(before.items.find(x=>x.name==='Menu enfant').photo,'/assets/carte/menu-enfant-pagne.webp');
 assert.equal((await call('/assets/carte/menu-enfant-pagne.webp',{session})).status,200);
 assert.equal((await call('/assets/carte/sauce-simple-maison.webp',{session})).status,200);
 assert.equal((await call('/assets/carte/tilapia-braise-maison.webp',{session})).status,200);
 assert.equal((await call('/assets/carte/capitaine-braise-attieke-maison.webp',{session})).status,200);
 for(const path of ['/assets/carte/tchepe-viande-maison.webp','/assets/carte/spaghettis-rognon-maison.webp']) assert.equal((await call(path,{session})).status,200,path);
 const carteSoupe=await (await call('/carte/',{session})).text();
 assert.equal(before.items.filter(x=>x.name==='Soupe de tripes et de queue de veau').length,1);
 assert.equal(before.items.find(x=>x.name==='Soupe de tripes et de queue de veau')?.price,'17');
 assert.doesNotMatch(carteSoupe,/class="plate-card sauce-photo"|Soupe de tripes et de pieds de veau/);
 assert.doesNotMatch(carteSoupe,/Source de la photo :|photo du TikTok/);
 for(const x of before.items.filter(x=>x.category==='accompagnements')) assert.equal((await call(x.photo,{session})).status,200,x.name);
 const item=before.items.find(x=>x.name==='Pastels');
 assert.equal(item.photo,'/assets/carte/pastels-poisson.webp');
 assert.equal(before.items.find(x=>x.name==='Gésiers de poulet').photo,'/assets/carte/gesiers-poulet-maison.webp');
 assert.equal((await call('/assets/carte/gesiers-poulet-maison.webp',{session})).status,200);
 const saved={...item,description:'Viande ou poisson',price:'8',photo:'/assets/carte/illustration-pastels.webp',shown:true};
 env.sqlite.prepare('INSERT INTO site_menu_edits(id,data,version) VALUES(?,?,1)').run(item.id,JSON.stringify(saved));
 const html=await (await call('/carte/',{session})).text();
 assert.match(html,/Pastels<small>Viande ou poisson<\/small><\/span><\/span><strong>8 €/);
 assert.doesNotMatch(html,/illustration-pastels\.webp/);
 const home=await (await call('/',{session})).text();
 assert.doesNotMatch(home,/studio-accueil-/);
 assert.doesNotMatch(home,/class="food-live-photos"|class="food-photos"|fb-foutou-sauce\.webp/);
 assert.match(home,/Capitaine grillé<\/strong><small>Accompagné d’attiéké<\/small>/);
 assert.match(home,/Accompagné de riz blanc/);
 assert.match(home,/Accompagné de sauce gombo/);
 assert.match(home,/capitaine-grille-attieke-maison\.webp/);
 assert.match(home,/placali-gombo-maison\.webp/);
 const carouselPhotos=[...home.matchAll(/data-dish-card>(?:<picture[^>]*>)?<img src="([^"]+)"/g)].map(m=>m[1]);
 assert.equal(carouselPhotos.length,6);
 assert.equal(new Set(carouselPhotos).size,6);
 assert.ok(carouselPhotos.includes("/assets/carte/tchepe-viande-maison.webp"));
});

test('O’Saveurs : les nouvelles assiettes, le portrait et le récit sont servis',async t=>{
 const {call}=await http(t,environment());
 const {session}=await login(call,'dg',dgCode);
 const rest=await (await call('/restaurant/',{session})).text();
 assert.match(rest,/Mon histoire, ma passion/);
 assert.match(rest,/Le Mahou/);
 assert.match(rest,/La Base 225/);
 assert.match(rest,/masso-toure-en-cuisine-maison\.webp/);
 const carte=await (await call('/carte/',{session})).text();
 const names=['samoussa-gesiers-poivrons','mafe-poulet-arachide','tilapia-grille-attieke','soupe-pintade','capitaine-grille-attieke','yassa-poulet-oignons-olives','placali-gombo','tilapia-frit','soupe-tripes-pieds-veau'];
 for(const name of names){
  assert.ok(carte.includes(name+'-maison.webp'),name);
  const photo=await call('/assets/carte/'+name+'-maison.webp',{session});
  assert.equal(photo.status,200,name);
 }
 assert.equal((await call('/assets/masso-toure-en-cuisine-maison.webp',{session})).status,200);
});
