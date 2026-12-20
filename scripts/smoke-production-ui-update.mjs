import {chromium,expect} from '@playwright/test';
import {mkdirSync,writeFileSync} from 'node:fs';
const browser=await chromium.launch(),page=await browser.newPage({viewport:{width:390,height:844}}),errors=[];
page.on('pageerror',e=>errors.push(e.message));
try{
 await page.route('https://telegram.org/js/telegram-web-app.js',r=>r.fulfill({body:''}));
 await page.goto('https://vntgshop.vercel.app/?view=available');
 await expect(page.locator('.catalog-logo')).toBeVisible();
 await expect(page.locator('.inline-price')).toHaveCount(0);
 await page.getByRole('button',{name:'Фильтры',exact:true}).click();
 await expect(page.getByRole('dialog')).toBeVisible();
 await page.getByRole('textbox',{name:'Минимальная цена'}).fill('15200');
 await page.getByRole('button',{name:'Применить',exact:true}).click();
 await expect(page).toHaveURL(/minPrice=15200/);
 await expect(page.getByRole('button',{name:'Изменить фильтр цены'})).toHaveText('От 15200 ₽');
 for(const width of [320,390,768]){await page.setViewportSize({width,height:844});if(!await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))throw Error('Overflow');}
 await page.emulateMedia({reducedMotion:'reduce'});
 if(await page.locator('.collection-page').evaluate(el=>getComputedStyle(el).animationName)!=='none')throw Error('Reduced motion');
 await page.setViewportSize({width:390,height:844});
 await page.goto('https://vntgshop.vercel.app/?view=available');
 await expect(page.locator('.catalog-logo')).toBeVisible();
 mkdirSync('artifacts/production/screenshots',{recursive:true});await page.screenshot({path:'artifacts/production/screenshots/catalog-updated.png',fullPage:true});
 if(errors.length)throw Error(errors.join(';'));
 const result={ok:true,host:'https://vntgshop.vercel.app',checks:['removed inline price','modal price filter applies','320/390/768 no overflow','reduced motion honored','no page errors']};
 writeFileSync('artifacts/production/ui-update-smoke.json',JSON.stringify(result,null,2));console.log(JSON.stringify(result));
}finally{await browser.close();}
