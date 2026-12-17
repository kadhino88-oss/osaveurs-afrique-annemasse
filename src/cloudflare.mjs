import worker from './index.mjs';

export default {
 async fetch(request,env){
  const url=new URL(request.url);
  if ((request.method==='GET'||request.method==='HEAD') && url.origin==='https://osaveurs-afrique-annemasse.kadhino88.workers.dev' && env.VITRINE_PUBLIC==='enabled' && env.SITE_ORIGIN==='https://osaveursdafrique.com') {
   const target=new URL(env.SITE_ORIGIN);
   target.pathname=url.pathname;
   target.search=url.search;
   return Response.redirect(target.href,308);
  }
  if(url.pathname!=='/healthz')return worker.fetch(request,env);
  const headers={'cache-control':'no-store','x-robots-tag':'noindex'};
  try{
   if(!env.DB)throw Error('D1 non configurée');
   await env.DB.prepare('SELECT 1 FROM regular_services LIMIT 1').all();
   return Response.json({database:'prête'},{headers});
  }catch{
   return Response.json({database:'indisponible'},{status:503,headers});
  }
 }
};
