/* Radio API response decoding. No network calls, DOM or shared state. */
const OSRS_RADIO_API = Object.freeze({
 async readApi(r){
  const raw=await r.text();
  let data={};
  if(raw.trim()){try{data=JSON.parse(raw);}catch(_){throw Error('Serwer zwrócił nieprawidłową odpowiedź (HTTP '+r.status+', '+(r.headers.get('content-type')||'brak Content-Type')+'). Sprawdź wdrożenie Workera i trasę /api/radio.');}}
  if(!r.ok)throw Error(data.error||('Błąd serwera HTTP '+r.status+'. Sprawdź, czy Worker Mennica Radio jest wdrożony.'));
  if(!raw.trim())throw Error('Serwer zwrócił pustą odpowiedź (HTTP '+r.status+'). Najpewniej endpoint /api/radio nie jest obsługiwany przez aktualnie wdrożonego Workera.');
  return data;
 }
});
