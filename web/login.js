'use strict';
const form=document.querySelector('#login');
const notice=document.querySelector('#status');
form.onsubmit=async e=>{
 e.preventDefault();
 const button=form.querySelector('button'); if(button.disabled)return;
 button.disabled=true;notice.textContent='Connexion…';
 const role=form.elements.role.value,code=form.elements.code.value.trim();
 try{
  const r=await fetch('/auth/connexion',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({role,code})});
  const data=await r.json(); if(!r.ok)throw new Error(data.error);
  form.elements.code.value=''; location.assign('/admin/');
 }catch(e){notice.textContent=e.message||'Connexion indisponible.';}
 finally{button.disabled=false;}
};
if('serviceWorker' in navigator)navigator.serviceWorker.register('/service-worker.js').catch(()=>{});
