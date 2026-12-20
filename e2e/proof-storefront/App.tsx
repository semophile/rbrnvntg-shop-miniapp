import React, { useEffect } from 'react';
import type { StoreResponse } from '../../src/shared/model.ts';
import { formatPrice } from '../../src/shared/model.ts';
import { parseLaunch } from '../../src/shared/links.ts';
import { Link, navigate, useLocation } from '../../src/client/core/navigation.tsx';
import { useStore } from '../../src/client/core/useStore.ts';
import { useCatalogController } from '../../src/client/core/useCatalogController.ts';
import { useProductController } from '../../src/client/core/useProductController.ts';
import { getTelegramWebApp, openTelegramUrl, setTelegramColors } from '../../src/client/core/telegram.ts';
import './styles.css';

function Collection({ store, url }: { store: StoreResponse; url: URL }) {
    const c = useCatalogController({ view: 'catalog', params: url.searchParams, onParamsChange: params => navigate('/collection?' + params, true) });
    return <section aria-label="Коллекция"><h1>Вещи на каждый день.</h1><p>Один список. Все детали.</p>
        <form onSubmit={e => { e.preventDefault(); c.setFilter('q', c.query); }}><label>Поиск<input value={c.query} onChange={e => c.setQuery(e.target.value)}/></label><button>Найти</button></form>
        <div className="proof-filters"><label>Категория<select value={c.filters.get('category') ?? ''} onChange={e => c.setFilter('category', e.target.value)}><option value="">Все категории</option>{store.categories.map(x => <option key={x.id} value={x.id}>{x.title}</option>)}</select></label>
            <label>Размер<input value={c.filters.get('size') ?? ''} onChange={e => c.setFilter('size', e.target.value)}/></label>
            <label>Статус<select value={c.filters.get('status') ?? ''} onChange={e => c.setFilter('status', e.target.value)}><option value="">Все вещи</option><option value="IN_STOCK">В наличии</option><option value="SOLD">Проданные</option></select></label>
            <label>Порядок<select value={c.filters.get('sort') ?? 'manual'} onChange={e => c.setFilter('sort', e.target.value)}><option value="manual">Выбор магазина</option><option value="price-asc">По цене</option><option value="newest">Новые</option></select></label><button onClick={c.reset}>Сбросить</button></div>
        {c.error && <p role="alert">{c.error}<button onClick={c.retry}>Повторить</button></p>}{c.loading && <p role="status">Загрузка…</p>}
        <ol className="proof-list">{c.products.map(p => <li key={p.id}><article><aside>{p.images[0] ? <img src={p.images[0].thumbnailUrl} alt={p.images[0].alt || p.title}/> : <span>Без фото</span>}</aside><div><p>{p.status === 'SOLD' ? 'SOLD' : 'В наличии'}</p><h2><Link href={'/product/' + p.slug}>{p.title}</Link></h2><p>{p.size || p.sizeOptions.join(' / ')}</p></div><strong>{formatPrice(p.priceMinor)}</strong></article></li>)}</ol>
        {!c.loading && !c.products.length && <p>Ничего не найдено</p>}{c.hasMore && <button disabled={c.loading} onClick={c.loadMore}>Ещё вещи</button>}
    </section>;
}
function Product({ slug, store }: { slug: string; store: StoreResponse }) {
    const c = useProductController({ slug, store });
    if (!c.product) return <p role={c.error ? 'alert' : 'status'}>{c.error || 'Загрузка…'}{c.error && <button onClick={c.retry}>Повторить</button>}</p>;
    const p = c.product;
    return <article className="proof-product"><section><p>{p.brand}</p><h1>{p.title}</h1><strong>{formatPrice(p.priceMinor)}</strong><p>{p.description}</p><p>{p.condition}</p><p>{p.size}</p>
        {p.sizeOptions.length > 0 && <label>Выбрать размер<select disabled={c.sold} value={c.selectedSize} onChange={e => c.selectSize(e.target.value)}><option value="">Выберите</option>{p.sizeOptions.map(s => <option key={s}>{s}</option>)}</select></label>}
        {c.sold ? <p>SOLD — покупка недоступна</p> : <button disabled={c.busy} onClick={c.buy}>{c.busy ? 'Проверяем…' : 'Хочу купить'}</button>}
        <button onClick={c.share}>Поделиться</button>{c.shareError && <p role="status">{c.shareError}</p>}{c.error && <p role="alert">{c.error}</p>}
        {c.draft && <section aria-label="Запрос продавцу"><textarea aria-label="Сообщение продавцу" readOnly value={c.draft}/><a href={c.chatUrl} onClick={e => { if (getTelegramWebApp()) { e.preventDefault(); openTelegramUrl(c.chatUrl); } }}>Открыть чат</a><button onClick={() => c.copy(c.draft)}>Скопировать</button><button onClick={c.dismissDraft}>Закрыть</button>{c.copyState && <p role="status">{c.copyState}</p>}</section>}
    </section><aside className="proof-photos">{p.images.length ? p.images.map(i => <img key={i.id} src={i.url} alt={i.alt || p.title}/>) : <p>Фотографий пока нет</p>}</aside></article>;
}
export function App() {
    const url = useLocation(), { store, error, reload } = useStore();
    useEffect(() => {
        document.documentElement.dataset.ui = 'proof'; setTelegramColors('#faf8f2');
        const launch = parseLaunch(location.search);
        if (location.pathname === '/' && launch.slug) navigate('/product/' + launch.slug, true);
        return () => { delete document.documentElement.dataset.ui; };
    }, []);
    const home = url.pathname === '/';
    useEffect(() => {
        const app = getTelegramWebApp(), back = () => navigate('/');
        if (home) app?.BackButton?.hide(); else { app?.BackButton?.show(); app?.BackButton?.onClick(back); }
        return () => app?.BackButton?.offClick(back);
    }, [home]);
    return <div className="proof"><a className="skip-link" href="#main">К содержимому</a><header><Link href="/">{store?.settings.storeTitle ?? 'SHOP / LAB'}</Link><nav aria-label="Верхнее меню"><Link href="/collection">Вещи</Link><Link href="/">Начало</Link></nav></header><main id="main">
        {error ? <p role="alert">{error}<button onClick={reload}>Повторить</button></p> : !store ? <p role="status">Загрузка…</p> : url.pathname.startsWith('/product/') ? <Product slug={url.pathname.slice(9)} store={store}/> : url.pathname === '/about' ? <section><h1>О нас</h1><p>Страница существует без пункта основного меню.</p></section> : <>{home && <section className="proof-intro"><p>THE EVERYDAY EDIT</p><h1>Меньше вещей.<br/>Больше возможностей.</h1><Link href="/about">История магазина</Link></section>}<Collection store={store} url={url}/></>}
    </main><footer><Link href="/admin">Управление</Link></footer></div>;
}
