'use strict';
(()=>{
 const entry=document.getElementById('bossWeekAdminEntry');
 const link=document.getElementById('bwDiscordEventsLink');
 const status=document.getElementById('bwAdminStatus');
 if(!entry||!link)return;
 function sync(authenticated){
   const allowed=authenticated===true;
   entry.hidden=!allowed;
   link.hidden=!allowed;
   if(status)status.textContent=allowed?'Panel admina Bossa tygodnia jest dostępny.':'';
 }
 window.addEventListener('osrs-admin-auth-change',event=>{
   sync(event.detail?.authenticated===true);
 });
 sync(window.OSRS_AUTH_CHAT?.isAdminUnlocked?.()===true);
})();