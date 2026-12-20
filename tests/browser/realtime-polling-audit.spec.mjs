import {test,expect} from "@playwright/test";
test("compare isolated chat polling schedules",async({page})=>{
 test.setTimeout(180000);
 await page.route("**/*",route=>route.abort());
 await page.goto("about:blank");
 await page.addScriptTag({path:"public/js/realtime-polling.js"});
 const result=await page.evaluate(async()=>{
  async function measure(healthy){
   let count=0;
   const polling=window.OSRS_REALTIME_POLLING.create({refresh:async()=>{count++;},fallbackMs:10000,healthyMs:60000});
   polling.setAvailable(healthy);
   polling.start();
   await new Promise(r=>setTimeout(r,65000));
   polling.stop();
   return count;
  }
  return {http:await measure(false),realtime:await measure(true)};
 });
 console.log("REALTIME_POLLING_AUDIT "+JSON.stringify(result));
 expect(result.http).toBeGreaterThanOrEqual(6);
 expect(result.realtime).toBeLessThanOrEqual(2);
 expect(result.realtime).toBeLessThan(result.http);
});
