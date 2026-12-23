// Bounded measurement, independent of the public realtime hub.
export class DiagnosticWindow {
 constructor(){this.current=null;}
 start(minutes,now=Date.now()){
  if(![5,15,30,60].includes(minutes))throw new Error('Invalid duration');
  if(this.current&&now<this.current.end)throw new Error('Measurement already active');
  this.current={start:now,end:now+minutes*60000,total:0,http:0,upgrades:0,rows:{},buckets:{},d1:{}};
  return this.snapshot(now);
 }
 record(label,status,now=Date.now(),metrics=null){
  const w=this.current;if(!w||now<w.start||now>=w.end)return false;
  const key=[label.source,label.method,label.endpoint,label.upgrade?'WS':'HTTP',String(status)].join(' ');
  const safe=Object.hasOwn(w.rows,key)||Object.keys(w.rows).length<512?key:'other';
  w.rows[safe]=(w.rows[safe]||0)+1;
  if(metrics){const totals=(w.d1??={})[safe]??=((w.d1)[safe]={statements:0,rowsRead:0,rowsWritten:0,unreported:0,errors:0});for(const field of Object.keys(totals)){const value=metrics[field];if(Number.isSafeInteger(value)&&value>=0)totals[field]+=value;}}
  const bucket=Math.floor((now-w.start)/5000);
  w.buckets[bucket]=(w.buckets[bucket]||0)+1;w.total++;if(label.upgrade)w.upgrades=(w.upgrades??0)+1;else w.http=(w.http??0)+1;
  return true;
 }
 stop(now=Date.now()){if(this.current)this.current.end=Math.min(this.current.end,now);return this.snapshot(now);}
 snapshot(now=Date.now()){return this.current?{...structuredClone(this.current),active:now<this.current.end,elapsedMs:Math.max(0,Math.min(now,this.current.end)-this.current.start)}:null;}
}
