import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {createClient} from '@libsql/client/web';
import worker from '../src/index.mjs';
import {adaptLibsql} from '../src/libsql-d1.mjs';
const base=new URL('../web/',import.meta.url);
const types={html:'text/html; charset=utf-8',css:'text/css; charset=utf-8',js:'text/javascript; charset=utf-8',png:'image/png',webp:'image/webp',ttf:'font/ttf',webmanifest:'application/manifest+json',txt:'text/plain; charset=utf-8'};
const ASSETS={async fetch(request){
 const p=new URL(request.url).pathname;
 if(!/^\/[a-zA-Z0-9_./-]+$/.test(p)||p.split('/').some(x=>x==='..'||x==='.'))return new Response(null,{status:404});
 const url=new URL('.'+p,base);
 if(!url.href.startsWith(base.href))return new Response(null,{status:404});
 const type=types[p.split('.').at(-1)];
 if(!type)return new Response(null,{status:404});
 try{return new Response(request.method==='HEAD'?null:await readFile(fileURLToPath(url)),{headers:{'content-type':type}});}
 catch{return new Response(null,{status:404});}
}};
// The host rewrite removes trailing slashes; normalize only the app's known page routes.
const htmlPage=/^\/(?:admin(?:\/connexion)?|restaurant|carte|reserver|traiteur|contact|informations|disponibilites|connexion|equipe\/tables)\/?$/;
let db;
function getDb(){
 if(db)return db;
 const e=process.env;
 const preview=e.VERCEL_ENV==='preview'&&e.VERCEL_GIT_COMMIT_REF==='recette/turso-planning';
 const url=preview?e.TURSO_DATABASE_URL:e.OSAVEURS_DATABASE_URL;
 const authToken=preview?e.TURSO_AUTH_TOKEN:e.OSAVEURS_DATABASE_TOKEN;
 if(!url||!authToken)return null;
 db=adaptLibsql(createClient({url,authToken}));return db;
}
function error(status){
 return new Response(status===503?'Le planning n’est pas encore connecté.':'Page introuvable.',{status,headers:{'content-type':'text/plain; charset=utf-8','cache-control':'no-store','x-robots-tag':'noindex, nofollow'}});
}
async function route(request){
 const u=new URL(request.url);const raw=u.searchParams.get('__target');
 if(raw!==null){
  if(!/^[/][a-zA-Z0-9_./-]*$/.test(raw)||raw.startsWith('//')||raw.split('/').some(v=>v==='..'||v==='.'))return error(404);
  u.pathname=raw;u.searchParams.delete('__target');
 }
 if(htmlPage.test(u.pathname)&&!u.pathname.endsWith('/'))u.pathname+='/';
 if(u.pathname.startsWith('/api/dispatch'))return error(404);
 const DB=getDb();
 if(!DB){
  if(u.pathname==='/healthz')return Response.json({database:'non_configuree'},{status:503,headers:{'cache-control':'no-store','x-robots-tag':'noindex'}});
  return error(503);
 }
 if(u.pathname==='/healthz'){
  try{
   await DB.prepare('SELECT 1 FROM regular_services LIMIT 1').bind().all();
   return Response.json({database:'prête'},{headers:{'cache-control':'no-store','x-robots-tag':'noindex'}});
  }catch{return error(503);}
 }
 const result=await worker.fetch(new Request(u,request),{DB,ASSETS,DG_SETUP_CODE:process.env.DG_SETUP_CODE,SITE_ORIGIN:process.env.SITE_ORIGIN,VITRINE_PUBLIC:process.env.VITRINE_PUBLIC,PUBLIC_AVAILABILITY:process.env.PUBLIC_AVAILABILITY});
 const location=result.headers.get('location');
 if(location&&htmlPage.test(location)&&location.endsWith('/')){
  const headers=new Headers(result.headers);headers.set('location',location.slice(0,-1));
  return new Response(result.body,{status:result.status,headers});
 }
 return result;
}
export {route as GET,route as HEAD,route as POST};
