import type { Product, StoreResponse } from '../../shared/model.ts';
import { productLink, purchaseDraft, sellerLink } from '../../shared/links.ts';
import { api } from './api.ts';
import { t } from './i18n.ts';

/** Revalidate through the public API. Hidden products fail closed. */
export async function preparePurchase(product: Product, selectedSize: string, store: StoreResponse, signal: AbortSignal) {
    const fresh = await api<Product>('/api/products/' + encodeURIComponent(product.slug), { signal });
    if (fresh.status === 'SOLD') return { product: fresh, error: t.soldNote, draft: '', chatUrl: '' };
    if (fresh.priceMinor !== product.priceMinor) return { product: fresh, error: t.updatedPrice, draft: '', chatUrl: '' };
    if (fresh.sizeOptions.length && !fresh.sizeOptions.includes(selectedSize)) return { product: fresh, error: t.chooseSize, draft: '', chatUrl: '' };
    if (!store.settings.managerUrl || store.settings.managerUrl === 'https://t.me/your_store_support') return { product: fresh, error: 'Контакт продавца пока не настроен.', draft: '', chatUrl: '' };
    const draft = purchaseDraft(fresh, store.settings, productLink(fresh, location.origin, store.botUsername), selectedSize);
    return { product: fresh, error: '', draft, chatUrl: sellerLink(store.settings.managerUrl, draft) };
}
