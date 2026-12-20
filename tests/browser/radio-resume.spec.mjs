import {test,expect} from '@playwright/test';
test('focus renewal after throttling is quiet; manual restart is not',async({page})=>{
 const origin='http://127.0.0.1:4173';const requests=[];
 let active=false;
 await page.route('**/*',async route=>{
  const u=new URL(route.request().url());if(u.origin!==origin)return route.abort();
  if(!u.pathname.startsWith('/api/'))return route.continue();
  let body,status=200;
  if(u.pathname==='/api/radio/listeners'&&route.request().method()==='POST'){
   const data=route.request().postDataJSON();requests.push(data);active=data.enabled===true;body={success:true,count:active?1:0};
  }else if(u.pathname==='/api/radio')body={state:null,queue:[],listenerCount:active?1:0,serverNow:Date.now()};
  else if(u.pathname==='/api/admin/status')body={isAdmin:false,isDJ:false};
  else if(u.pathname==='/api/clue/balance')body={balance:0,hardBalance:0};
  else{status=503;body={error:'fixture'};}
  return route.fulfill({status,contentType:'application/json',body:JSON.stringify(body)});
 });
 await page.goto('/');await expect(page.locator('#mennicaRadioDock')).toHaveCount(1);
 await page.locator('#radioPowerBtn').evaluate(el=>el.click());
 await expect.poll(()=>requests.some(r=>r.enabled===true&&!r.resume)).toBe(true);
 await expect(page.locator('#radioListenerCount')).toHaveText('1');
 const start=requests.length;
 await page.evaluate(()=>{const realNow=Date.now;Date.now=()=>realNow()+60000;window.dispatchEvent(new Event('focus'));});
 await expect.poll(()=>requests.slice(start).some(r=>r.enabled===true&&r.resume===true)).toBe(true);
 await page.locator('#radioPowerBtn').evaluate(el=>el.click());
 await expect.poll(()=>active).toBe(false);
 const restart=requests.length;await page.locator('#radioPowerBtn').evaluate(el=>el.click());
 await expect.poll(()=>requests.slice(restart).some(r=>r.enabled===true&&!r.resume)).toBe(true);
});
