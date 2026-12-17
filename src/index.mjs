import { renderMenu, menuApi } from './site-menu.mjs';
import booking from './booking.mjs';
const H={
 'cache-control':'no-store, private','x-content-type-options':'nosniff','x-robots-tag':'noindex, nofollow',
 'referrer-policy':'no-referrer','content-security-policy':"default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'; object-src 'none'"
};
const json=(body,status=200,extra={})=>new Response(JSON.stringify(body),{status,headers:{...H,'content-type':'application/json; charset=utf-8',...extra}});
const SESSION='__Host-os_session';
const LIFE={dg:8*60*60,tablette:16*60*60};
const tabletKeyPattern=/^[a-zA-Z0-9_-]{32,96}$/;
const directionCode=value=>{
 const code=typeof value==='string'?value.trim():'';
 return code.length>=20&&code.length<=128&&!/[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/u.test(code)?code:null;
};
const tokenPattern=/^[a-zA-Z0-9_-]{43}$/;
const enc=new TextEncoder();
const hash=async(value)=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode(value))),v=>v.toString(16).padStart(2,'0')).join('');
const random=()=>btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))).replace(/=+$/,'').replaceAll('+','-').replaceAll('/','_');
const same=(a,b)=>{let inv=a.length^b.length;for(let i=0;i<64;i++)inv|=(a.charCodeAt(i)||0)^(b.charCodeAt(i)||0);return inv===0;};
const now=()=>Math.floor(Date.now()/1000);
const first=async(db,sql,...args)=>(await db.prepare(sql).bind(...args).all()).results[0]??null;
const setCookie=(token,age)=>SESSION+'='+token+'; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age='+age;
function rawSession(req){
 const str=req.headers.get('cookie')||'';
 const found=str.split(';').map(x=>x.trim()).filter(x=>x.startsWith(SESSION+'='));
 if(found.length!==1)return null;
 const t=found[0].slice(SESSION.length+1);
 return tokenPattern.test(t)?t:null;
}
async function session(req,env){
 const t=rawSession(req);if(!t)return null;
 const d=await hash('session:'+t);
 return await first(env.DB,'SELECT role FROM access_sessions WHERE digest=? AND expires>?',d,now());
}
function redirect(path){return new Response(null,{status:303,headers:{...H,location:path}});}
async function asset(req,env,path,secure=true){
 const r=await env.ASSETS.fetch(new Request(new URL(path,req.url),{method:req.method}));
 const headers=new Headers(r.headers);
 if(secure||path.endsWith('.html'))for(const [k,v] of Object.entries(H))headers.set(k,v);
 return new Response(r.body,{status:r.status,statusText:r.statusText,headers});
}
async function body(req,url){
 if(req.method!=='POST'||req.headers.get('origin')!==url.origin||!/^application\/json(?:;|$)/i.test(req.headers.get('content-type')||''))return null;
 const len=Number(req.headers.get('content-length')||0);
 if(len>2048)return null;
 const t=await req.text(); if(t.length>2048)return null;
 try{const d=JSON.parse(t);return d&&typeof d==='object'&&!Array.isArray(d)?d:null;}catch{return null;}
}
async function auth(req,env,url){
 const p=url.pathname;const d=await body(req,url);if(!d)return json({error:'Requête refusée.'},403);
 if(p==='/auth/connexion'){
  const configured=directionCode(env.DG_SETUP_CODE);
  if(!configured)return json({error:'La direction doit initialiser le service.'},503);
  const incoming=d.role==='dg'?directionCode(d.code):d.role==='tablette'&&typeof d.code==='string'&&tabletKeyPattern.test(d.code)?d.code:null;
  if(!incoming)return json({error:'Code non reconnu.'},401);
  const b=Math.floor(now()/900);
  const ip=req.headers.get('cf-connecting-ip')||'local';
  const scope=await hash('attempt:'+configured+':'+ip);
  const attempt=await first(env.DB,`INSERT INTO auth_attempts(scope,bucket,attempts) VALUES(?,?,1)
   ON CONFLICT(scope,bucket) DO UPDATE SET attempts=attempts+1 WHERE attempts<12 RETURNING attempts`,scope,b);
  if(!attempt)return json({error:'Trop d’essais. Réessaie dans quelques minutes.'},429,{'retry-after':'900'});
  const selected=d.role==='dg'?await hash('dg:'+configured):((await first(env.DB,'SELECT digest FROM tablet_access WHERE id=1'))?.digest||'0'.repeat(64));
  const submitted=await hash(d.role+':'+incoming);
  if(!same(selected,submitted))return json({error:'Code non reconnu.'},401);
  const t=random(), digest=await hash('session:'+t);
  const age=LIFE[d.role];
  // Reconfirm the code at insertion, so simultaneous tablet rotation cannot issue a stale session.
  const created=d.role==='tablette'?await first(env.DB,`INSERT INTO access_sessions(digest,role,expires)
    SELECT ?,'tablette',? WHERE EXISTS(SELECT 1 FROM tablet_access WHERE id=1 AND digest=?)
    RETURNING role`,digest,now()+age,submitted)
    :await first(env.DB,"INSERT INTO access_sessions(digest,role,expires) VALUES(?,'dg',?) RETURNING role",digest,now()+age);
  if(!created)return json({error:'Code renouvelé. Demande le nouveau code à la direction.'},401);
  await env.DB.batch([
   env.DB.prepare('DELETE FROM access_sessions WHERE expires<=?').bind(now()),
   env.DB.prepare('DELETE FROM auth_attempts WHERE bucket<?').bind(b-4),
   env.DB.prepare('DELETE FROM auth_attempts WHERE scope=? AND bucket=?').bind(scope,b)
  ]);
  return json({ok:true},200,{'set-cookie':setCookie(t,age)});
 }
 const actor=await session(req,env);
 if(p==='/auth/deconnexion'){
  const t=rawSession(req);
  if(t)await env.DB.prepare('DELETE FROM access_sessions WHERE digest=?').bind(await hash('session:'+t)).run();
  return json({ok:true},200,{'set-cookie':setCookie('',0)});
 }
 if(p==='/auth/tablette-code'){
  if(actor?.role!=='dg')return json({error:'Réservé à la direction.'},403);
  const code=random();
  await env.DB.batch([
   env.DB.prepare('INSERT INTO tablet_access(id,digest) VALUES(1,?) ON CONFLICT(id) DO UPDATE SET digest=excluded.digest').bind(await hash('tablette:'+code)),
   env.DB.prepare("DELETE FROM access_sessions WHERE role='tablette'").bind()
  ]);
  return json({code});
 }
 return json({error:'Page introuvable.'},404);
}
const safeAssets=new Set(['/style.css','/planning.css','/planning.js','/login.js','/ambiance.js','/app.webmanifest','/service-worker.js','/tablette-192.png','/tablette-512.png','/assets/fraunces.ttf','/assets/manrope.ttf','/assets/manrope-bold.ttf','/hors-ligne.html']);
const routes=new Set(['/','/restaurant/','/carte/','/reserver/','/traiteur/','/contact/','/informations/']);
const publicOrigin=(env,origin)=>{
 if(env.VITRINE_PUBLIC!=='enabled'||typeof env.SITE_ORIGIN!=='string')return null;
 try{const u=new URL(env.SITE_ORIGIN);return u.origin===origin&&u.protocol==='https:'&&u.href===u.origin+'/'?u.origin:null;}catch{return null;}
};
async function vitrine(req,env,p,origin){
 const upstream=await env.ASSETS.fetch(new Request(new URL('/vitrine'+p+'index.html',req.url),{method:'GET'}));
 if(!upstream.ok)return json({error:'Page introuvable.'},404);
 let html=await upstream.text();
 if(p==='/carte/')html=await renderMenu(html,env.DB);
 if(p==='/'&&env.DB){
  const base=await env.ASSETS.fetch(new Request(new URL('/vitrine/carte/index.html',req.url)));
  if(base.ok)html=await renderMenu(html,env.DB,await base.text());
 }
 const site=origin||new URL(req.url).origin;
 html=html.replaceAll('__SITE_ORIGIN__',site);
 const footer="<footer class=\"footer\" id=\"pied-de-page\"><div class=\"wrap footer-grid\">\n<div class=\"footer-location\"><a class=\"brand\" href=\"/\" aria-label=\"O’Saveurs d’Afrique, accueil\"><img src=\"/assets/logo.webp\" alt=\"\" width=\"40\" height=\"40\"><span>O’Saveurs <em>d’Afrique</em></span></a><address>Galerie Pasteur<br>14 B rue du Commerce<br>74100 Annemasse</address><a href=\"tel:+33450807813\">04 50 80 78 13</a></div>\n<nav aria-label=\"Préparer sa visite\"><h2>Votre visite</h2><ul><li><a href=\"/carte/\">La carte</a></li><li><a href=\"/reserver/\">Réserver une table</a></li><li><a href=\"/contact/\">Accès et horaires</a></li><li><a href=\"/#avis\">Avis Google</a></li></ul></nav>\n<nav aria-label=\"Informations légales\"><h2>Informations</h2><ul><li><a href=\"/informations/#mentions-legales\">Mentions légales</a></li><li><a href=\"/informations/#confidentialite\">Confidentialité</a></li><li><a href=\"/informations/#cookies\">Cookies</a></li></ul></nav>\n<nav aria-label=\"Réseaux sociaux du restaurant\"><h2>Suivez-nous</h2><ul><li><a href=\"https://www.instagram.com/osaveurdafrique74/\">Instagram</a></li><li><a href=\"https://www.facebook.com/people/Osaveurs-dAfrique-annemasse/100041947853911/\">Facebook</a></li><li><a href=\"https://www.tiktok.com/@touremasso.reine\">TikTok</a></li></ul></nav></div>\n<div class=\"wrap footer-bottom\"><p><a href=\"/admin/\">Espace équipe</a></p><p>Propulsé par <a href=\"https://www.bk-entreprise.com/\">BK ENTREPRISE</a></p></div></footer>";
 html=html.replace(/href="((?:\.\.\/)?style\.css)(?:\?v=[^"]*)?"/,(_,path)=>'href="'+path+'?v='+(p==='/'?'bandeau-continu':p==='/carte/'?'assiettes-en-mouvement':'studio-carte-interactive-2026')+'"');
 html=html.replace(/<footer class="footer">[\s\S]*?<\/footer>/,()=>p==='/'?footer.replace('</footer>','<details class="wrap footer-motion"><summary>Préférences d’affichage</summary><button type="button" data-film-control hidden>Mettre la vidéo en pause</button></details></footer>'):footer);
 const availability=Boolean(env.DB)&&env.PUBLIC_AVAILABILITY==='enabled'&&Boolean(origin);
 html=html.replace('<!--AVAILABILITY_LINK-->',availability?'<section class="wrap sub-section condensed"><h2>Consulter les disponibilités</h2><p>Choisissez la date et le nombre de personnes pour consulter les créneaux. Appelez ensuite le restaurant pour confirmer votre table.</p><a class="button clay" href="/disponibilites/">Voir les disponibilités</a></section>':'');
 const headers={...H,'content-type':'text/html; charset=utf-8'};
 if(origin){
  delete headers['x-robots-tag'];
  html=html.replace('<meta name="robots" content="noindex, nofollow">','<link rel="canonical" href="'+origin+p+'">');
 }else{
  html=html.replace('<body>','<body><div class="proposal"><span>Aperçu privé de la refonte</span><span>Site officiel inchangé</span></div>');
 }
 return new Response(req.method==='HEAD'?null:html,{headers});
}
export default {async fetch(req,env){
 const url=new URL(req.url), p=url.pathname;
 try {
  if(!env.ASSETS)return json({error:'Service non configuré.'},503);
  const publicSite=publicOrigin(env,url.origin);
  const publicAvailability=Boolean(env.DB)&&Boolean(publicSite)&&env.PUBLIC_AVAILABILITY==='enabled';
  if(!env.DB&&(p.startsWith('/auth/')||p.startsWith('/api/reservations/')||p==='/admin/'||p==='/admin/connexion/'||p==='/disponibilites/'))return json({error:'Planning indisponible. Réservez par téléphone.'},503);
  if(p.startsWith('/auth/'))return await auth(req,env,url);
  if(p==='/api/carte/'||p==='/admin/carte/'||p==='/admin-carte.js'){
   if(!env.DB)return json({error:'Gestion de la carte indisponible.'},503);
   const actor=await session(req,env);
   if(!actor)return p==='/admin/carte/'?redirect('/admin/connexion/'):json({error:'Connexion requise.'},401);
   if(actor.role!=='dg')return json({error:'Utilisez le mot de passe commun du restaurant.'},403);
   if(p==='/api/carte/')return await menuApi(req,env,json);
   if(req.method!=='GET'&&req.method!=='HEAD')return json({error:'Méthode non autorisée.'},405);
   return await asset(req,env,p==='/admin/carte/'?'/admin-carte.html':'/admin-carte.js');
  }
  if(p.startsWith('/api/reservations/')){
   const actor=await session(req,env);
   if(!actor&&!(p==='/api/reservations/disponibilites'&&publicAvailability))return json({error:'Connexion requise.'},401);
   return await booking.fetch(req,{DB:env.DB,BOOKING_ROLE:actor?.role});
  }
  if(req.method!=='GET'&&req.method!=='HEAD')return json({error:'Méthode non autorisée.'},405);
  if(p==='/robots.txt')return new Response(publicSite?'User-agent: *\nDisallow: /admin/\nDisallow: /auth/\nDisallow: /api/\nSitemap: '+publicSite+'/sitemap.xml\n':'User-agent: *\nDisallow: /\n',{headers:{'content-type':'text/plain; charset=utf-8','cache-control':'no-store'}});
  if(p==='/sitemap.xml'){
   if(!publicSite)return json({error:'Site non publié.'},404);
   const sitemap='<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'+[...routes].map(r=>'<url><loc>'+publicSite+r+'</loc></url>').join('')+'</urlset>';
   return new Response(req.method==='HEAD'?null:sitemap,{headers:{'content-type':'application/xml; charset=utf-8','cache-control':'no-store'}});
  }
  if(safeAssets.has(p))return await asset(req,env,p);
  if(p==='/admin'||p==='/equipe/tables/')return redirect('/admin/');
  if(p==='/connexion/'||p==='/admin/connexion')return redirect('/admin/connexion/');
  if(p==='/admin/connexion/')return await session(req,env)?redirect('/admin/'):await asset(req,env,'/connexion.html');
  if(p==='/admin/')return await session(req,env)?await asset(req,env,'/tables.html'):redirect('/admin/connexion/');
  if(p==='/disponibilites/'){
   if(!await session(req,env)&&!publicAvailability)return redirect('/admin/connexion/');
   const page=await asset(req,env,'/disponibilites.html');
   if(!publicAvailability||req.method==='HEAD')return page;
   let html=await page.text();
   html=html.replace('APERÇU PRIVÉ · PLANNING PILOTE','DISPONIBILITÉS INDICATIVES').replace('Cette vue reflète le planning pilote partagé.','Ces créneaux sont calculés d’après le planning renseigné par le restaurant et peuvent évoluer.');
   return new Response(html,{status:page.status,headers:page.headers});
  }
  if(!p.endsWith('/')&&routes.has(p+'/'))return redirect(p+'/');
  if(routes.has(p))return publicSite||(env.DB&&await session(req,env))?await vitrine(req,env,p,publicSite):redirect('/admin/connexion/');
  if((p==='/assets/fb-assiettes-en-video.mp4'||p==='/assets/film-accueil.mp4')){
   if(!publicSite&&!(env.DB&&await session(req,env)))return json({error:'Connexion requise.'},401);
   const file=await asset(req,env,p,false);
   const range=req.headers.get('range');
   if(req.method!=='GET'||!file.ok||!range)return file;
   const bytes=await file.arrayBuffer(), size=bytes.byteLength;
   const headers=new Headers(file.headers);
   headers.set('accept-ranges','bytes');
   const m=/^bytes=(\d+)-(\d*)$/.exec(range);
   const start=m?Number(m[1]):NaN;
   const end=m&&m[2]?Math.min(size-1,Number(m[2])):size-1;
   if(!Number.isSafeInteger(start)||start<0||start>end||start>=size){
    headers.set('content-range','bytes */'+size);headers.set('content-length','0');
    return new Response(null,{status:416,headers});
   }
   headers.set('content-range','bytes '+start+'-'+end+'/'+size);
   headers.set('content-length',String(end-start+1));
   return new Response(bytes.slice(start,end+1),{status:206,headers});
  }
  if(p==='/menu.js'||p==='/traiteur.js'||p==='/access-map.js'||p==='/assets/portrait-massogbe-toure.jpeg'||(/^\/assets\/(?:carte\/)?[a-z0-9-]+\.webp$/.test(p))){
   if(!publicSite&&!(env.DB&&await session(req,env)))return json({error:'Connexion requise.'},401);
   return await asset(req,env,p.startsWith('/assets/')?p:'/vitrine'+p, false);
  }
  return json({error:'Page introuvable.'},404);
 }catch(e){console.error('Planning autonome indisponible',e?.name);return json({error:'Service indisponible. Aucune réservation n’est confirmée.'},503);}
}};
