/** Page resolution is independent of navigation.ts. Keep public product links stable. */
export function resolvePage(url: URL) {
    if (url.pathname.startsWith('/product/')) return { kind: 'product' as const, slug: url.pathname.slice(9) };
    if (url.pathname === '/reviews' || url.pathname === '/contact') return { kind: 'contacts' as const };
    if (url.pathname === '/') {
        const view = url.searchParams.get('view');
        if (view === 'available' || view === 'catalog') return { kind: 'catalog' as const, view };
        return { kind: 'catalog' as const, view: 'available' as const };
    }
    return { kind: 'not-found' as const };
}

