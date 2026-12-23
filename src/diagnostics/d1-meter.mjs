// Request-local D1 accounting. Never inspect SQL text or bound values.
export function meterD1(db,metrics){
 if(!db)return db;
 const account=result=>{
  const meta=result?.meta;
  if(meta){metrics.rowsRead+=Number.isFinite(meta.rows_read)?meta.rows_read:0;metrics.rowsWritten+=Number.isFinite(meta.rows_written)?meta.rows_written:0;}
  else metrics.unreported++;
  return result;
 };
 const raw=new WeakMap();
 function wrap(statement){
  const proxy=new Proxy(statement,{get(target,key){
   if(key==='bind')return (...args)=>wrap(target.bind(...args));
   if(['run','all','first','raw'].includes(key))return async (...args)=>{
    metrics.statements++;
    try{return account(await target[key](...args));}catch(e){metrics.errors++;throw e;}
   };
   const value=Reflect.get(target,key,target);return typeof value==='function'?value.bind(target):value;
  }});raw.set(proxy,statement);return proxy;
 }
 return new Proxy(db,{get(target,key){
  if(key==='prepare')return sql=>wrap(target.prepare(sql));
  if(key==='batch')return async statements=>{
   metrics.statements+=statements.length;
   try{const results=await target.batch(statements.map(s=>raw.get(s)||s));results.forEach(account);return results;}catch(e){metrics.errors++;throw e;}
  };
  const value=Reflect.get(target,key,target);return typeof value==='function'?value.bind(target):value;
 }});
}
export const newD1Metrics=()=>({statements:0,rowsRead:0,rowsWritten:0,unreported:0,errors:0});
