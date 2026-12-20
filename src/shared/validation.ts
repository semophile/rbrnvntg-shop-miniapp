import { assertRecord, int, invalid, oneOf, str, uuid } from './errors.ts';
import type { ProductInput, StoreSettings } from './model.ts';
export function telegramContact(input: unknown, field = 'url') {
    const s = str(input, field, 180, 1);
    let u: URL;
    try {
        u = new URL(s);
    }
    catch {
        throw invalid(field);
    }
    const username = /^\/[A-Za-z0-9_]{5,32}$/.test(u.pathname);
    const privateReviewPost = field === 'reviewsUrl' && /^\/c\/[1-9]\d{0,15}\/[1-9]\d{0,15}$/.test(u.pathname);
    const publicReviewPost = field === 'reviewsUrl' && /^\/[A-Za-z0-9_]{5,32}\/[1-9]\d{0,15}$/.test(u.pathname);
    if (u.protocol !== 'https:' || u.hostname !== 't.me' || u.port || u.username || u.password || u.search || u.hash || (!username && !privateReviewPost && !publicReviewPost))
        throw invalid(field);
    return u.href;
}
export function productInput(input: unknown, create = false): ProductInput {
    const p = assertRecord(input);
    const slug = str(p.slug, 'slug', 50, 1);
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug))
        throw invalid('slug');
    if (!Array.isArray(p.sizeOptions) || p.sizeOptions.length > 12)
        throw invalid('sizeOptions');
    const sizeOptions = p.sizeOptions.map(x => str(x, 'sizeOptions', 40, 1));
    if (new Set(sizeOptions).size !== sizeOptions.length)
        throw invalid('sizeOptions');
    let images: ProductInput['images'];
    if (p.images !== undefined) {
        if (!Array.isArray(p.images) || p.images.length > 10)
            throw invalid('images');
        images = p.images.map((v) => { const x = assertRecord(v); return { id: uuid(x.id), alt: str(x.alt, 'alt', 200) }; });
        if (new Set(images.map(x => x.id)).size !== images.length)
            throw invalid('images');
    }
    return { id: create ? uuid(p.id) : undefined, slug, title: str(p.title, 'title', 160, 1), description: str(p.description, 'description', 4000),
        priceMinor: int(p.priceMinor, 'priceMinor', 0, 100000000), categoryId: p.categoryId == null ? null : uuid(p.categoryId, 'categoryId'),
        size: str(p.size, 'size', 100), sizeOptions, brand: str(p.brand, 'brand', 100), condition: str(p.condition, 'condition', 150),
        status: oneOf(p.status, ['IN_STOCK', 'SOLD'], 'status'), publication: oneOf(p.publication, ['DRAFT', 'PUBLISHED', 'ARCHIVED'], 'publication'),
        sortOrder: int(p.sortOrder, 'sortOrder', -100000, 100000), revision: create ? 0 : int(p.revision, 'revision'), images };
}
export function settingsInput(input: unknown): StoreSettings {
    const p = assertRecord(input);
    const template = str(p.purchaseTemplate, 'purchaseTemplate', 1500, 1);
    if (!template.includes('{title}') || !template.includes('{url}'))
        throw invalid('purchaseTemplate');
    return { storeTitle: str(p.storeTitle, 'storeTitle', 80, 1), description: str(p.description, 'description', 500),
        channelUrl: telegramContact(p.channelUrl, 'channelUrl'), reviewsUrl: telegramContact(p.reviewsUrl, 'reviewsUrl'),
        managerUrl: telegramContact(p.managerUrl, 'managerUrl'), purchaseTemplate: template, revision: int(p.revision, 'revision') };
}
