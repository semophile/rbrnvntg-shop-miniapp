import { useEffect, useRef, useState } from 'react';
import type { Product, StoreResponse } from '../../shared/model.ts';
import { isPurchasable } from '../../shared/model.ts';
import { productLink } from '../../shared/links.ts';
import { api, errorText } from './api.ts';
import { getTelegramWebApp, openTelegramUrl, haptic } from './telegram.ts';
import { preparePurchase } from './purchase.ts';
import { t } from './i18n.ts';

export function useProductController({ slug, store }: { slug: string; store: StoreResponse }) {
    const [product, setProduct] = useState<Product | null>(null);
    const [error, setError] = useState(''), [attempt, setAttempt] = useState(0);
    const [selectedSize, selectSize] = useState(''), [busy, setBusy] = useState(false);
    const [draft, setDraft] = useState(''), [chatUrl, setChatUrl] = useState('');
    const [copyState, setCopyState] = useState(''), [shareError, setShareError] = useState('');
    const request = useRef<AbortController | null>(null);
    const generation = useRef(0);
    useEffect(() => {
        const abort = new AbortController(); generation.current++;
        request.current?.abort(); request.current = null;
        setError(''); setProduct(null); selectSize(''); setDraft(''); setChatUrl(''); setCopyState(''); setShareError(''); setBusy(false);
        api<Product>('/api/products/' + encodeURIComponent(slug), { signal: abort.signal }).then(p => {
            if (!abort.signal.aborted) setProduct(p);
        }).catch(e => { if (!abort.signal.aborted) setError(errorText(e)); });
        return () => { generation.current++; abort.abort(); request.current?.abort(); };
    }, [slug, attempt]);
    async function buy() {
        if (!product || !isPurchasable(product) || request.current) return;
        if (product.sizeOptions.length && !product.sizeOptions.includes(selectedSize)) { setError(t.chooseSize); return; }
        const abort = new AbortController(); request.current = abort;
        setBusy(true); setError(''); setDraft(''); setChatUrl(''); setCopyState('');
        try {
            const result = await preparePurchase(product, selectedSize, store, abort.signal);
            if (abort.signal.aborted) return;
            setProduct(result.product); setError(result.error);
            if (result.error) return;
            setDraft(result.draft); setChatUrl(result.chatUrl); haptic();
            if (getTelegramWebApp()) openTelegramUrl(result.chatUrl);
        } catch (e) { if (!abort.signal.aborted) setError(errorText(e)); }
        finally { if (request.current === abort) request.current = null; if (!abort.signal.aborted) setBusy(false); }
    }
    async function copy(text: string) {
        const version = generation.current;
        try { await navigator.clipboard.writeText(text); if (version === generation.current) setCopyState(t.copied); }
        catch { if (version === generation.current) setCopyState(t.copyFallback); }
    }
    async function share() {
        if (!product) return;
        const url = productLink(product, location.origin, store.botUsername), version = generation.current;
        try {
            if (navigator.share) await navigator.share({ title: product.title, url });
            else { await navigator.clipboard.writeText(url); if (version === generation.current) setShareError(t.copied); }
        } catch (e) { if (version === generation.current && !(e instanceof DOMException && e.name === 'AbortError')) setShareError(url); }
    }
    return { product, error, loading: !product && !error, retry: () => setAttempt(x => x + 1), selectedSize, selectSize, busy,
        revalidating: busy, purchaseState: busy ? 'revalidating' : draft ? 'ready' : 'idle', draft, chatUrl,
        dismissDraft: () => { setDraft(''); setChatUrl(''); setCopyState(''); }, copyState, shareError, buy, copy, share,
        sold: product?.status === 'SOLD', canBuy: !!product && isPurchasable(product) };
}
