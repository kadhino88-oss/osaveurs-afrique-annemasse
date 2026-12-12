import {createServer} from 'node:http';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,existsSync,readdirSync,mkdirSync} from 'node:fs';
import {dirname,resolve,sep,extname} from 'node:path';
import {fileURLToPath} from 'node:url';
import worker from '../src/index.mjs';
const dir=fileURLToPath(new URL('../',import.meta.url));
const dbFile=resolve(process.env.OSAVEURS_DB_PATH||dir+'data/planning.sqlite');
if(!/^[a-zA-Z0-9_-]{32,96}$/.test(process.env.DG_SETUP_CODE||'')){
 console.error('Définissez DG_SETUP_CODE : code privé aléatoire de 32 caractères minimum.');process.exit(1);
}
if(!existsSync(dirname(dbFile)))mkdirSync(dirname(dbFile),{recursive:true,mode:0o700});
process.umask(0o077);
const sqlite=new DatabaseSync(dbFile);
sqlite.exec('PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; CREATE TABLE IF NOT EXISTS local_migrations (name TEXT PRIMARY KEY)');
for(const file of readdirSync(dir+'migrations').filter(x=>/^\d+_.*\.sql$/.test(x)).sort()){
 if(sqlite.prepare('SELECT name FROM local_migrations WHERE name=?').get(file))continue;
 sqlite.exec('BEGIN');
 try{sqlite.exec(readFileSync(dir+'migrations/'+file,'utf8'));sqlite.prepare('INSERT INTO local_migrations(name) VALUES(?)').run(file);sqlite.exec('COMMIT');}
 catch(e){sqlite.exec('ROLLBACK');throw e;}
}
const DB={prepare(sql){
 const stmt=sqlite.prepare(sql);
 return {bind(...args){
  const keys=[...new Set([...sql.matchAll(/\?(\d+)/g)].map(x=>x[1]))];
  const params=keys.length?[Object.fromEntries(keys.map(k=>[k,args[Number(k)-1]]))]:args;
  return {all:()=>({results:stmt.all(...params)}),run:()=>stmt.run(...params)};
 }};
},batch(stmts){sqlite.exec('BEGIN');try{const v=stmts.map(s=>s.all());sqlite.exec('COMMIT');return v;}catch(e){sqlite.exec('ROLLBACK');throw e;}}};
const types={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.png':'image/png','.ttf':'font/ttf','.webmanifest':'application/manifest+json; charset=utf-8'};
const publicDir=resolve(dir,'web');
const ASSETS={async fetch(req){
 const name=new URL(req.url).pathname;
 const local=resolve(publicDir,'.'+name);
 if(!local.startsWith(publicDir+sep)||!types[extname(local)])return new Response('Introuvable',{status:404});
 try{const bytes=readFileSync(local);return new Response(req.method==='HEAD'?null:bytes,{headers:{'content-type':types[extname(local)]}});}
 catch{return new Response('Introuvable',{status:404});}
}};
const env={DB,ASSETS,DG_SETUP_CODE:process.env.DG_SETUP_CODE};
const port=Number(process.env.PORT||8787);
if(!Number.isInteger(port)||port<1024||port>65535)throw Error('PORT invalide');
const origin='http://127.0.0.1:'+port;
const server=createServer(async(req,res)=>{
 try{
  if(req.headers.host!=='127.0.0.1:'+port){res.writeHead(403);res.end();return;}
  const chunks=[];let size=0;
  for await(const chunk of req){size+=chunk.byteLength;if(size>4096){res.writeHead(413);res.end();return;}chunks.push(chunk);}
  const u=new URL(req.url,origin);
  if(u.origin!==origin){res.writeHead(403);res.end();return;}
  const init={method:req.method,headers:req.headers};
  if(chunks.length)init.body=Buffer.concat(chunks);
  const result=await worker.fetch(new Request(u,init),env);
  res.writeHead(result.status,Object.fromEntries(result.headers));res.end(Buffer.from(await result.arrayBuffer()));
 }catch(e){console.error('Erreur locale',e?.name);res.writeHead(500);res.end('Planning indisponible.');}
});
server.listen(port,'127.0.0.1',()=>console.log('Essai local : '+origin+'/connexion/'));
