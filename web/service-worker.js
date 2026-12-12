const OFFLINE='osaveurs-offline-v1';
self.addEventListener('install',event=>event.waitUntil(caches.open(OFFLINE).then(c=>c.add('/hors-ligne.html'))));
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));
self.addEventListener('fetch',event=>{
 if(event.request.method!=='GET'||event.request.mode!=='navigate')return;
 event.respondWith(fetch(event.request).catch(async()=>await caches.match('/hors-ligne.html')??new Response('Planning hors ligne.',{status:503})));
});
