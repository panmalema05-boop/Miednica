import { missingTable, readWithSchemaFallback } from "../storage/schema-read-fallback.mjs";
import {isAdmin,sha256} from '../auth.mjs';
import {gameNick, ensurePairedNickTables} from '../storage/radio-paired-nick.mjs';

const bosses=["Scurrius","Zulrah","Vorkath","Giant Mole","Dagannoth Supreme","Dagannoth Rex","Dagannoth Prime","Sarachnis","Kalphite Queen","Kree'arra","Commander Zilyana","General Graardor","K'ril Tsutsaroth","The Hueycoatl","Corporeal Beast","Nex","Chaos Fanatic","Scorpia","King Black Dragon","Chaos Elemental","Callisto","Venenatis"];
const key=s=>typeof s==='string'&&gameNick(s)?.replace(/[_ ]+/g,' ').trim().toLowerCase();
const reply=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store'}});
const fail=(msg,status=400)=>reply({error:msg},status);
const phase=(c,t)=>c.closed||t>=c.end?'ended':t<c.start?'planned':c.paused?'paused':'active';
const ready=new WeakSet();
async function setup(db){
  if(ready.has(db))return;
  await db.batch([
    db.prepare('CREATE TABLE IF NOT EXISTS bw_config (id INTEGER PRIMARY KEY, rev INTEGER, data TEXT)'),
    db.prepare('CREATE TABLE IF NOT EXISTS bw_log (id INTEGER PRIMARY KEY, contest TEXT, ts INTEGER, player TEXT, boss TEXT, delta INTEGER, reason TEXT, event TEXT UNIQUE)'),
    db.prepare('CREATE INDEX IF NOT EXISTS bw_by_contest ON bw_log(contest,ts)'),
    db.prepare("INSERT OR IGNORE INTO bw_config VALUES(1,0,'{\"members\":[],\"sync\":0,\"rounds\":[]}')")
  ]);
  ready.add(db);
}
async function results(db,c){
  const rows=await db.prepare('SELECT boss,player,sum(delta) kc FROM bw_log WHERE contest=? AND boss IS NOT NULL GROUP BY boss,player HAVING sum(delta)>0 ORDER BY kc DESC,player').bind(c.id).all();
  const recent=await db.prepare('SELECT boss,player,ts FROM bw_log WHERE contest=? AND event IS NOT NULL ORDER BY id DESC LIMIT 20').bind(c.id).all();
  return {...c,phase:phase(c,Date.now()),scores:rows.results,recent:recent.results};
}
export async function handleBoss(request,env,url){
  const path=url.pathname;
  if(path!='/admin/boss-tygodnia'&&!path.startsWith('/api/boss-week'))return null;
  const admin=path==='/admin/boss-tygodnia'||path==='/api/boss-week/admin';
  if(admin&&!await isAdmin(request,env))return path.startsWith('/admin/')?Response.redirect(url.origin+'/',302):fail('Zaloguj się jako administrator.',403);
  if(path==='/admin/boss-tygodnia')return new Response(ADMIN_PAGE,{headers:{'Content-Type':'text/html;charset=utf-8','Cache-Control':'no-store'}});
  const directKill=path==='/api/boss-week/kc-direct';
  const kill=path==='/api/boss-week/kc'||directKill;
  const pluginSession=path==='/api/boss-week/session';
  if(!admin&&!kill&&!pluginSession&&path!='/api/boss-week')return fail('Brak trasy',404);
  const post=request.method==='POST';
  if(post?!admin&&!kill&&!pluginSession:request.method!=='GET'||kill||pluginSession)return fail('Metoda niedozwolona',405);
  let b;
  if(post){
    if(admin&&request.headers.get('Origin')!==url.origin)return fail('Niedozwolone źródło',403);
    if(!request.headers.get('Content-Type')?.startsWith('application/json'))return fail('Wymagany JSON',415);
    const raw=await request.text();
    if(raw.length>20000)return fail('Zbyt duży wpis',413);
    try{b=JSON.parse(raw)}catch{return fail('Błędny JSON')}
    if(!b||typeof b!=='object')return fail('Brak danych');
  }
  const db=env.DB;
  // Only public website GET uses read-first. Admin, pairing/session and KC
  // keep their original initialization, authorization and write paths.
  const publicRead=path==='/api/boss-week'&&!post&&env.PUBLIC_CLAN_READ_FIRST_ENABLED==='true';
  const readConfig=()=>db.prepare('SELECT rev,data FROM bw_config WHERE id=1').first();
  const bootstrap=async()=>{ready.delete(db);await setup(db);};
  let config;
  if(publicRead){
    config=await readWithSchemaFallback(readConfig,e=>missingTable(e,['bw_config']),bootstrap);
    if(!config){await bootstrap();config=await readConfig();}
  }else{await setup(db);config=await readConfig();}
  const {rev,data}=config;
  let state=JSON.parse(data); const now=Date.now();
  const c=state.rounds.find(x=>!x.closed&&now<x.end)||state.rounds.at(-1);
  if(pluginSession){
    const player=key(b.player);
    if(!player)return fail('Nieprawidłowa postać',403);
    if(!/^[A-Za-z0-9_-]{40,60}$/.test(b.token||''))return fail('Brak parowania',403);
    await ensurePairedNickTables(env);
    const hash=await sha256(b.token);
    const pair=await db.prepare('SELECT nick FROM radio_plugin_nicks JOIN radio_plugin_pairings USING(token_hash) WHERE token_hash=?').bind(hash).first();
    if(!pair||key(pair.nick)!==player)return fail('Niepotwierdzona postać',403);

    const active=c&&phase(c,now)==='active'?{id:c.id,title:c.title,phase:'active',goals:c.goals}:null;
    return reply({round:active});
  }
  if(!post){
    if(!admin){
      const visible=c&&!c.hidden?(publicRead
        ?await readWithSchemaFallback(()=>results(db,c),e=>missingTable(e,['bw_log']),bootstrap)
        :await results(db,c)):null;
      return reply({round:visible});
    }
    const pick=state.rounds.find(x=>x.id===url.searchParams.get('id'))||c;
    const history=pick?(await db.prepare('SELECT ts,player,boss,delta,reason FROM bw_log WHERE contest=? ORDER BY id DESC LIMIT 200').bind(pick.id).all()).results:[];
    return reply({...state,rev,round:pick?await results(db,pick):null,history});
  }
  const player=key(b.player), boss=b.boss;
  if(kill){
    if(!c||phase(c,now)!=='active'||!bosses.includes(boss)||!c.goals[boss]||(!directKill&&b.contest!==c.id))return fail('Nieaktywne wyzwanie',409);
    if(!player)return fail('Nieprawidłowa postać',403);
    if(!Number.isSafeInteger(b.kc)||b.kc<1||!Number.isSafeInteger(b.ts)||b.ts<c.since||b.ts>now+5000||b.ts>=c.end||now-b.ts>120000)return fail('Nieprawidłowy KC lub czas');
    if(!/^[A-Za-z0-9_-]{40,60}$/.test(b.token||''))return fail('Brak parowania',403);
    await ensurePairedNickTables(env);
    const hash=await sha256(b.token);
    const pair=await db.prepare('SELECT nick FROM radio_plugin_nicks JOIN radio_plugin_pairings USING(token_hash) WHERE token_hash=?').bind(hash).first();
    if(!pair||key(pair.nick)!==player)return fail('Niepotwierdzona postać',403);
    const write=await db.prepare(`INSERT OR IGNORE INTO bw_log(contest,ts,player,boss,delta,reason,event)
      SELECT ?,?,?,?,1,'RuneLite',? FROM bw_config WHERE id=1 AND rev=? AND EXISTS
      (SELECT 1 FROM radio_plugin_nicks JOIN radio_plugin_pairings USING(token_hash) WHERE token_hash=? AND nick=?)`)
      .bind(c.id,now,player,boss,player+'|'+boss+'|'+b.kc,rev,hash,pair.nick).run();
    return reply({credited:write.meta.changes===1});
  }
  if(b.rev!==rev)return fail('Dane się zmieniły. Odśwież panel.',409);
  let reason=b.action, target=c, delta=0;
  if(b.action==='create'){
    if(state.rounds.some(x=>!x.closed&&x.end>b.start&&b.end>x.start))return fail('Terminy konkursów nakładają się.');
    const goals={};
    for(const name of bosses)if(b.goals?.[name]!==undefined){
      if(!Number.isInteger(b.goals[name])||b.goals[name]<1||b.goals[name]>10000000)return fail('Nieprawidłowy cel');
      goals[name]=b.goals[name];
    }
    if(!Object.keys(goals).length||!Number.isSafeInteger(b.start)||!Number.isSafeInteger(b.end)||b.end<=Math.max(now,b.start)||b.start<now-600000||typeof b.title!=='string'||!b.title.trim()||b.title.length>60)return fail('Sprawdź nazwę, daty i cele.');
    target={id:crypto.randomUUID(),title:b.title.trim(),start:b.start,end:b.end,since:Math.max(now,b.start),goals};
    state.rounds.push(target);
    state.rounds.sort((a,b)=>a.start-b.start);
  }else{
    target=state.rounds.find(x=>x.id===b.id);
    if(!target||phase(target,now)==='ended'&&b.action!=='visibility')return fail('Konkurs jest zamknięty.');
    switch(b.action){
      case 'visibility':target.hidden=!target.hidden;break;
      case 'pause':target.paused=!target.paused;target.since=Math.max(target.start,now);break;
      case 'reset':{
        if(target.start>now)return fail('Konkurs jeszcze się nie rozpoczął.');
        const fresh={...target,id:crypto.randomUUID(),start:now,since:now};
        target.closed=true;target.end=now;
        state.rounds.splice(state.rounds.indexOf(target)+1,0,fresh);
        target=fresh;break;
      }
      case 'finish':target.closed=true;target.end=Math.max(target.start,now);break;
      case 'extend':
        if(!Number.isSafeInteger(b.end)||b.end<=target.end||state.rounds.some(x=>x!==target&&!x.closed&&x.start<b.end&&x.end>target.start))return fail('Wybierz późniejszy termin bez kolizji.');
        target.end=b.end;break;
      case 'goal':
        if(!bosses.includes(boss)||!target.goals[boss]||!Number.isInteger(b.goal)||b.goal<1||b.goal>10000000)return fail('Błędny cel');
        target.goals[boss]=b.goal;reason='Cel '+boss+' '+b.goal;break;
      case 'adjust':{
        if(!player||!bosses.includes(boss)||!target.goals[boss]||!Number.isInteger(b.delta)||!b.delta||Math.abs(b.delta)>10000||typeof b.reason!=='string'||!b.reason.trim()||b.reason.length>160)return fail('Sprawdź korektę i uzasadnienie.');
        if(b.delta>0&&phase(target,now)!=='active')return fail('Wymagany aktywny konkurs.');
        const total=await db.prepare('SELECT coalesce(sum(delta),0) n FROM bw_log WHERE contest=? AND player=? AND boss=?').bind(target.id,player,boss).first();
        if(total.n+b.delta<0)return fail('Wynik nie może być ujemny');
        delta=b.delta;reason='Korekta • '+b.reason.trim();break;
      }
      default:return fail('Nieznana operacja');
    }
  }
  const [log,update]=await db.batch([
    db.prepare('INSERT INTO bw_log(contest,ts,player,boss,delta,reason) SELECT ?,?,?,?,?,? FROM bw_config WHERE id=1 AND rev=?').bind(target?.id||'',now,delta?player:null,delta?boss:null,delta,reason,rev),
    db.prepare('UPDATE bw_config SET data=?,rev=rev+1 WHERE id=1 AND rev=?').bind(JSON.stringify(state),rev)
  ]);
  return update.meta.changes?reply({id:target?.id}):fail('Odśwież panel',409);
}

const ADMIN_PAGE="<!doctype html><html lang=\"pl\"><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width, initial-scale=1\"><title>Boss tygodnia • Mennica</title><link rel=\"stylesheet\" href=\"/css/boss-week.css\"><link rel=\"stylesheet\" href=\"/css/clan-ranks.css\">\n<body class=\"bw-admin\"><header class=\"bw-admin-head\"><a href=\"/\">← Mennica</a><h1>Boss tygodnia</h1></header><output id=\"message\" role=\"status\"></output>\n<main class=\"bw-admin-layout\"><section class=\"bw-round-panel\"><div class=\"bw-flex\"><h2>Konkursy i archiwum</h2><select id=\"rounds\" aria-label=\"Konkurs\"></select><button id=\"refresh\">Odśwież</button></div>\n<p id=\"info\"></p><div id=\"goals\"></div><div id=\"controls\"><button id=\"pause\"></button><button id=\"visibility\"></button><button id=\"extend\">Przedłuż</button><button id=\"finish\">Zakończ</button><button id=\"reset\">Wyzeruj i zachowaj archiwum</button></div></section>\n<section class=\"bw-create-panel\"><h2>Nowy konkurs</h2><form id=\"create\"><label>Nazwa <input id=\"title\" maxlength=\"60\" required value=\"Boss tygodnia\"></label>\n<div id=\"bosses\"></div><p>Terminy według czasu w Warszawie</p><label>Start <input id=\"start\" type=\"datetime-local\" required></label><label>Koniec <input id=\"end\" type=\"datetime-local\" required></label><button>Utwórz konkurs</button></form></section>\n<section id=\"scores\"><div class=\"bw-flex\"><h2>Wkład graczy</h2><button id=\"csv\">Pobierz wyniki CSV</button></div><div class=\"scroll\"><table><thead><tr><th>Gracz</th><th>Boss</th><th>KC</th></tr></thead><tbody id=\"ranking\"></tbody></table></div>\n<form id=\"adjust\"><h2>Korekta KC</h2><input placeholder=\"Nick\" id=\"player\" maxlength=\"12\" required> <select id=\"boss\" aria-label=\"Boss\"></select> <input type=\"number\" placeholder=\"± KC\" required id=\"delta\"> <input placeholder=\"Powód korekty\" maxlength=\"160\" required id=\"reason\"> <button>Zatwierdź</button></form>\n<h2>Ostatnie operacje</h2><div class=\"scroll\"><table><thead><tr><th>Czas</th><th>Gracz</th><th>Boss</th><th>Zmiana</th><th>Operacja</th></tr></thead><tbody id=\"history\"></tbody></table></div></section></main>\n<script src=\"/js/clan-ranks.js\"></script><script src=\"/js/boss-week-admin.js\"></script></body></html>";
