import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {createClient} from '@libsql/client/web';
import {adaptLibsql} from '../src/libsql-d1.mjs';
import app from '../src/index.mjs';

const e=process.env;
if(e.VERCEL_ENV==='preview'&&e.VERCEL_GIT_COMMIT_REF==='recette/turso-planning'){
 const url=e.TURSO_DATABASE_URL, authToken=e.TURSO_AUTH_TOKEN;
 assert.ok(url&&authToken,'Connexion Turso manquante sur cet aperçu');
 assert.match(new URL(url).hostname,/^osaveurs-annemasse-test(?:-|\.)/,'La base doit être celle de recette');
 execFileSync(process.execPath,['tools/migrate-libsql.mjs'],{stdio:'inherit',env:{...e,OSAVEURS_DATABASE_URL:url,OSAVEURS_DATABASE_TOKEN:authToken}});
 const client=createClient({url,authToken});
 const code=randomBytes(32).toString('base64url');
 const root=new URL('../web/',import.meta.url);
 const ASSETS={async fetch(req){
  const target=new URL('.'+new URL(req.url).pathname,root);
  if(!target.href.startsWith(root.href))return new Response(null,{status:404});
  try{return new Response(await readFile(target),{headers:{'content-type':'text/html; charset=utf-8'}});}
  catch{return new Response(null,{status:404});}
 }};
 const env={DB:adaptLibsql(client),ASSETS,DG_SETUP_CODE:code};
 const day=new Date(Date.now()+7*86400000).toISOString().slice(0,10);
 const staff='/api/reservations/equipe';
 const origin='https://recette.local';
 const ids=[];
 let tablet=null,dg=null,createdTablet=false;
 async function call(path,data,session){
  const headers=data?{'content-type':'application/json',origin}:{};
  if(session)headers.cookie=session;
  return app.fetch(new Request(origin+path,{method:data?'POST':'GET',headers,body:data?JSON.stringify(data):undefined}),env);
 }
 async function login(role,key){
  const r=await call('/auth/connexion',{role,code:key});
  assert.equal(r.status,200);
  return r.headers.get('set-cookie').split(';')[0];
 }
 try{
  assert.equal(Number((await client.execute('SELECT COUNT(*) AS n FROM tablet_access')).rows[0].n),0,'La recette ne doit pas remplacer le code existant');
  assert.equal((await call(staff+'/planning?jour='+day)).status,401);
  dg=await login('dg',code);
  assert.equal((await call('/admin/',null,dg)).status,200);
  const conf=await call(staff+'/configuration-restaurant',{confirm:true},dg);
  assert.deepEqual(await conf.json(),{tables:21,seats:102,opens:660,closes:1500,duration:90});
  const ticket=await call('/auth/tablette-code',{},dg);
  assert.equal(ticket.status,200); createdTablet=true;
  tablet=await login('tablette',(await ticket.json()).code);
  assert.equal((await call(staff+'/duree-standard',{duration:60},tablet)).status,403);
  const availability=async()=>((await (await call('/api/reservations/disponibilites?jour='+day+'&personnes=8',null,dg)).json()).slots).find(s=>s.start===1170).available;
  assert.equal(await availability(),true);
  for(let i=0;i<4;i++){
   const id=randomUUID(); ids.push(id);
   assert.equal((await call(staff+'/inscrire',{day,start:1170,guests:8,id},tablet)).status,201);
  }
  assert.equal(await availability(),false);
  assert.equal((await call(staff+'/inscrire',{day,start:1170,guests:8,id:randomUUID()},tablet)).status,409);
  assert.equal((await call(staff+'/annuler',{id:ids[0]},tablet)).status,200);
  assert.equal(await availability(),true);
  assert.equal((await call('/api/reservations/disponibilites?jour='+day+'&personnes=8')).status,401);
 } finally {
  for(const id of ids)await client.execute({sql:'DELETE FROM bookings WHERE id=?',args:[id]});
  if(tablet)await call('/auth/deconnexion',{},tablet);
  if(dg)await call('/auth/deconnexion',{},dg);
  if(createdTablet)await client.execute('DELETE FROM tablet_access WHERE id=1');
  client.close();
 }
 console.log('Recette Turso validée : 21 tables, 102 places, rôles DG/tablette, disponibilité mise à jour, doublon refusé, réservations fictives nettoyées.');
}
