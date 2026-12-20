// Real Vite/workerd E2E for a connected environment after local migrate + seed.
import { randomUUID } from 'node:crypto';
import {test,expect} from '@playwright/test';
import { adminAuth, configureStore, seedProduct } from './support.ts';
test.beforeAll(async ({ request }) => {
 await configureStore(request);
 for (const [slug,status,publication] of [['local-denim','IN_STOCK','PUBLISHED'],['local-sold','SOLD','PUBLISHED'],['local-draft','IN_STOCK','DRAFT']]) {
  const existing = await request.get('/api/admin/products', {headers:{authorization:(await import('./support.ts')).adminAuth()}});
  if (!(await existing.json()).products.some((p: {slug:string}) => p.slug === slug)) await seedProduct(request,slug,{title:'LOCAL DEMO / '+slug,status,publication});
 }
});
test('CAT-001 available excludes SOLD; CAT-002 archive retains it',async({page})=>{
 await page.goto('/?view=available');
 await expect(page.locator('a.product-card[href="/product/local-denim"]')).toBeVisible();
 await expect(page.locator('a.product-card[href="/product/local-sold"]')).toHaveCount(0);
 await page.goto('/?view=catalog');
 await expect(page.locator('a.product-card[href="/product/local-sold"]')).toBeVisible();
 await expect(page.locator('a.product-card[href="/product/local-draft"]')).toHaveCount(0);
 await page.screenshot({path:test.info().outputPath('catalog.png'),fullPage:true});
});
test('available category selector filters backend products immediately and resets independently of price', async ({page,request}) => {
 const id = randomUUID(), otherId = randomUUID();
 const title = `Тестовые джинсы ${id.slice(0, 6)}`;
 const otherTitle = `Тестовые куртки ${otherId.slice(0, 6)}`;
 for (const [categoryId, categoryTitle] of [[id,title],[otherId,otherTitle]]) {
  const response = await request.post('/api/admin/categories', {headers:{authorization:adminAuth()},data:{id:categoryId,title:categoryTitle,sortOrder:0}});
  expect(response.status(),await response.text()).toBe(201);
 }
 const jeansSlug = `category-jeans-${id.slice(0, 8)}`;
 const jacketSlug = `category-jacket-${otherId.slice(0, 8)}`;
 await seedProduct(request,jeansSlug,{categoryId:id,priceMinor:150000});
 await seedProduct(request,jacketSlug,{categoryId:otherId,priceMinor:120000});
 await page.setViewportSize({width:375,height:812});
 await page.goto('/?view=available');
 const selector = page.getByRole('button',{name:'Категория: Все товары'});
 await expect(selector).toBeVisible();
 await expect(page.locator(`a.product-card[href="/product/${jeansSlug}"]`)).toBeVisible();
 await expect(page.locator(`a.product-card[href="/product/${jacketSlug}"]`)).toBeVisible();
 await selector.click();
 await page.getByRole('button',{name:title,exact:true}).click();
 await expect(page).toHaveURL(new RegExp(`category=${id}`));
 await expect(page.getByRole('button',{name:`Категория: ${title}`})).toBeVisible();
 await expect(page.locator('.category-options')).toHaveCount(0);
 await expect(page.locator(`a.product-card[href="/product/${jeansSlug}"]`)).toBeVisible();
 await expect(page.locator(`a.product-card[href="/product/${jacketSlug}"]`)).toHaveCount(0);
 await page.getByRole('button',{name:'Фильтры'}).click();
 await expect(page.locator('dialog').getByText('Категория')).toHaveCount(0);
 await expect(page.locator('dialog').getByRole('textbox',{name:'Минимальная цена'})).toBeVisible();
 await expect(page.locator('dialog').getByRole('textbox',{name:'Максимальная цена'})).toBeVisible();
 await page.locator('dialog').getByRole('button',{name:'Сбросить'}).click();
 await expect(page).toHaveURL(new RegExp(`category=${id}`));
 await page.getByRole('button',{name:`Категория: ${title}`}).click();
 await page.getByRole('button',{name:'Все товары',exact:true}).click();
 await expect(page).not.toHaveURL(/category=/);
 await expect(page.locator(`a.product-card[href="/product/${jacketSlug}"]`)).toBeVisible();
 await expect(page.locator('.category-options')).toHaveCount(0);
 expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBeTruthy();
});
test('CAT-002 SOLD direct URL remains readable after reload without Buy',async({page})=>{
 await page.goto('/product/local-sold');await expect(page.locator('.sold-banner')).toBeVisible();
 await page.reload();await expect(page.locator('.sold-banner')).toBeVisible();
 await expect(page.getByRole('button',{name:'\u041a\u0443\u043f\u0438\u0442\u044c',exact:true})).toHaveCount(0);
});
test('INFRA-002 API errors are JSON, SEC-001 admin does not trust browser',async({page,request})=>{
 const r=await request.get('/api/unknown');expect(r.status()).toBe(404);expect(r.headers()['content-type']).toContain('application/json');
 const hidden=await request.get('/api/products/local-draft');expect(hidden.status()).toBe(404);
 const denied=await request.get('/api/admin/products');expect([401,503]).toContain(denied.status());
 await page.goto('/admin');await expect(page.locator('.empty-state')).toBeVisible();await expect(page.locator('.admin-toolbar')).toHaveCount(0);
});
test('BUY-003 normal browser obtains a manual message without submitting an order',async({page})=>{
 await page.goto('/product/local-denim');await page.getByRole('button',{name:'\u041a\u0443\u043f\u0438\u0442\u044c',exact:true}).click();
 await expect(page.locator('dialog textarea')).toHaveValue(/LOCAL DEMO/);
 const link=await page.locator('dialog a').getAttribute('href');expect(link).toContain('https://t.me/test_store_manager?text=');
 await page.keyboard.press('Escape');await expect(page.locator('dialog')).toHaveCount(0);
});

test('CAT session restores loaded pages, search and scroll after product Back', async ({ page, request }) => {
 const p = await (await request.get('/api/products/local-denim')).json();
 await page.route('**/api/products?**', route => {
  const cursor = new URL(route.request().url()).searchParams.get('cursor');
  const products = Array.from({length: cursor ? 2 : 24}, (_, i) => ({...p, id: `${cursor ? 'next' : 'first'}-${i}`}));
  return route.fulfill({json: {products, nextCursor: cursor ? null : 'next'}});
 });
 await page.goto('/?view=available&q=LOCAL');
 await expect(page.locator('a.product-card')).toHaveCount(24);
 await page.getByRole('button', {name:'Показать ещё'}).click();
 await expect(page.locator('a.product-card')).toHaveCount(26);
 await page.locator('a.product-card').last().scrollIntoViewIfNeeded();
 const y = await page.evaluate(() => scrollY);
 await page.locator('a.product-card').last().click();
 await expect(page.getByRole('heading', {name:'LOCAL DEMO / local-denim'})).toBeVisible();
 await page.getByRole('button', {name:'Назад',exact:true}).click();
 await expect(page.locator('a.product-card')).toHaveCount(26);
 await expect(page.getByRole('textbox', {name:'Поиск вещей'})).toHaveValue('LOCAL');
 await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(y - 100);
});
