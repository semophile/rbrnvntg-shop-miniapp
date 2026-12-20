import { test, expect } from '@playwright/test';

test('MeowSHOP minimal home and pending contact links are usable on mobile', async ({ page }, info) => {
    await page.route('https://telegram.org/js/telegram-web-app.js', route => route.fulfill({ body: '' }));
    await page.route('**/api/store', route => route.fulfill({ json: { settings: {
        storeTitle: 'MeowSHOP', description: '', managerUrl: '', channelUrl: '', reviewsUrl: '', purchaseTemplate: '', revision: 0,
    }, categories: [], botUsername: '' } }));
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'MeowSHOP' })).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'Основная навигация' }).getByRole('link')).toHaveCount(3);
    await expect(page.getByRole('img', { name: 'Кошки смотрят в камеру' })).toHaveJSProperty('naturalWidth', 471);
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor)).toBe('rgb(50, 44, 43)');
    for (const width of [320, 390, 768]) {
        await page.setViewportSize({ width, height: 844 });
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
        const cta = await page.getByRole('main').getByRole('link', { name: 'Смотреть наличие' }).boundingBox();
        const nav = await page.getByRole('navigation', { name: 'Основная навигация' }).boundingBox();
        expect(cta!.y + cta!.height).toBeLessThan(nav!.y);
        await page.screenshot({ path: info.outputPath(`meow-home-${width}.png`), fullPage: true });
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole('navigation').getByRole('link', { name: 'Отзывы' }).click();
    await expect(page.locator('.service-row')).toHaveCount(3);
    await expect(page.locator('.service-row.is-disabled')).toHaveCount(3);
    await expect(page.getByRole('link', { name: /Открыть (отзывы|менеджер|канал)/ })).toHaveCount(0);
    await page.screenshot({ path: info.outputPath('meow-contacts-pending.png') });
});
