import { useEffect, useRef, useState } from 'react';
import type { ProductList } from '../../shared/model.ts';
import { api, errorText } from './api.ts';

export type CatalogFilter = 'category' | 'size' | 'sort' | 'status' | 'q' | 'minPrice' | 'maxPrice';
export interface CatalogOptions {
    /** API dataset, independent of the URL or label of a storefront page. */
    view?: 'available' | 'catalog';
    params: URLSearchParams;
    onParamsChange: (params: URLSearchParams) => void;
    /** Optional session/history adapter. No routing or window scrolling is imposed. */
    restoration?: { pages: number; onLoaded: () => void; onPagesChange: (pages: number) => void };
}
export function useCatalogController({ view = 'available', params, onParamsChange, restoration }: CatalogOptions) {
    const normalized = new URLSearchParams();
    for (const name of ['q', 'category', 'size', 'sort', 'status', 'minPrice', 'maxPrice'] as const) {
        const value = params.get(name);
        if (value) normalized.set(name, value);
    }
    normalized.set('view', view);
    const key = normalized.toString();
    const [data, setData] = useState<ProductList | null>(null);
    const [error, setError] = useState('');
    const [loading, setLoading] = useState(true);
    const [query, setQuery] = useState(params.get('q') ?? '');
    const [refresh, setRefresh] = useState(0);
    const current = useRef({ onParamsChange, restoration });
    current.current = { onParamsChange, restoration };
    const generation = useRef(0);
    const moreRequest = useRef<AbortController | null>(null);
    const pagesLoaded = useRef(1);

    useEffect(() => {
        const abort = new AbortController();
        const version = ++generation.current;
        moreRequest.current?.abort();
        moreRequest.current = null;
        setError(''); setLoading(true); setData(null);
        const restore = current.current.restoration;
        const pages = Math.min(20, Math.max(1, restore?.pages || 1));
        async function load() {
            let result = await api<ProductList>('/api/products?' + key, { signal: abort.signal });
            let count = 1;
            for (; count < pages && result.nextCursor; count++) {
                const next = new URLSearchParams(key); next.set('cursor', result.nextCursor);
                const part = await api<ProductList>('/api/products?' + next, { signal: abort.signal });
                result = { products: [...result.products, ...part.products], nextCursor: part.nextCursor };
            }
            if (!abort.signal.aborted && generation.current === version) {
                pagesLoaded.current = count;
                setData(result);
                restore?.onLoaded();
            }
        }
        void load().catch(e => { if (!abort.signal.aborted) setError(errorText(e)); })
            .finally(() => { if (!abort.signal.aborted) setLoading(false); });
        return () => { abort.abort(); moreRequest.current?.abort(); generation.current++; };
    }, [key, refresh]);
    useEffect(() => { setQuery(new URLSearchParams(key).get('q') ?? ''); }, [key]);
    useEffect(() => {
        if (query === (new URLSearchParams(key).get('q') ?? '')) return;
        const timer = window.setTimeout(() => {
            const next = new URLSearchParams(key);
            if (query) next.set('q', query); else next.delete('q');
            current.current.onParamsChange(next);
        }, 300);
        return () => window.clearTimeout(timer);
    }, [key, query]);
    useEffect(() => {
        const refreshOnFocus = () => { if (document.visibilityState === 'visible') setRefresh(x => x + 1); };
        document.addEventListener('visibilitychange', refreshOnFocus);
        return () => document.removeEventListener('visibilitychange', refreshOnFocus);
    }, []);
    function setFilter(name: CatalogFilter, value: string) {
        const next = new URLSearchParams(key);
        if (value) next.set(name, value); else next.delete(name);
        if (name === 'q') setQuery(value);
        current.current.onParamsChange(next);
    }
    async function loadMore() {
        if (!data?.nextCursor || loading || moreRequest.current) return;
        const abort = new AbortController(); moreRequest.current = abort;
        const version = generation.current;
        setLoading(true); setError('');
        try {
            const next = new URLSearchParams(key); next.set('cursor', data.nextCursor);
            const page = await api<ProductList>('/api/products?' + next, { signal: abort.signal });
            if (abort.signal.aborted || generation.current !== version) return;
            setData({ products: [...data.products, ...page.products], nextCursor: page.nextCursor });
            current.current.restoration?.onPagesChange(++pagesLoaded.current);
        } catch (e) { if (!abort.signal.aborted) setError(errorText(e)); }
        finally {
            if (moreRequest.current === abort) moreRequest.current = null;
            if (!abort.signal.aborted && generation.current === version) setLoading(false);
        }
    }
    return { products: data?.products ?? [], data, loading, error, query, setQuery, filters: normalized,
        setFilter, loadMore, hasMore: !!data?.nextCursor, pagination: { nextCursor: data?.nextCursor ?? null },
        retry: () => setRefresh(x => x + 1), reset: () => current.current.onParamsChange(new URLSearchParams({ view })) };
}
