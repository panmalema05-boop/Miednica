import assert from 'node:assert/strict';
const url='https://miednica.site/api/boss-week/diagnostics';
for(const options of [{},{method:'POST',headers:{Origin:'https://miednica.site','Content-Type':'application/json'},body:JSON.stringify({action:'invalid'})}]){
 const r=await fetch(url,{...options,redirect:'manual',signal:AbortSignal.timeout(15000)});
 assert.equal(r.status,403,'Unauthenticated diagnostic access must be denied');
 assert.equal(r.headers.get('cache-control'),'no-store');
}
console.log('R75_PUBLIC_DIAGNOSTICS_DENIED_OK');
