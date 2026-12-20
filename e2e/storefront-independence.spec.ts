import { test, expect } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { adminAuth, configureStore, installTelegram, seedProduct } from './support.ts';

test('independent JSX: pages, top navigation, search, filters and cursor pagination', async ({ page, request }, info) => {
    await configureStore(request);
    const categoryId = randomUUID();
    const category = await request.post('/api/admin/categories', { headers: { authorization: adminAuth() }, data: { id: categoryId, title: 'Proof ' + info.project.name, sortOrder: 0 } });
    expect(category.status()).toBe(201);
    const prefix = 'proof-' + info.project.name;
    for (let i = 0; i < 28; i++) await seedProduct(request, `${prefix}-${i}`, { title: `Proof coat ${String(i).padStart(2, '0')}`, categoryId, sortOrder: i, status: i === 27 ? 'SOLD' : 'IN_STOCK' });
    await page.goto('/about');
    await expect(page.getByRole('heading', { name: 'О нас' })).toBeVisible();
    await expect(page.getByRole('navigation').getByRole('link', { name: 'О нас' })).toHaveCount(0);
    await expect(page.getByRole('navigation', { name: 'Основная навигация' })).toHaveCount(0);
    await page.getByRole('link', { name: 'Вещи', exact: true }).click();
    await page.getByRole('combobox', { name: 'Категория', exact: true }).selectOption(categoryId);
    await expect(page.locator('.proof-list li')).toHaveCount(24);
    await page.getByRole('button', { name: 'Ещё вещи' }).click();
    await expect(page.locator('.proof-list li')).toHaveCount(28);
    await page.getByLabel('Поиск', { exact: true }).fill('Proof coat 01');
    await expect(page.locator('.proof-list li')).toHaveCount(1);
    await page.getByLabel('Поиск', { exact: true }).fill('');
    await expect(page.locator('.proof-list li')).toHaveCount(24);
    await page.getByLabel('Размер', { exact: true }).fill('XS');
    await expect(page.getByText('Ничего не найдено')).toBeVisible();
    await page.getByLabel('Размер', { exact: true }).fill('');
    await page.getByRole('combobox', { name: 'Статус', exact: true }).selectOption('SOLD');
    await expect(page.locator('.proof-list li')).toHaveCount(1);
    await page.getByRole('link', { name: 'Proof coat 27' }).click();
    await expect(page.getByText('SOLD — покупка недоступна')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Хочу купить' })).toHaveCount(0);
    await page.goto('/');
    await expect(page.getByRole('heading', { name: /Меньше вещей/ })).toBeVisible();
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).colorScheme)).toBe('light');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: info.outputPath('proof-home.png'), fullPage: true });
});

test('same product controller: sizes, changed price, removed size, SOLD and hidden detail', async ({ page, request }, info) => {
    await configureStore(request);
    let product = await seedProduct(request, 'purchase-' + info.project.name, { title: 'Purchase proof', size: '', sizeOptions: ['M', 'L'] });
    const update = async (change: Record<string, unknown>) => {
        const r = await request.put('/api/admin/products/' + product.id, { headers: { authorization: adminAuth() }, data: { ...product, ...change } });
        expect(r.ok(), await r.text()).toBeTruthy(); product = await r.json();
    };
    await page.goto('/product/' + product.slug);
    await page.getByRole('button', { name: 'Хочу купить' }).click();
    await expect(page.getByRole('alert')).toContainText('Выберите размер');
    await page.getByLabel('Выбрать размер').selectOption('M');
    await update({ priceMinor: 150000 });
    await page.getByRole('button', { name: 'Хочу купить' }).click();
    await expect(page.getByRole('alert')).toContainText('Цена изменилась');
    await expect(page.getByLabel('Сообщение продавцу')).toHaveCount(0);
    await page.getByRole('button', { name: 'Хочу купить' }).click();
    await expect(page.getByLabel('Сообщение продавцу')).toHaveValue(/Размер: M/);
    await expect(page.getByRole('link', { name: 'Открыть чат' })).toHaveAttribute('href', /^https:\/\/t.me\/test_store_manager\?text=/);
    await page.getByRole('button', { name: 'Закрыть', exact: true }).click();
    await update({ sizeOptions: ['XL'] });
    await page.getByRole('button', { name: 'Хочу купить' }).click();
    await expect(page.getByRole('alert')).toContainText('Выберите размер');
    await expect(page.getByLabel('Сообщение продавцу')).toHaveCount(0);
    await page.getByLabel('Выбрать размер').selectOption('XL');
    await update({ status: 'SOLD' });
    await page.getByRole('button', { name: 'Хочу купить' }).click();
    await expect(page.getByText('SOLD — покупка недоступна')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Хочу купить' })).toHaveCount(0);
    await update({ status: 'IN_STOCK' });
    await page.reload();
    await page.getByLabel('Выбрать размер').selectOption('XL');
    await update({ publication: 'DRAFT' });
    await page.getByRole('button', { name: 'Хочу купить' }).click();
    await expect(page.getByRole('alert')).toBeVisible();
    await expect(page.getByLabel('Сообщение продавцу')).toHaveCount(0);
    await page.reload();
    await expect(page.getByRole('alert')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Purchase proof' })).toHaveCount(0);
});

test('Telegram launch, purchase and admin preview work without original storefront or styles', async ({ page, request }, info) => {
    await configureStore(request);
    const product = await seedProduct(request, 'telegram-' + info.project.name, { title: 'Telegram proof' });
    await installTelegram(page);
    const loaded: string[] = [];
    page.on('request', r => loaded.push(r.url()));
    await page.goto('/?startapp=p_' + product.slug);
    await expect(page.getByRole('heading', { name: 'Telegram proof' })).toBeVisible();
    await page.getByRole('button', { name: 'Хочу купить' }).click();
    await expect(page.getByLabel('Сообщение продавцу')).toBeVisible();
    const calls = await page.evaluate(() => (window as unknown as { __telegramCalls: string[] }).__telegramCalls);
    expect(calls).toContain('ready'); expect(calls).toContain('#faf8f2');
    expect(calls.some(url => url.startsWith('https://t.me/test_store_manager?text='))).toBe(true);
    await page.getByRole('link', { name: 'Управление', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Управление' })).toBeVisible();
    await page.getByPlaceholder('Поиск вещей').fill('Telegram proof');
    await page.getByRole('button', { name: 'Редактировать Telegram proof' }).first().click();
    await page.getByRole('textbox', { name: 'Название', exact: true }).fill('Unsaved preview');
    await page.getByRole('button', { name: 'Предпросмотр', exact: true }).click();
    await expect(page.getByRole('dialog').getByRole('heading', { name: 'Unsaved preview' })).toBeVisible();
    await expect(page.getByRole('dialog').getByRole('button', { name: /купить/i })).toHaveCount(0);
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).colorScheme)).toBe('dark');
    expect(loaded.some(url => /\/src\/client\/storefront\//.test(url))).toBe(false);
    await page.screenshot({ path: info.outputPath('independent-admin-preview.png'), fullPage: true });
    await page.getByRole('dialog').getByRole('button', { name: 'Закрыть', exact: true }).click();
    await page.getByRole('button', { name: 'Сохранить', exact: true }).click();
    await expect.poll(async () => (await (await request.get('/api/products/' + product.slug)).json()).title).toBe('Unsaved preview');
});

test('catalog retry and changing filters while pagination is in flight never append stale products', async ({ page, request }, info) => {
    await configureStore(request);
    let fail = true;
    await page.route('**/api/products?**', async route => {
        const url = new URL(route.request().url());
        if (fail) { await route.fulfill({ status: 503, json: { error: { message: 'Retry proof' } } }); return; }
        if (url.searchParams.has('cursor')) { await new Promise(r => setTimeout(r, 600)); await route.fulfill({ json: { products: [{ id: 'stale', slug: 'stale', title: 'Stale result', images: [], sizeOptions: [], priceMinor: 1 }], nextCursor: null } }); return; }
        const filtered = !!url.searchParams.get('q');
        await route.fulfill({ json: { products: [{ id: 'one', slug: 'one', title: filtered ? 'Filtered result' : 'Initial result', images: [], sizeOptions: [], priceMinor: 1 }], nextCursor: filtered ? null : 'cursor' } });
    });
    await page.goto('/collection');
    await expect(page.getByRole('alert')).toContainText('Retry proof');
    fail = false;
    await page.getByRole('button', { name: 'Повторить' }).click();
    await expect(page.getByRole('link', { name: 'Initial result' })).toBeVisible();
    await page.getByRole('button', { name: 'Ещё вещи' }).click();
    await page.getByLabel('Поиск', { exact: true }).fill('new');
    await expect(page.getByRole('link', { name: 'Filtered result' })).toBeVisible();
    await page.waitForTimeout(700);
    await expect(page.getByRole('link', { name: 'Stale result' })).toHaveCount(0);
    await page.screenshot({ path: info.outputPath('filtered.png') });
});

test('purchase network failure, manual copy fallback and sharing keep the product usable', async ({ page, request }, info) => {
    await configureStore(request);
    const p = await seedProduct(request, 'fallback-' + info.project.name, { title: 'Fallback proof' });
    await page.goto('/product/' + p.slug);
    await expect(page.getByRole('heading', { name: 'Fallback proof' })).toBeVisible();
    await page.route('**/api/products/' + p.slug, route => route.fulfill({ status: 503, json: { error: { message: 'Temporary failure' } } }));
    await page.getByRole('button', { name: 'Хочу купить' }).click();
    await expect(page.getByRole('alert')).toContainText('Temporary failure');
    await expect(page.getByLabel('Сообщение продавцу')).toHaveCount(0);
    await page.unroute('**/api/products/' + p.slug);
    await page.getByRole('button', { name: 'Хочу купить' }).click();
    await expect(page.getByLabel('Сообщение продавцу')).toHaveValue(/Fallback proof/);
    await page.evaluate(() => {
        Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async () => { throw new Error('denied'); } } });
        Object.defineProperty(navigator, 'share', { configurable: true, value: undefined });
    });
    await page.getByRole('button', { name: 'Скопировать', exact: true }).click();
    await expect(page.getByRole('status')).toContainText('скопируйте текст вручную');
    await page.getByRole('button', { name: 'Поделиться', exact: true }).click();
    await expect(page.getByRole('status').filter({ hasText: '/product/' })).toContainText(p.slug);
    await expect(page.getByRole('button', { name: 'Хочу купить' })).toBeEnabled();
});
