import { createHmac, randomUUID } from 'node:crypto';
import { expect, type APIRequestContext, type Page } from '@playwright/test';
export const TOKEN = '123456789:LOCAL_TEST_ONLY_NOT_A_TELEGRAM_TOKEN';
export function adminAuth() {
    const params = new URLSearchParams({ auth_date: String(Math.floor(Date.now() / 1000)), user: JSON.stringify({ id: 101, first_name: 'Test' }) });
    const data = [...params].sort(([a], [b]) => a.localeCompare(b)).map(([key, value]) => `${key}=${value}`).join('\n');
    const secret = createHmac('sha256', 'WebAppData').update(TOKEN).digest();
    params.set('hash', createHmac('sha256', secret).update(data).digest('hex'));
    return `tma ${params}`;
}
export async function configureStore(request: APIRequestContext) {
    const response = await request.get('/api/store');
    const store = await response.json();
    const saved = await request.put('/api/admin/settings', { headers: { authorization: adminAuth() }, data: { ...store.settings, storeTitle: 'rbrnvntg', managerUrl: 'https://t.me/test_store_manager', channelUrl: 'https://t.me/test_store_channel', reviewsUrl: 'https://t.me/test_store_reviews' } });
    expect(saved.ok(), await saved.text()).toBeTruthy();
}
export async function seedProduct(request: APIRequestContext, slug: string, extra: Record<string, unknown> = {}) {
    const response = await request.post('/api/admin/products', { headers: { authorization: adminAuth() }, data: {
        id: randomUUID(), slug, title: slug, description: 'Тестовый товар', priceMinor: 120000, categoryId: null, size: 'M', sizeOptions: [], brand: '', condition: '', status: 'IN_STOCK', publication: 'PUBLISHED', sortOrder: 0, revision: 0, images: [], ...extra,
    } });
    expect(response.status(), await response.text()).toBe(201);
    return response.json();
}
export async function installTelegram(page: Page) {
    await page.route('https://telegram.org/js/telegram-web-app.js', route => route.fulfill({ contentType: 'application/javascript', body: '' }));
    await page.addInitScript(initData => {
        const noop = () => undefined;
        const calls: string[] = [];
        Object.assign(window, { __telegramCalls: calls, Telegram: { WebApp: {
            initData, version: '9.0', platform: 'tdesktop', colorScheme: 'dark', themeParams: {},
            BackButton: { show: noop, hide: noop, onClick: noop, offClick: noop },
            ready: () => calls.push('ready'), expand: noop, isVersionAtLeast: () => true,
            setHeaderColor: (c: string) => calls.push(c), setBackgroundColor: noop, setBottomBarColor: noop,
            openTelegramLink: (url: string) => calls.push(url), onEvent: noop, offEvent: noop,
        } } });
    }, adminAuth().slice(4));
}
