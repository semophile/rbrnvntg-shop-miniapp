import React, { useEffect, useState } from 'react';
const eventName = 'store:navigate';
export function navigate(path: string, replace = false) {
    const url = new URL(path, location.origin);
    if (url.origin !== location.origin)
        throw new Error('Internal navigation only');
    if (!replace)
        history.replaceState({ ...history.state, scrollY: scrollY }, '', location.href);
    (replace ? history.replaceState : history.pushState).call(history, replace ? history.state : { storeNavigation: true, scrollY: 0 }, '', url);
    window.dispatchEvent(new Event(eventName));
    if (!replace)
        window.scrollTo(0, 0);
}
export function useLocation() { const [current, setCurrent] = useState(location.pathname + location.search); useEffect(() => { history.scrollRestoration = 'manual'; const update = () => setCurrent(location.pathname + location.search); const pop = () => { update(); requestAnimationFrame(() => window.scrollTo(0, history.state?.scrollY ?? 0)); }; window.addEventListener(eventName, update); window.addEventListener('popstate', pop); return () => { window.removeEventListener(eventName, update); window.removeEventListener('popstate', pop); }; }, []); return new URL(current, location.origin); }
export function Link({ href, children, className = '', ...rest }: React.AnchorHTMLAttributes<HTMLAnchorElement> & {
    href: string;
}) { return <a {...rest} href={href} className={className} onClick={e => { if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey)
    return; e.preventDefault(); navigate(href); }}>{children}</a>; }
