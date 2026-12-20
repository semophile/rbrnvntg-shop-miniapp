/** Menu entries are presentation owned. They do not register pages. */
export const navigationItems = [
    { href: '/?view=available', label: 'Наличие', icon: 'bag' },
    { href: '/reviews', label: 'Отзывы', icon: 'message' },
] as const;

export function isNavigationActive(href: string, current: URL) {
    const target = new URL(href, current.origin);
    if (target.pathname !== current.pathname) return target.pathname === '/reviews' && current.pathname === '/contact';
    if (target.pathname === '/' && !target.searchParams.has('view')) {
        return !['available', 'catalog'].includes(current.searchParams.get('view') ?? '');
    }
    if (target.searchParams.get('view') === 'available' && !current.searchParams.has('view')) return true;
    return [...target.searchParams].every(([key, value]) => current.searchParams.get(key) === value);
}

