import worker from './index.mjs';

export default {
 async fetch(request,env){
  if(new URL(request.url).pathname!=='/healthz')return worker.fetch(request,env);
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
