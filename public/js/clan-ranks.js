/* SHARED CLAN RANKS — one roster request per page, current roster as the source
 * of truth for every explicitly marked player label. No DOM-wide text scanning
 * or per-nickname fetches; async hydration touches only our own label spans.
 * Styles: clan-ranks.css. Ticker owns its separate measured/composited layout.
 */
window.OSRS_CLAN_RANKS = window.OSRS_CLAN_RANKS || (() => {
 'use strict';
 const icons = Object.freeze({
  owner:3063,"deputy owner":3064,administrator:3065,kitten:3067,imp:3077,
  lieutenant:3100,proselyte:3101,captain:3102,major:3103,general:3104,master:3105,defiler:3287
 });
 const normalize = value => String(value ?? "").replace(/[_\u00a0]/g," ").trim().replace(/\s+/g," ").toLowerCase();
 // SVG for all player labels. Only the scrolling roster requests original WebP.
 const iconUrl = (rank, style) => {
  const id = icons[normalize(rank)];
  return typeof id === "number" ? "/images/clan-ranks/"+(style === "ticker" ? id+".webp" : "mennica/"+id+".svg") : "";
 };
 let byName = new Map();
 const escape = value => String(value ?? "").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
 function icon(name){
  const rank = byName.get(normalize(name))?.rank;
  const src = iconUrl(rank);
  if (!src) return null;
  const image = document.createElement("img");
  image.className = "mennica-rank-icon";
  image.src = src; image.alt = rank; image.title = rank;
  image.decoding = "async"; image.draggable = false;
  return image;
 }
 function hydrate(span){
  // Remove only the previous rank icon; preserve the name and owner markup.
  span.querySelector(".mennica-rank-icon")?.remove();
  const image = icon(span.dataset.clanName);
  if (image) span.prepend(image);
 }
 function create(name, display = name){
  const span = document.createElement("span");
  span.className = "mennica-ranked-name";
  span.dataset.clanName = String(name ?? "");
  span.textContent = String(display ?? "");
  hydrate(span);
  return span;
 }
 function set(element,name,display=name){
  element.replaceChildren(create(name,display));
 }
 // For existing HTML-string renderers only. Escape name, rank and label.
 function html(name, display=name){
  const rank = byName.get(normalize(name))?.rank;
  const src = iconUrl(rank);
  const image = src ? '<img class="mennica-rank-icon" src="'+src+'" alt="'+escape(rank)+'" title="'+escape(rank)+'" decoding="async" draggable="false">' : "";
  return '<span class="mennica-ranked-name" data-clan-name="'+escape(name)+'">'+image+escape(display)+'</span>';
 }
 function validRoster(data){
  return Array.isArray(data) && data.length>0 && data.length<=500 &&
   data.every(row=>row && typeof row.name==="string" && typeof row.rank==="string");
 }
 const ready = (async()=>{
  for (const path of ["/api/clan/roster","/clan-members.json"]){
   try {
    const response = await fetch(path,{cache:"no-cache"});
    if (!response.ok) continue;
    const members = await response.json();
    if (!validRoster(members)) continue;
    byName = new Map(members.map(row=>[normalize(row.name),row]));
    // Single hydration pass for labels rendered before the network response.
    document.querySelectorAll(".mennica-ranked-name").forEach(hydrate);
    return members;
   } catch (_) { /* Preserve the rest of the site on API or asset failure. */ }
  }
  return [];
 })();
 return Object.freeze({ready,normalize,iconUrl,create,set,html});
})();
