import test from 'node:test';
import assert from 'node:assert/strict';
import {GET,HEAD,POST} from '../api/dispatch.mjs';

const origin='https://restaurant.example';
for (const k of ['TURSO_DATABASE_URL','TURSO_AUTH_TOKEN','OSAVEURS_DATABASE_URL','OSAVEURS_DATABASE_TOKEN','SITE_ORIGIN','VITRINE_PUBLIC','PUBLIC_AVAILABILITY']) delete process.env[k];
const request=(path, base=origin, method='GET')=>new Request(base+path,{method});

test('Sans base, la vitrine reste privée si la publication est désactivée', async()=>{
 const r=await GET(request('/?__target=/'));
 assert.equal(r.status,303);
 assert.match(r.headers.get('x-robots-tag'),/noindex/);
 assert.equal((await GET(request('/sitemap.xml'))).status,404);
 assert.equal((await GET(request('/menu.js'))).status,401);
});
test('La vitrine explicitement publiée reste lisible sans base, pas le planning', async()=>{
 process.env.SITE_ORIGIN=origin;
 process.env.VITRINE_PUBLIC='enabled';
 process.env.PUBLIC_AVAILABILITY='enabled';
 for (const p of ['/','/restaurant','/carte','/reserver','/traiteur','/contact','/informations']){
  const r=await GET(request('/api/dispatch?__target='+p));
  assert.equal(r.status,200,p);
  assert.equal(r.headers.has('x-robots-tag'),false,p);
  const html=await r.text();
  assert.match(html,/rel="canonical"/);
  if(['/','/reserver','/contact'].includes(p))assert.match(html,/11 h à 1 h/);
  assert.doesNotMatch(html,/Voir les disponibilités/);
 }
 assert.equal((await GET(request('/menu.js'))).status,200);
 assert.equal((await GET(request('/style.css'))).status,200);
 assert.equal((await HEAD(request('/',origin,'HEAD'))).body,null);
 assert.equal((await GET(request('/sitemap.xml'))).status,200);
 assert.equal((await GET(request('/healthz'))).status,503);
 for(const p of ['/admin','/admin/connexion','/disponibilites','/api/reservations/disponibilites']){
  assert.equal((await GET(request(p))).status,503,p);
 }
 assert.equal((await POST(request('/auth/connexion',origin,'POST'))).status,503);
 assert.equal((await GET(request('/','https://alias.example'))).status,303);
});
