(() => {
  const root = document.getElementById("discordCalendar");
  if (!root || root.dataset.initialized) return;
  root.dataset.initialized = "true";
  const zone = "Europe/Warsaw";
  const dayKey = date => new Intl.DateTimeFormat("sv-SE",{timeZone:zone,year:"numeric",month:"2-digit",day:"2-digit"}).format(date);
  const today = dayKey(new Date());
  let [year,month] = today.split("-").map(Number); month--;
  let events = [], loading = false, failed = false, selected = null;
  const shared=window.OSRS_PUBLIC_DISCORD_SHARED_ENABLED===true&&window.OSRS_PUBLIC_DISCORD?window.OSRS_PUBLIC_DISCORD.createReader("calendar"):null;
  let lastSuccessfulAt=null;
  const grid = root.querySelector(".dc-grid"), heading = root.querySelector(".dc-month"), detail = root.querySelector(".dc-detail");
  let hideTimer;
  const topLayer = typeof detail.showPopover === "function";
  if (topLayer) detail.setAttribute("popover", "manual");
  // Anchor to the calendar, not the clipped header; account for page CSS zoom.
  function positionDetail() {
    if (!topLayer || detail.hidden || !detail.matches(":popover-open")) return;
    const anchor = root.getBoundingClientRect();
    const zoom = root.offsetWidth ? anchor.width / root.offsetWidth : 1;
    if (!zoom) return;
    const gap = 6, edge = 8;
    const width = Math.min(anchor.width, window.innerWidth - 2 * edge);
    detail.style.width = width / zoom + "px";
    detail.style.maxHeight = "none";
    detail.style.left = "0px";
    detail.style.top = "0px";
    const origin = detail.getBoundingClientRect();
    const scale = origin.width / (width / zoom) || zoom;
    const below = Math.max(0, window.innerHeight - edge - anchor.bottom - gap);
    const above = Math.max(0, anchor.top - gap - edge);
    const useAbove = origin.height > below && above > below;
    const available = useAbove ? above : below;
    detail.style.maxHeight = Math.max(0, available) / scale + "px";
    const height = detail.getBoundingClientRect().height;
    const left = Math.max(edge, Math.min(anchor.left, window.innerWidth - edge - origin.width));
    const top = useAbove ? Math.max(edge, anchor.top - gap - height) : anchor.bottom + gap;
    detail.style.left = (left - origin.left) / scale + "px";
    detail.style.top = (top - origin.top) / scale + "px";
  }
  window.addEventListener("resize", positionDetail);
  window.addEventListener("scroll", positionDetail, {passive:true,capture:true});
  function cancelHide(){clearTimeout(hideTimer);}
  function hide(){cancelHide();selected=null;if(topLayer && detail.matches(":popover-open"))detail.hidePopover();detail.hidden=true;}
  function scheduleHide(){cancelHide();hideTimer=setTimeout(()=>{if(!detail.matches(":hover") && !detail.contains(document.activeElement))hide();},500);}
  detail.addEventListener("mouseenter",cancelHide);
  detail.addEventListener("mouseleave",scheduleHide);
  detail.addEventListener("focusin",cancelHide);
  detail.addEventListener("focusout",scheduleHide);
  root.addEventListener("keydown",e=>{if(e.key==="Escape")hide();});
  function show(key) {
    cancelHide();
    selected = key;
    detail.replaceChildren();
    for (const e of events.filter(e => dayKey(new Date(e.start)) === key)) {
      const link = document.createElement("a");
      link.href = e.url; link.target = "_blank"; link.rel = "noopener noreferrer"; link.textContent = e.name;
      const item = document.createElement("div");
      item.className = "dc-event-detail";
      item.append(link);
      const addRow = (label, value) => {
        const row = document.createElement("div");
        const strong = document.createElement("strong");
        strong.textContent = label + ": ";
        row.append(strong, document.createTextNode(String(value)));
        item.append(row);
      };
      const start = new Date(e.start);
      addRow("Data", start.toLocaleDateString("pl-PL",{timeZone:zone,day:"2-digit",month:"2-digit",year:"numeric"}));
      addRow("Godzina", start.toLocaleTimeString("pl-PL",{timeZone:zone,hour:"2-digit",minute:"2-digit"}));
      if(e.location) addRow("Lokalizacja",e.location);
      if(e.interested != null) addRow("Zainteresowani",e.interested);
      if(e.description) {
        const desc = document.createElement("div");
        desc.className = "dc-description";
        const label = document.createElement("strong");
        label.textContent = "Opis wydarzenia";
        const body = document.createElement("div");
        body.textContent = e.description;
        desc.append(label,body);
        item.append(desc);
      }
      detail.append(item);
    }
    detail.hidden = !detail.childElementCount;
    if (topLayer && !detail.hidden) {
      if (!detail.matches(":popover-open")) detail.showPopover();
      positionDetail();
    } else if (topLayer && detail.matches(":popover-open")) detail.hidePopover();
  }
  function render() {
    heading.textContent = new Date(year,month,1).toLocaleDateString("pl-PL",{month:"long",year:"numeric"});
    grid.replaceChildren();
    for (const d of ["Pn","Wt","Śr","Cz","Pt","So","Nd"]) { const s=document.createElement("span"); s.textContent=d; grid.append(s); }
    const offset=(new Date(year,month,1).getDay()+6)%7;
    for(let i=0;i<offset;i++) grid.append(document.createElement("span"));
    for(let d=1;d<=new Date(year,month+1,0).getDate();d++){
      const key=year+"-"+String(month+1).padStart(2,"0")+"-"+String(d).padStart(2,"0");
      const b=document.createElement("button"); b.type="button"; b.textContent=d;
      if(key===dayKey(new Date())) b.classList.add("dc-today");
      const matches=events.filter(e=>dayKey(new Date(e.start))===key);
      if(matches.length){b.classList.add("dc-event"); b.title=matches.map(e=>e.name).join("\n"); b.setAttribute("aria-label",key+": "+b.title); b.addEventListener("mouseenter",()=>show(key)); b.addEventListener("mouseleave",scheduleHide); b.addEventListener("blur",scheduleHide); b.addEventListener("focus",()=>show(key)); b.addEventListener("click",()=>show(key));}
      else b.disabled=true;
      grid.append(b);
    }
    root.querySelector(".dc-status").textContent=failed?"Nie udało się pobrać wydarzeń":events.length?"Wydarzenia Discord":"Brak zaplanowanych wydarzeń";
    if(selected && detail.hidden) show(selected);
  }
  for(const b of root.querySelectorAll("[data-dc-step]")) b.addEventListener("click",()=>{const date=new Date(year,month+Number(b.dataset.dcStep),1);year=date.getFullYear();month=date.getMonth();hide();render();});
  async function load(){if(loading)return;loading=true;try{const data=shared?await shared.read():await (async()=>{const r=await fetch("/api/discord/calendar");if(!r.ok)throw Error();return r.json();})();events=Array.isArray(data.events)?data.events:[];failed=false;lastSuccessfulAt=Date.now();}catch{failed=true;}finally{loading=false;render();scheduleCalendar();}}
  const due=()=>lastSuccessfulAt===null||Date.now()<lastSuccessfulAt||Date.now()-lastSuccessfulAt>=600000;
  let calendarTimer;
  function scheduleCalendar(){
    clearTimeout(calendarTimer);
    if(document.hidden||loading)return;
    const delay=failed?600000:due()?0:Math.max(1,600000-(Date.now()-lastSuccessfulAt));
    calendarTimer=setTimeout(load,delay);
  }
  render();load();
  document.addEventListener("visibilitychange",()=>{clearTimeout(calendarTimer);if(!document.hidden){if(due()&&!loading)load();else scheduleCalendar();}});
})();
