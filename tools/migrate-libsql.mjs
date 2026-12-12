import {readFileSync,readdirSync} from 'node:fs';
import {createClient} from '@libsql/client/web';
const {OSAVEURS_DATABASE_URL:url,OSAVEURS_DATABASE_TOKEN:authToken}=process.env;
if(!url||!authToken)throw Error('Renseigner les variables de la base dédiée.');
const u=new URL(url);if(!['libsql:','https:'].includes(u.protocol))throw Error('Utiliser la base distante dédiée.');
const client=createClient({url,authToken});
await client.execute('CREATE TABLE IF NOT EXISTS osaveurs_schema_versions (name TEXT PRIMARY KEY)');
const dir=new URL('../migrations/',import.meta.url);
for(const f of readdirSync(dir).filter(p=>/^\d+_.*\.sql$/.test(p)).sort()){
 const check=await client.execute({sql:'SELECT name FROM osaveurs_schema_versions WHERE name=?',args:[f]});
 if(check.rows.length)continue;
 const steps=readFileSync(new URL(f,dir),'utf8').replaceAll('--> statement-breakpoint','').split(';').map(x=>x.trim()).filter(Boolean);
 await client.batch([...steps,{sql:'INSERT INTO osaveurs_schema_versions(name) VALUES(?)',args:[f]}],'write');
 console.log(f+' appliqué.');
}
client.close();
