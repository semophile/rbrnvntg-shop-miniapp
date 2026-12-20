import { configureStore } from './support.ts';
import { test, expect } from '@playwright/test';
import type { APIRequestContext, Page } from '@playwright/test';
import { createHmac } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import path from 'node:path';

const TOKEN = '123456789:LOCAL_TEST_ONLY_NOT_A_TELEGRAM_TOKEN';
const png = Buffer.from('89504e470d0a1a0a000000000000000000000000000000000000000000000000', 'hex');
const adminAuth = () => {
  const params = new URLSearchParams({ auth_date: String(Math.floor(Date.now() / 1000)), user: JSON.stringify({ id: 101, first_name: 'Release' }) });
  const data = [...params].sort(([a], [b]) => a.localeCompare(b)).map(([key, value]) => `${key}=${value}`).join('\n');
  const secret = createHmac('sha256', 'WebAppData').update(TOKEN).digest();
  params.set('hash', createHmac('sha256', secret).update(data).digest('hex'));
  return `tma ${params.toString()}`;
};

const product = (id: string, slug: string, title: string, status: 'IN_STOCK' | 'SOLD', publication: 'PUBLISHED' | 'DRAFT') => ({
  id, slug, title, description: 'Тестовая вещь для локальной приёмки.', priceMinor: status === 'SOLD' ? 550000 : 790000,
  categoryId: null, size: status === 'SOLD' ? 'S' : 'M', sizeOptions: [], brand: '', condition: 'Отличное', status, publication, sortOrder: 0, revision: 0, images: [],
});

async function seed(request: APIRequestContext) {
  await configureStore(request);
  const authorization = adminAuth();
  const rows = [
    product('11111111-1111-4111-8111-111111111111', 'release-coat', 'Дублёнка винтажная', 'IN_STOCK', 'PUBLISHED'),
    product('22222222-2222-4222-8222-222222222222', 'release-dress', 'Платье винтажное', 'SOLD', 'PUBLISHED'),
    product('33333333-3333-4333-8333-333333333333', 'release-draft', 'Черновик вещи', 'IN_STOCK', 'DRAFT'),
  ];
  for (const row of rows) {
    const response = await request.post('/api/admin/products', { headers: { authorization }, data: row });
    expect(response.status(), await response.text()).toBe(201);
  }
  const photoRow = product('44444444-4444-4444-8444-444444444444', 'release-photo-flow', 'Фото для сквозного цикла', 'IN_STOCK', 'DRAFT');
  const createdResponse = await request.post('/api/admin/products', { headers: { authorization }, data: photoRow });
  expect(createdResponse.status(), await createdResponse.text()).toBe(201);
  const created = await createdResponse.json() as Record<string, unknown> & { id: string; revision: number; images: Array<{ id: string; alt: string }> };
  const prepare = await request.post('/api/admin/uploads/prepare', { headers: { authorization }, data: { productId: photoRow.id, mime: 'image/png', size: png.length } });
  expect(prepare.status(), await prepare.text()).toBe(201);
  const upload = await prepare.json() as { intentId: string; endpoint: string };
  const body = await request.put(upload.endpoint, { headers: { authorization, 'content-type': 'image/png' }, data: png });
  expect(body.ok(), await body.text()).toBeTruthy();
  const completeResponse = await request.post('/api/admin/uploads/complete', { headers: { authorization }, data: { intentId: upload.intentId } });
  expect(completeResponse.ok(), await completeResponse.text()).toBeTruthy();
  const withPhoto = await completeResponse.json() as typeof created;
  const publishedResponse = await request.put(`/api/admin/products/${photoRow.id}`, { headers: { authorization }, data: { ...withPhoto, publication: 'PUBLISHED', revision: withPhoto.revision, images: withPhoto.images.map(image => ({ id: image.id, alt: image.alt })) } });
  expect(publishedResponse.ok(), await publishedResponse.text()).toBeTruthy();
  const publicPhoto = await request.get('/api/products/release-photo-flow');
  expect(publicPhoto.ok(), await publicPhoto.text()).toBeTruthy();
  const publicPhotoData = await publicPhoto.json() as { images: unknown[] };
  expect(publicPhotoData.images).toHaveLength(1);
  const photoProduct = await publishedResponse.json() as { revision: number };
  const soldResponse = await request.put(`/api/admin/products/${photoRow.id}/status`, { headers: { authorization }, data: { status: 'SOLD', revision: photoProduct.revision } });
  expect(soldResponse.ok(), await soldResponse.text()).toBeTruthy();
  const soldList = await request.get('/api/products?view=catalog');
  expect((await soldList.json() as { products: Array<{ slug: string; images: unknown[] }> }).products.find(item => item.slug === photoRow.slug)?.images).toHaveLength(1);
  const soldProduct = await soldResponse.json() as { revision: number };
  const restored = await request.put(`/api/admin/products/${photoRow.id}/status`, { headers: { authorization }, data: { status: 'IN_STOCK', revision: soldProduct.revision } });
  expect(restored.ok(), await restored.text()).toBeTruthy();
}

async function installTelegram(page: Page) {
  const initData = adminAuth().slice(4);
  await page.addInitScript(({ initData: value }) => {
    const noop = () => undefined;
    const button = () => ({ setText: () => button(), show: () => button(), hide: () => button(), enable: () => button(), disable: () => button(), showProgress: () => button(), hideProgress: () => button(), onClick: () => button(), offClick: () => button() });
    window.Telegram = { WebApp: {
      initData: value, version: '9.0', platform: 'tdesktop', colorScheme: 'light', themeParams: {}, BackButton: { show: noop, hide: noop, onClick: noop, offClick: noop }, MainButton: button(), ready: noop, expand: noop,
      close: noop, isVersionAtLeast: () => true, setHeaderColor: noop, setBackgroundColor: noop, setBottomBarColor: noop, openTelegramLink: noop, openLink: noop, onEvent: noop, offEvent: noop,
      showAlert: noop, showConfirm: noop,
    } };
  }, { initData });
}

test('release UI screens and purchase fallback are real built app', async ({ page, request }) => {
  await seed(request);
  const output = path.resolve('artifacts/release-qa/screenshots');
  const finalOutput = path.resolve('artifacts/rbrnvntg/final');
  mkdirSync(output, { recursive: true });
  mkdirSync(finalOutput, { recursive: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route('https://telegram.org/js/telegram-web-app.js', route => route.abort());
  await installTelegram(page);

  await page.goto('/');
  await expect(page.locator('.catalog-logo')).toBeVisible();
  await expect(page.locator('.bottom-nav a')).toHaveCount(2);

  await page.screenshot({ path: path.join(output, '01-home-390.png'), fullPage: true });
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: path.join(finalOutput, 'home-390.png') });

  await page.goto('/?view=available');
  await expect(page.getByRole('heading', { name: 'Наличие' })).toBeVisible();
  await expect(page.getByRole('link', { name: /Дублёнка винтажная/ })).toBeVisible();
  await expect(page.getByRole('link', { name: /Платье винтажное/ })).toHaveCount(0);
  await page.screenshot({ path: path.join(output, '02-available-390.png'), fullPage: true });
  await page.screenshot({ path: path.join(finalOutput, 'available-390.png') });

  await page.goto('/?view=catalog');
  await expect(page.getByRole('link', { name: /Платье винтажное/ })).toBeVisible();
  await expect(page.locator('.badge.sold').first()).toBeVisible();
  await page.screenshot({ path: path.join(output, '03-catalog-390.png'), fullPage: true });

  await page.goto('/product/release-coat');
  await expect(page.getByRole('heading', { name: 'Дублёнка винтажная' })).toBeVisible();
  await page.screenshot({ path: path.join(output, '04-detail-390.png'), fullPage: true });
  await page.setViewportSize({ width: 390, height: 1100 });
  await page.screenshot({ path: path.join(finalOutput, 'product-390.png') });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('button', { name: 'Купить' }).click();
  await expect(page.locator('dialog textarea')).toHaveValue(/Дублёнка винтажная/);
  await expect(page.locator('dialog a[href^="https://t.me/test_store_manager?text="]')).toBeVisible();
  await page.keyboard.press('Escape');

  await page.goto('/product/release-dress');
  await expect(page.locator('.sold-banner').first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'Купить' })).toHaveCount(0);
  await page.screenshot({ path: path.join(output, '05-sold-detail-390.png'), fullPage: true });

  await page.goto('/reviews');
  await expect(page.locator('.service-tile')).toHaveCount(3);
  await expect(page.getByRole('link', { name: 'Открыть отзывы' })).toHaveAttribute('href', 'https://t.me/test_store_reviews');
  await expect(page.getByRole('link', { name: 'Открыть менеджер' })).toHaveAttribute('href', 'https://t.me/test_store_manager');
  await expect(page.getByRole('link', { name: 'Открыть канал' })).toHaveAttribute('href', 'https://t.me/test_store_channel');
  await page.screenshot({ path: path.join(output, '06-contact-390.png'), fullPage: true });
  await page.screenshot({ path: path.join(finalOutput, 'reviews-390.png') });

  await page.goto('/admin');
  await expect(page.getByRole('heading', { name: 'Управление' })).toBeVisible();
  await expect(page.getByText('Дублёнка винтажная')).toBeVisible();
  await page.screenshot({ path: path.join(output, '07-admin-list-390.png'), fullPage: true });
  await page.getByRole('button', { name: /Редактировать Дублёнка винтажная/ }).click();
  await expect(page.getByRole('heading', { name: 'Редактировать' })).toBeVisible();
  await page.screenshot({ path: path.join(output, '08-admin-editor-390.png'), fullPage: true });

  for (const width of [320, 360, 375, 430]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto('/');
    await expect(page.locator('.catalog-logo')).toBeVisible();
    await page.screenshot({ path: path.join(output, `home-${width}.png`), fullPage: true });
  }
  for (const width of [360, 430]) {
    await page.setViewportSize({ width, height: 844 });
    for (const [name, url] of [['available', '/?view=available'], ['product', '/product/release-coat'], ['reviews', '/reviews']]) {
      await page.goto(url);
      await expect(page.locator('.bottom-nav')).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} at ${width}px overflows`).toBe(true);
      await page.screenshot({ path: path.join(output, `${name}-${width}.png`) });
    }
  }
});

