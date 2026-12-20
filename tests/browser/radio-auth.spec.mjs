import {test,expect} from '@playwright/test';
test('DJ password form validates and refreshes authorization after saving',async({page})=>{
 await page.goto('http://127.0.0.1:4173/radio-banned.html');
 await page.addScriptTag({url:'/js/radio-auth.js'});
 let requests=0;
 await page.route('**/api/admin/dj-password',async r=>{requests++;expect(r.request().postDataJSON()).toEqual({password:'fixture'});await r.fulfill({json:{ok:true}})});
 await page.evaluate(()=>{
 document.body.innerHTML='<input id="radioDjNewPassword"><button id="radioDjSavePasswordBtn">Save</button><div id="fixtureFeedback"></div>';
 const $=id=>document.getElementById(id);
 OSRS_RADIO_AUTH.bindPasswordForm({$,readApi:r=>r.json(),feedback:m=>$('fixtureFeedback').textContent=m,refreshAdmin:()=>{document.body.dataset.refreshed='true'}});
 });
 await page.locator('#radioDjNewPassword').fill('ab');
 await page.locator('#radioDjSavePasswordBtn').click();
 await expect(page.locator('#fixtureFeedback')).toContainText('co najmniej 3');
 expect(requests).toBe(0);
 await page.locator('#radioDjNewPassword').fill('fixture');
 await page.locator('#radioDjSavePasswordBtn').click();
 await expect(page.locator('body')).toHaveAttribute('data-refreshed','true');
 await expect(page.locator('#radioDjNewPassword')).toHaveValue('');
 expect(requests).toBe(1);
});
