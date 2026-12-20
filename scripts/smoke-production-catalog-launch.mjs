import {chromium,expect} from '@playwright/test';
import {mkdirSync,writeFileSync} from 'node:fs';
const browser=await chromium.launch(),page=await browser.newPage({viewport:{width:390,height:844}}),errors=[];
page.on('pageerror',e=>errors.push(e.message));
try{
 await page.route('https://telegram.org/js/telegram-web-app.js',r=>r.fulfill({body:''}));
 let release;const pending=new Promise(r=>release=r);
 await page.route('**/api/products?*',async r=>{await pending;await r.continue();});
 await page.goto('https://vntgshop.vercel.app/');
 await expect(page.locator('.launch-loading')).toBeVisible();
 await expect(page.locator('.launch-loading img')).toHaveAttribute('src','/brand/logo-silver.png');
 await expect(page.locator('.launch-loading-glow')).toHaveCSS('background-color','rgb(222, 223, 226)');
 mkdirSync('artifacts/production/screenshots',{recursive:true});
 await page.screenshot({path:'artifacts/production/screenshots/launch-oct07.png'});
 release();await expect(page.locator('.launch-loading')).toHaveCount(0);
 await expect(page.getByRole('heading',{name:'Наличие',exact:true})).toBeVisible();
 await expect(page.locator('.bottom-nav a')).toHaveText(['Наличие','Отзывы']);
 await expect(page.locator('.bottom-nav a[aria-current=page]')).toHaveText('Наличие');
 await expect(page.locator('.bottom-nav a[aria-current=page]')).toHaveCSS('color','rgb(197, 199, 202)');
 await page.unroute('**/api/products?*');
 await page.goto('https://vntgshop.vercel.app/reviews');
 await expect(page.locator('.service-name')).toHaveText(['Связь','Отзывы','Канал']);
 await expect(page.locator('.wordmark img')).toHaveAttribute('src','/brand/logo-silver.png');
 const art=page.locator('.artwork-tile img');await expect(art).toHaveCount(3);
 await expect(art.nth(0)).toHaveAttribute('src','/brand/contact-silver.png');
 await expect(art.nth(1)).toHaveAttribute('src','/brand/reviews-silver.png');
 await expect(art.nth(2)).toHaveAttribute('src','/brand/channel-silver.png');
 await expect(page.locator('.reviews-heading')).toHaveCount(0);
 await expect(page.locator('.artwork-tile .service-name').nth(2)).toHaveCSS('clip-path','inset(50%)');
 for(const img of await art.all()){await img.scrollIntoViewIfNeeded();await expect(img).toHaveJSProperty('complete',true,{timeout:30000});await expect(img).toHaveCSS('object-position','50% 50%');if(!await img.evaluate(el=>el.naturalWidth>0))throw Error('Image unavailable');}
 await page.evaluate(()=>scrollTo(0,0));await page.screenshot({path:'artifacts/production/screenshots/reviews-oct07.png',fullPage:true});
 if(errors.length)throw Error(errors.join(';'));
 const result={ok:true,checks:['root opens availability','two navigation entries','launch waits for real catalog response','three supplied centered contact images; top heading and channel overlay removed','no page errors']};writeFileSync('artifacts/production/catalog-launch-smoke.json',JSON.stringify(result,null,2));console.log(JSON.stringify(result));
}finally{await browser.close()}





