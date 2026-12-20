import React, { useEffect } from 'react';
import { parseLaunch } from '../../shared/links.ts';
import { useStore } from '../core/useStore.ts';
import { Link, navigate, useLocation } from '../core/navigation.tsx';
import { getTelegramWebApp, haptic, setTelegramColors } from '../core/telegram.ts';
import { CatalogScreen, ProductScreen } from './screens.tsx';
import { Reviews } from './Reviews.tsx';
import { Icon, Notice } from './ui.tsx';
import { resolvePage } from './routes.ts';
import { navigationItems, isNavigationActive } from './navigation.ts';
import { content } from './content.ts';
import './styles.css';
import { LaunchLoading } from './LaunchLoading.tsx';

export function App() {
    const url = useLocation(), { store: source, error, reload } = useStore();
    const store = source;
    const page = resolvePage(url), home = page.kind === 'catalog';
    useEffect(() => {
        document.documentElement.dataset.ui = 'storefront'; setTelegramColors('#000000');
        const launch = parseLaunch(location.search);
        if (location.pathname === '/') {
            if (launch.slug) navigate('/product/' + launch.slug, true);
            else if (launch.admin) navigate('/admin', true);
            else if ((launch.view === 'available' || launch.view === 'catalog') && !new URLSearchParams(location.search).has('view')) {
                const params = new URLSearchParams(location.search);
                params.set('view', launch.view);
                navigate('/?' + params, true);
            }
        }
        return () => { delete document.documentElement.dataset.ui; };
    }, []);
    useEffect(() => { document.title = content.name; }, [source]);
    useEffect(() => {
        const onPointerDown = (event: PointerEvent) => {
            const target = event.target instanceof Element ? event.target.closest('.product-card, .bottom-nav a, .purchase-panel button, .service-tile') : null;
            if (!target || target.getAttribute('aria-disabled') === 'true' || (target instanceof HTMLButtonElement && target.disabled)) return;
            haptic();
        };
        document.addEventListener('pointerdown', onPointerDown, { passive: true });
        return () => document.removeEventListener('pointerdown', onPointerDown);
    }, []);
    useEffect(() => {
        const app = getTelegramWebApp();
        const back = () => history.state?.storeNavigation ? history.back() : navigate('/');
        if (home) app?.BackButton?.hide(); else { app?.BackButton?.show(); app?.BackButton?.onClick(back); }
        return () => app?.BackButton?.offClick(back);
    }, [home]);
    return <div className="meow-app">
        <a className="skip-link" href="#main">К содержимому</a>
        {!home && <header className="meow-header"><Link className="wordmark" href="/"><img src="/brand/logo-silver.png" alt="rbrnvntg" width="2172" height="724"/></Link></header>}
        <main id="main">{page.kind === 'contacts' ? <Reviews store={store} error={error} retry={reload}/>
            : error ? <Notice message={error} retry={reload}/> : !store ? <LaunchLoading/>
            : page.kind === 'product' ? <ProductScreen key={page.slug} slug={page.slug} store={store}/>
            : page.kind === 'catalog' ? <CatalogScreen url={url} store={store}/>
            : <section className="empty-state"><h1>Страница не найдена</h1><Link href="/">В наличие</Link></section>}
        </main>
        <nav className="bottom-nav" aria-label="Основная навигация">{navigationItems.map(item => <Link key={item.href} href={item.href} aria-current={isNavigationActive(item.href, url) ? 'page' : undefined}><Icon name={item.icon} size={22}/><span>{item.label}</span></Link>)}</nav>
    </div>;
}




