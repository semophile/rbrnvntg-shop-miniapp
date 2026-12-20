import { invalid } from './errors.ts';
import { formatPrice, isPurchasable, type Product, type StoreSettings } from './model.ts';
import { telegramContact } from './validation.ts';
// Ported from Kittysells: keep stable 64-character Telegram launch parameters.
export function isValidMiniAppStartParam(value: string) { return /^[A-Za-z0-9_-]{1,64}$/.test(value); }
export function productLink(product: Pick<Product, 'slug'>, origin: string, botUsername = '') {
    const token = `p_${product.slug}`;
    if (botUsername && /^[A-Za-z0-9_]{5,32}$/.test(botUsername) && isValidMiniAppStartParam(token)) {
        const u = new URL(`https://t.me/${botUsername}`);
        u.searchParams.set('startapp', token);
        return u.href;
    }
    return new URL(`/product/${encodeURIComponent(product.slug)}`, origin).href;
}
export function purchaseDraft(p: Product, settings: StoreSettings, url: string, selectedSize = '') {
    if (!isPurchasable(p))
        throw invalid('status');
    if (p.sizeOptions.length && !p.sizeOptions.includes(selectedSize))
        throw invalid('size');
    const size = p.sizeOptions.length ? selectedSize : p.size;
    const values: Record<string, string> = { title: p.title, size, price: formatPrice(p.priceMinor), url };
    return settings.purchaseTemplate.split('\n').filter(line => size || !line.includes('{size}')).map(line => line.replace(/\{(title|size|price|url)\}/g, (_, k: string) => values[k])).join('\n');
}
export function sellerLink(managerUrl: string, text: string) {
    const u = new URL(telegramContact(managerUrl));
    u.search = `?text=${encodeURIComponent(text)}`;
    return u.href;
}
export function parseLaunch(search: string): {
    slug?: string;
    view?: 'home' | 'available' | 'catalog';
    admin?: boolean;
} {
    const p = new URLSearchParams(search);
    const token = p.get('tgWebAppStartParam') ?? p.get('startapp');
    if (token?.startsWith('p_') && isValidMiniAppStartParam(token))
        return { slug: token.slice(2) };
    if (token === 'admin')
        return { admin: true };
    return { view: token === 'catalog' || p.get('view') === 'catalog' ? 'catalog' : token === 'available' || p.get('view') === 'available' ? 'available' : 'home' };
}

