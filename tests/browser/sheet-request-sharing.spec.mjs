import {test,expect} from '@playwright/test';
test('concurrent sheet reads share requests without sharing mutable rows',async({page})=>{
 await page.route('**/radio-banned.html',r=>r.fulfill({contentType:'text/html',body:'<!doctype html><html><body></body></html>'}));
 await page.goto('/radio-banned.html');
 await page.evaluate(async()=>{
  const source=await (await fetch('/js/site.js')).text();
  const end=source.indexOf('const OSRS_TABS');
  // Execute only the standalone core, not application startup.
  const coreEnd=source.indexOf('        })();',source.indexOf('const OSRS_CORE'));
  if(coreEnd<0)throw Error('Core boundary missing');
  const core=source.slice(0,coreEnd+'        })();'.length);
  window.testCore=new Function(core+';return OSRS_CORE;')();
 });
 const result=await page.evaluate(async()=>{
  let catalog=0,csv=0,fail=false;
  window.fetch=async url=>{
   await new Promise(r=>setTimeout(r,20));
   if(String(url).includes('htmlview')){catalog++;return new Response('name:"example",gid:"123"');}
   csv++;
   if(fail)throw Error('offline');
   return new Response('Name,Value\nExample,42');
  };
  const c=window.testCore;
  const [a,b]=await Promise.all([c.getSheetGidCatalog(),c.getSheetGidCatalog()]);
  a[0].name='changed';
  const [x,y]=await Promise.all([c.fetchGoogleSheetCsv('example'),c.fetchGoogleSheetCsv('example')]);
  x[0][0]='changed';
  const cached=await c.fetchGoogleSheetCsv('example');
  await c.fetchGoogleSheetCsv('example',null,true);
  fail=true;
  const failed=await Promise.allSettled([c.fetchGoogleSheetCsv('retry'),c.fetchGoogleSheetCsv('retry')]);
  fail=false;
  const retry=await c.fetchGoogleSheetCsv('retry');
  return {catalog,csv,otherCatalog:b[0].name,otherRow:y[0][0],cached:cached[0][0],failed:failed.map(x=>x.status),retry:retry[0][0]};
 });
 expect(result).toEqual({catalog:1,csv:6,otherCatalog:'example',otherRow:'Name',cached:'Name',failed:['rejected','rejected'],retry:'Name'});
});
