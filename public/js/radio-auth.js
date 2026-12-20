/* DJ password form binding. Authorization remains server-side. */
const OSRS_RADIO_AUTH = Object.freeze({
 bindPasswordForm({$,readApi,feedback,refreshAdmin}){
 $('radioDjSavePasswordBtn')?.addEventListener('click',async()=>{const input=$('radioDjNewPassword'),button=$('radioDjSavePasswordBtn');if(input.value.length<3){feedback('Hasło DJ musi mieć co najmniej 3 znaki.',true);return;}button.disabled=true;try{const r=await fetch('/api/admin/dj-password',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({password:input.value})}),d=await readApi(r);input.value='';feedback('Hasło DJ zapisane. Poprzednie sesje DJ zostały wylogowane.');await refreshAdmin();}catch(err){feedback(err.message,true);}finally{button.disabled=false;}});
 }
});
