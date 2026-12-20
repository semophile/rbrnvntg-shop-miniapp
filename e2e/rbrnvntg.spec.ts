import { test, expect } from '@playwright/test';
import { configureStore, seedProduct, installTelegram, adminAuth } from './support.ts';
test('rbrnvntg artwork, navigation, contacts and mobile safe layout', async ({page,request}) => {
 await configureStore(request);
 await page.emulateMedia({reducedMotion: 'reduce'});
 await page.route('https://telegram.org/js/telegram-web-app.js', route => route.fulfill({body:''}));
 for (const width of [320,360,375,390,430,768]) {
  await page.setViewportSize({width,height:844}); await page.goto('/');
  await expect(page.locator('.catalog-logo')).toBeVisible();
  await expect(page.locator('.bottom-nav a')).toHaveCount(2);
  await expect(page.getByRole('link',{name:'Главная',exact:true})).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({path:`artifacts/rbrnvntg/home-${width}.png`,fullPage:true});
 }
 await expect(page.locator('.catalog-logo')).toHaveAttribute('src','/brand/logo-silver.png');
 await expect(page.locator('.inline-price')).toHaveCount(0);
 await expect(page.getByRole('textbox',{name:'Минимальная цена'})).toHaveCount(0);
 await page.getByRole('button',{name:'Фильтры',exact:true}).click();
 await page.getByRole('textbox',{name:'Минимальная цена'}).fill('100'); await page.getByRole('button',{name:'Применить',exact:true}).click();
 await expect(page).toHaveURL(/minPrice=100/);
 await expect(page.getByRole('button',{name:'Изменить фильтр цены'})).toHaveText('От 100 ₽');
 await expect(page.locator('.loading')).toHaveCount(0);
 await page.screenshot({path:'artifacts/rbrnvntg/catalog.png',fullPage:true});
 await page.locator('.bottom-nav').getByRole('link',{name:'Отзывы'}).click();
 await expect(page.locator('.service-name')).toHaveText(['Связь','Отзывы','Канал']);
 await expect(page.locator('a.service-tile')).toHaveCount(3);
 await expect(page.locator('.service-tile img')).toHaveCount(3);
 for (const img of await page.locator('.service-tile img').all()) { await img.scrollIntoViewIfNeeded(); await expect(img).toHaveJSProperty('complete',true); }
 await page.evaluate(() => scrollTo(0,0));
 await page.screenshot({path:'artifacts/rbrnvntg/reviews.png',fullPage:true});
});

test('admin quick sold and permanent delete work directly from the product list', async ({page,request}) => {
 const product = await seedProduct(request, 'quick-actions-' + Date.now());
 await installTelegram(page);
 await page.goto('/admin');
 const card = page.locator('.admin-product').filter({has: page.getByRole('heading',{name:product.title,exact:true})});
 await expect(card).toBeVisible();
 await card.getByRole('button',{name:'Продано',exact:true}).click();
 await expect(card.locator('.badge.sold')).toBeVisible();
 await expect(card.getByRole('button',{name:'Вернуть в наличие'})).toBeVisible();
 await expect(page.locator('.editor')).toHaveCount(0);
 await card.getByRole('button',{name:'Удалить',exact:true}).click();
 await expect(card).toHaveCount(0);
 expect((await request.get('/api/admin/products/'+product.id,{headers:{authorization:adminAuth()}})).status()).toBe(404);
 expect((await request.get('/api/products/'+product.slug)).status()).toBe(404);
});


test('launch animation waits for catalog and clears on success or error', async ({page}) => {
 await page.route('https://telegram.org/js/telegram-web-app.js',route=>route.fulfill({body:''}));
 let release!: ()=>void;
 const wait=new Promise<void>(resolve=>{release=resolve;});
 await page.route('**/api/products?*',async route=>{await wait;await route.continue();});
 await page.goto('/');
 await expect(page.locator('.launch-loading')).toBeVisible();
 await page.screenshot({path:'artifacts/rbrnvntg/launch-loading.png'});
 release();
 await expect(page.locator('.launch-loading')).toHaveCount(0);
 await expect(page.locator('.catalog-logo')).toBeVisible();
 await page.unroute('**/api/products?*');
 await page.route('**/api/products?*',route=>route.fulfill({status:503,contentType:'application/json',body:JSON.stringify({error:{code:'TEST_UNAVAILABLE',message:'Каталог временно недоступен'}})}));
 await page.reload();
 await expect(page.getByRole('alert')).toBeVisible();
 await expect(page.locator('.launch-loading')).toHaveCount(0);
});

