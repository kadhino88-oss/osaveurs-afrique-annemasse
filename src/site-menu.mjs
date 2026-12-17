const definition='CREATE TABLE IF NOT EXISTS site_menu_edits (id TEXT PRIMARY KEY, data TEXT NOT NULL, version INTEGER NOT NULL)';
const path='/vitrine/carte/index.html';
const group=/<section id="([a-z-]+)" class="menu-category" data-category>([\s\S]*?)<\/section>/g;
const row=/<div class="dish menu-entry"([^>]*)>([\s\S]*?)<\/div>/g;
const decode=s=>s.replace(/&(amp|quot|apos|lt|gt|nbsp|#39|#160);/g,(_,x)=>({amp:'&',quot:'"',apos:"'",lt:'<',gt:'>',nbsp:' ','#39':"'",'#160':' '})[x]);
const plain=s=>decode(s.replace(/<[^>]*>/g,'').trim());
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const photoRe=/^\/assets\/carte\/[a-z0-9-]+\.webp$/;
const accompagnementIllustrations=new Set(['attieke','chikwangue','foutou','igname','oignon-piment','riz-blanc','riz-de-tchepe'].map(x=>'/assets/carte/illustration-'+x+'.webp'));
const retiredPhoto=(photo,category)=>typeof photo==='string'&&photo.startsWith('/assets/carte/illustration-')&&!(category==='accompagnements'&&accompagnementIllustrations.has(photo))&&!['/assets/carte/illustration-degue.webp','/assets/carte/illustration-tarte-citron.webp'].includes(photo);
const safeText=(v,max)=>typeof v==='string'&&v.trim().length<=max&&!/[\p{Cc}\p{Cf}\p{Cs}]/u.test(v)?v.trim():null;
export function parseMenu(html){
 const categories=[],items=[],photos=new Map();
 for(const [,category,g] of html.matchAll(group)){
  const label=plain(g.match(/<h2>(.*?)<\/h2>/s)?.[1]||category);categories.push({id:category,label});
  let n=0;
  for(const [original,attrs,body] of g.matchAll(row)){
   const id=attrs.match(/\bid="([^"]+)"/)?.[1]||category+'-'+(++n);
   const name=plain(body.match(/(?:<\/span>|<span class="dish-copy">)<span>(.*?)(?:<small\b|<\/span>)/s)?.[1]||'');
   const price=plain(body.match(/<strong>(.*?)<\/strong>/s)?.[1]||'').replace(/\s*€$/,'');
   const photo=body.match(/<img\s[^>]*src="\.\.([^"]+)"/)?.[1]||'';
   const description=plain(Array.from(body.matchAll(/<small[^>]*>([\s\S]*?)<\/small>/g),m=>plain(m[1])).join(' · '));
   if(!name||!price)throw Error('Entrée illisible dans la carte.');
   if(photoRe.test(photo)&&!photos.has(photo))photos.set(photo,name);
   items.push({id,category,name,price,photo,description,shown:true,version:0,original});
  }
 }
 if(!items.length||new Set(items.map(x=>x.id)).size!==items.length)throw Error('Carte de référence indisponible.');
 return {categories,items,photos};
}
const output=x=>'<div class="dish menu-entry" id="'+esc(x.id)+'" data-name="'+esc(x.name+' '+x.description)+'"><span class="dish-copy">'+
 (x.photo?'<span class="catalogue-photo"><img src="'+esc(x.photo)+'" alt="" loading="lazy" decoding="async"></span>':'')+
 '<span>'+esc(x.name)+(x.description?'<small>'+esc(x.description)+'</small>':'')+'</span></span><strong>'+esc(x.price)+' €</strong></div>';
function blend(menu,changes){
 const byId=new Map(menu.items.map(x=>[x.id,x]));
 for(const x of changes)byId.set(x.id,{...byId.get(x.id),...x});
 return [...byId.values()];
}
async function read(DB){
 const r=await DB.prepare('SELECT id,data,version FROM site_menu_edits ORDER BY id').bind().all();
 return r.results.map(({id,data,version})=>{
  const entry=JSON.parse(data);
  if(retiredPhoto(entry.photo,entry.category))entry.photo='';
  return {...entry,id,version};
 });
}
export async function renderMenu(html,DB,referenceHtml=null){
 if(!DB)return html;
 let changes;
 try{changes=await read(DB);}catch(e){if(!String(e.message).includes('no such table'))console.warn('Carte publiée de secours',e?.name);return html;}
 if(!changes.length)return html;
 const menu=parseMenu(referenceHtml||html), merged=blend(menu,changes);
 const changed=new Map(changes.map(x=>[x.id,x]));
 html=html.replace(/<a class="plate-card(?: dish-carousel-card)?" href="(?:carte\/)?#(plat-[a-z0-9-]+)"[^>]*>[\s\S]*?<\/a>/g,(card,id)=>{
  const x=changed.get(id);if(!x)return card;
  if(!x.shown||!x.photo)return '';
  if(card.includes(' data-dish-card>')){
   return card.replace(/(<img\s[^>]*\bsrc=")[^"]+/,(_,prefix)=>prefix+esc(x.photo))
    .replace(/<strong>[\s\S]*?<\/strong><small>[\s\S]*?<\/small><\/span><b>[\s\S]*?<\/b>/,()=>'<strong>'+esc(x.name)+'</strong>'+(x.description?'<small>'+esc(x.description)+'</small>':'')+'</span><b>'+esc(x.price)+' €</b>');
  }
  return card.replace(/(<img\s[^>]*\bsrc=")[^"]+/,(_,prefix)=>prefix+esc(x.photo))
   .replace(/(<img\s[^>]*\balt=")[^"]*/,(_,prefix)=>prefix+esc(x.name))
   .replace(/<strong>[\s\S]*?<\/strong><b>[\s\S]*?<\/b>/,()=>'<strong>'+esc(x.name)+'</strong><b>'+esc(x.price)+' €</b>');
 });
 if(referenceHtml){
  const oldByName=new Map(menu.items.map(x=>[x.name,x.id]));
  return html.replace(/<div class="dish"><span>([^<]+)(?:<small>[\s\S]*?<\/small>)?<\/span><strong>[^<]+<\/strong><\/div>/g,(row,name)=>{
   const x=changed.get(oldByName.get(decode(name)));return !x?row:!x.shown?'':'<div class="dish"><span>'+esc(x.name)+(x.description?'<small>'+esc(x.description)+'</small>':'')+'</span><strong>'+esc(x.price)+' €</strong></div>';
  });
 }
 html=html.replace(/Tarifs de la carte en ligne relevés le 12 décembre 2026\./,'Tarifs affichés par le restaurant.');
 const updated=new Map(merged.filter(x=>x.version).map(x=>[x.id,x]));
 return html.replace(group,(block,category)=>{
  let n=0;
  const out=block.replace(row,(orig,attrs)=>{
   const id=attrs.match(/\bid="([^"]+)"/)?.[1]||category+'-'+(++n);
   const item=updated.get(id);
   return !item?orig:item.category===category&&item.shown?output(item):'';
  });
  const base=new Map(menu.items.map(x=>[x.id,x]));
  const additions=merged.filter(x=>x.shown&&x.category===category&&(!base.has(x.id)||base.get(x.id).category!==category));
  return out.replace(/<p class="drinks-health"|<\/section>/,marker=>additions.map(output).join('')+marker);
 });
}
export async function menuApi(req,env,json){
 const url=new URL(req.url);
 if(req.method!=='GET'&&req.method!=='POST')return json({error:'Méthode non autorisée.'},405);
 if(req.method==='POST'&&(req.headers.get('origin')!==url.origin||!/^application\/json(?:;|$)/i.test(req.headers.get('content-type')||'')))return json({error:'Requête non autorisée.'},403);
 const reference=await env.ASSETS.fetch(new Request(new URL(path,req.url)));
 if(!reference.ok)return json({error:'Carte de référence indisponible.'},503);
 const menu=parseMenu(await reference.text());
 await env.DB.prepare(definition).bind().run();
 const changes=await read(env.DB);
 if(req.method==='GET')return json({categories:menu.categories,photos:[...menu.photos].map(([path,label])=>({path,label})),items:blend(menu,changes).map(({original,...x})=>x)});
 const raw=await req.text();
 if(raw.length>4096)return json({error:'Modifications trop longues.'},413);
 let d;try{d=JSON.parse(raw);}catch{return json({error:'Données illisibles.'},400);}
 if(!d||typeof d!=='object'||Array.isArray(d))return json({error:'Données illisibles.'},400);
 const supplied=d.id===null||d.id==='';
 const previous=supplied?null:blend(menu,changes).find(x=>x.id===d.id);
 if(!supplied&&!previous)return json({error:'Article introuvable.'},404);
 const version=previous?.version||0;
 if(d.version!==version)return json({error:'La carte a changé. Rechargez avant de modifier cet article.'},409);
 const name=safeText(d.name,92), price=safeText(d.price,10), description=safeText(d.description,240);
 if(!name||!price||!/^\d{1,4}(?:[.,]\d{1,2})?$/.test(price)||!Number(price.replace(',','.'))||description===null||!menu.categories.some(c=>c.id===d.category)||typeof d.shown!=='boolean'||!(d.photo===''||menu.photos.has(d.photo)))return json({error:'Vérifiez le nom, le prix, la catégorie et la photo.'},400);
 if(supplied&&changes.length>=190)return json({error:'La carte a atteint sa limite de modifications.'},409);
 const id=previous?.id||'plat-'+crypto.randomUUID();
 const updated={category:d.category,name,price:price.replace('.',','),description,photo:d.photo,shown:d.shown};
 const result=await env.DB.prepare('INSERT INTO site_menu_edits(id,data,version) VALUES(?,?,1) ON CONFLICT(id) DO UPDATE SET data=excluded.data,version=site_menu_edits.version+1 WHERE site_menu_edits.version=?').bind(id,JSON.stringify(updated),version).run();
 if(result.meta?.changes!==1)return json({error:'Une autre modification vient d’être enregistrée. Rechargez la carte.'},409);
 return json({ok:true,id,version:version+1});
}
