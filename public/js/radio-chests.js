/* Chest panel controls and balance rules. DOM access is supplied by the radio coordinator. */
const OSRS_RADIO_CHESTS = Object.freeze({
 normalizeBalance(value,hardValue){const standard=Math.max(0,Math.min(3,Number(value)||0)),hard=Math.max(0,Math.min(1,Number(hardValue)||0));return {standard,hard,total:standard+hard};},
 bindPanels($){
 function bindChestPanel(toggleId,panelId){
  const button=$(toggleId),panel=$(panelId);if(!button||!panel)return;
  button.addEventListener('click',()=>{
   const open=!panel.classList.contains('is-open');
   panel.classList.toggle('is-open',open);panel.setAttribute('aria-hidden',String(!open));
   button.setAttribute('aria-expanded',String(open));button.setAttribute('aria-label',open?'Zamknij skrzynię':'Otwórz skrzynię');button.textContent=open?'−':'+';
   if(toggleId==='radioChestToggle')$('radioChestHardAnchor')?.classList.toggle('is-available',open);
   if(toggleId==='radioChestToggle'&&!open){
    const hardPanel=$('radioChestHardPanel'),hardButton=$('radioChestHardToggle');
    hardPanel?.classList.remove('is-open');hardPanel?.setAttribute('aria-hidden','true');
    $('radioChestHardAnchor')?.classList.remove('is-available');
    if(hardButton){hardButton.setAttribute('aria-expanded','false');hardButton.setAttribute('aria-label','Otwórz skrzynię hard clue');hardButton.textContent='+';}
   }
  });
 }
 bindChestPanel('radioChestToggle','radioChestPanel');
 bindChestPanel('radioChestHardToggle','radioChestHardPanel');

 }
});
