// R84g isolated harness only. Never import into production Worker.
export function instrumentD1(db) {
  const counters = { statements: 0, rowsRead: 0, rowsWritten: 0, changes: 0,
    missingRowsRead: 0, missingRowsWritten: 0, missingChanges: 0, failures: 0 };
  const raw = new WeakMap();
  function record(result) {
    for (const [field,total,missing] of [
      ["rows_read","rowsRead","missingRowsRead"],
      ["rows_written","rowsWritten","missingRowsWritten"],
      ["changes","changes","missingChanges"]
    ]) {
      const value=result?.meta?.[field];
      if (typeof value==="number" && Number.isFinite(value)) counters[total]+=value;
      else counters[missing]++;
    }
  }
  async function execute(count, fn, batch=false) {
    counters.statements+=count;
    try {
      const result=await fn();
      if(batch) {
        for(let i=0;i<count;i++) record(result?.[i]);
      } else record(result);
      return result;
    } catch(error) {
      counters.failures+=count;
      throw error;
    }
  }
  function wrap(statement) {
    const proxy=new Proxy(statement,{
      get(target,key) {
        if(key==="bind") return (...args)=>wrap(target.bind(...args));
        if(["first","all","run","raw"].includes(key))
          return (...args)=>execute(1,()=>target[key](...args));
        const value=Reflect.get(target,key,target);
        return typeof value==="function"?value.bind(target):value;
      }
    });
    raw.set(proxy,statement);
    return proxy;
  }
  const database=new Proxy(db,{
    get(target,key) {
      if(key==="prepare") return sql=>wrap(target.prepare(sql));
      if(key==="batch") return statements=>execute(statements.length,
        ()=>target.batch(statements.map(s=>raw.get(s)||s)),true);
      if(key==="exec") return ()=>{throw new Error("Use prepared statements in measured workload; schema setup is separate.");};
      const value=Reflect.get(target,key,target);
      return typeof value==="function"?value.bind(target):value;
    }
  });
  return { db:database, snapshot:()=>({...counters}) };
}
