(() => {
 const g=id=>document.getElementById(id), form=g('edition'), list=g('liste'), result=g('resultat'), fields=form.elements, image=g('apercu');
 let data, selected=null;
 const option=(v,t)=>new Option(t,v);
 const tell=s=>{result.textContent=s;};
 async function call(body){
  const r=await fetch('/api/carte/',body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{});
  if(r.status===401){location.assign('/admin/connexion/');throw Error('Session terminée.');}
  const d=await r.json();
  if(!r.ok)throw Error(d.error||'Impossible de charger la carte.');
  return d;
 }
 function photo(){const p=fields.photo.value;image.hidden=!p;if(p)image.src=p;else image.removeAttribute('src');}
 function show(item){
  selected=item||null;g('edition-titre').textContent=item?'Modifier l’article':'Ajouter un article';
  for(const key of ['name','price','description','photo'])fields[key].value=item?.[key]||'';
  fields.category.value=item?.category||data.categories[0].id;
  fields.shown.checked=item?.shown??true;
  list.value=item?.id??'';photo();form.hidden=false;
 }
 async function load(id){
  data=await call();list.replaceChildren(option('','Sélectionner un article…'));
  for(const c of data.categories){
   const group=document.createElement('optgroup');group.label=c.label;
   for(const x of data.items.filter(x=>x.category===c.id))group.append(option(x.id,x.name+' · '+x.price+' €'+(x.shown?'':' (masqué)')));
   list.append(group);
  }
  fields.category.replaceChildren(...data.categories.map(x=>option(x.id,x.label)));
  fields.photo.replaceChildren(option('','Sans photo'),...data.photos.map(x=>option(x.path,x.label)));
  if(id)show(data.items.find(x=>x.id===id));
  list.disabled=false;g('nouveau').disabled=false;
 }
 list.addEventListener('change',()=>{const item=data.items.find(x=>x.id===list.value);if(item)show(item);else form.hidden=true;});
 g('nouveau').addEventListener('click',()=>{show(null);fields.name.focus();});
 fields.photo.addEventListener('change',photo);
 form.addEventListener('submit',async e=>{
  e.preventDefault();g('enregistrer').disabled=true;tell('Enregistrement…');
  try{
   const d=await call({id:selected?.id??null,version:selected?.version??0,name:fields.name.value,price:fields.price.value,description:fields.description.value,category:fields.category.value,photo:fields.photo.value,shown:fields.shown.checked});
   await load(d.id);tell('Carte mise à jour.');
  }catch(e){tell(e.message);}finally{g('enregistrer').disabled=false;}
 });
 load().then(()=>tell('Choisissez un article ou ajoutez-en un.')).catch(e=>tell(e.message));
})();