import React, { useEffect, useRef, useState } from 'react';
import type { StoreResponse } from '../../shared/model.ts';
import { formatPrice } from '../../shared/model.ts';
import { useCatalogController } from '../core/useCatalogController.ts';
import { useProductController } from '../core/useProductController.ts';
import { Link, navigate } from '../core/navigation.tsx';
import { getTelegramWebApp, openTelegramUrl } from '../core/telegram.ts';
import { Gallery } from './gallery.tsx';
import { Badge, Icon, Loading, Modal, Notice, Picture } from './ui.tsx';
import { LaunchLoading } from './LaunchLoading.tsx';

export function CatalogScreen({ url, store }: { url: URL; store: StoreResponse }) {
    const params = new URLSearchParams(url.search);
    const view = params.get('view') === 'catalog' ? 'catalog' : 'available';
    params.set('view', view);
    if (!params.has('sort')) params.set('sort', 'newest');
    const key = params.toString(), saved = history.state?.catalogKey === key ? history.state : null;
    const c = useCatalogController({ view, params, onParamsChange: next => {
        history.replaceState({ ...history.state, catalogPages: 1, catalogKey: next.toString(), scrollY: 0 }, ''); navigate('/?' + next, true);
    }, restoration: { pages: Number(saved?.catalogPages) || 1,
        onLoaded: () => requestAnimationFrame(() => requestAnimationFrame(() => window.scrollTo(0, Number(saved?.scrollY) || 0))),
        onPagesChange: pages => history.replaceState({ ...history.state, catalogKey: key, catalogPages: pages }, ''),
    } });
    const [filterOpen, setFilterOpen] = useState(false);
    const initialLoad = useRef(true);
    useEffect(() => { if (c.data || c.error) initialLoad.current = false; }, [c.data, c.error]);
    const [sortOpen, setSortOpen] = useState(false);
    const [categoryOpen, setCategoryOpen] = useState(false);
    const categoryRef = useRef<HTMLDivElement>(null);
    const [draft, setDraft] = useState({ minPrice: params.get('minPrice') ?? '', maxPrice: params.get('maxPrice') ?? '' });
    useEffect(() => { setDraft({ minPrice: new URLSearchParams(url.search).get('minPrice') ?? '', maxPrice: new URLSearchParams(url.search).get('maxPrice') ?? '' }); }, [url.search]);
    const [filterError, setFilterError] = useState('');
    const categories = store.categories;
    const selectedCategory = categories.find(x => x.id === params.get('category'))?.title ?? 'Все товары';
    const activeFilter = !!(params.get('minPrice') || params.get('maxPrice'));
    const hasFilters = !!(params.get('category') || activeFilter || params.get('status'));
    useEffect(() => {
        if (!categoryOpen) return;
        const closeOutside = (event: PointerEvent) => { if (!categoryRef.current?.contains(event.target as Node)) setCategoryOpen(false); };
        const closeOnEscape = (event: KeyboardEvent) => { if (event.key === 'Escape') setCategoryOpen(false); };
        document.addEventListener('pointerdown', closeOutside);
        document.addEventListener('keydown', closeOnEscape);
        return () => { document.removeEventListener('pointerdown', closeOutside); document.removeEventListener('keydown', closeOnEscape); };
    }, [categoryOpen]);
    const openFilter = () => { setDraft({ minPrice: params.get('minPrice') ?? '', maxPrice: params.get('maxPrice') ?? '' }); setFilterError(''); setCategoryOpen(false); setSortOpen(false); setFilterOpen(true); };
    const applyFilter = (values: typeof draft) => {
        if (['minPrice', 'maxPrice'].some(name => { const value = values[name as 'minPrice' | 'maxPrice']; return value !== '' && !/^\d{1,8}$/.test(value); })) { setFilterError('Укажите цену целым числом в рублях'); return; }
        if (values.minPrice && values.maxPrice && Number(values.minPrice) > Number(values.maxPrice)) { setFilterError('Минимальная цена больше максимальной'); return; }
        const next = new URLSearchParams(params);
        for (const name of ['minPrice', 'maxPrice'] as const) { if (values[name]) next.set(name, values[name]); else next.delete(name); }
        next.delete('cursor'); setFilterOpen(false); navigate('/?' + next, true);
    };
    const sortOptions = [['manual', 'Порядок магазина'], ['newest', 'Сначала новые'], ['oldest', 'Сначала старые'], ['price-asc', 'Цена: по возрастанию'], ['price-desc', 'Цена: по убыванию']];
    return <section className="collection-page"><div className="collection-heading"><img className="catalog-logo" src="/brand/logo-silver.png" alt="rbrnvntg" width="2172" height="724"/><h1>{view === 'catalog' ? 'Каталог' : 'Наличие'}</h1></div>
        <div className="catalog-controls"><form className="search" onSubmit={e => { e.preventDefault(); c.setFilter('q', c.query); }}><Icon name="search" size={18}/><input aria-label="Поиск вещей" placeholder="Поиск..." value={c.query} maxLength={100} onChange={e => c.setQuery(e.target.value)}/></form>
            <button type="button" className={`catalog-control${activeFilter ? ' is-active' : ''}`} aria-label="Фильтры" aria-pressed={activeFilter} onClick={openFilter}><Icon name="settings" size={20}/></button>
            <div className="sort-wrap"><button type="button" className="catalog-control" aria-label="Сортировка" aria-expanded={sortOpen} onClick={() => { setCategoryOpen(false); setSortOpen(x => !x); }}><Icon name="sort" size={20}/></button>{sortOpen && <div className="sort-menu" role="menu">{sortOptions.map(([value, label]) => <button key={value} type="button" role="menuitemradio" aria-checked={(params.get('sort') ?? 'newest') === value} onClick={() => { c.setFilter('sort', value); setSortOpen(false); }}>{label}{(params.get('sort') ?? 'newest') === value && <Icon name="check" size={16}/>}</button>)}</div>}</div>
        </div>
        <div className="catalog-category" ref={categoryRef}>
            <span className="filter-label">Категория</span>
            <button type="button" className="category-select" aria-label={`Категория: ${selectedCategory}`} aria-expanded={categoryOpen} aria-controls={categoryOpen ? 'catalog-category-options' : undefined} onClick={() => { setSortOpen(false); setCategoryOpen(x => !x); }}>{selectedCategory}<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="m5 9 7 7 7-7"/></svg></button>
            {categoryOpen && <div id="catalog-category-options" className="category-options" role="group" aria-label="Категории товаров"><button type="button" aria-pressed={!params.get('category')} onClick={() => { c.setFilter('category', ''); setCategoryOpen(false); }}>Все товары{!params.get('category') && <Icon name="check" size={17}/>}</button>{categories.map(x => <button type="button" key={x.id} aria-pressed={params.get('category') === x.id} onClick={() => { c.setFilter('category', x.id); setCategoryOpen(false); }}>{x.title}{params.get('category') === x.id && <Icon name="check" size={17}/>}</button>)}</div>}
        </div>
        {activeFilter && <button type="button" className="active-price-filter" aria-label="Изменить фильтр цены" onClick={openFilter}>{params.get('minPrice') ? `От ${params.get('minPrice')} ₽` : ''}{params.get('minPrice') && params.get('maxPrice') ? ' · ' : ''}{params.get('maxPrice') ? `До ${params.get('maxPrice')} ₽` : ''}<Icon name="settings" size={14}/></button>}
        {filterOpen && <Modal title="Фильтры" onClose={() => setFilterOpen(false)}><div className="catalog-filter"><span className="filter-label">Цена, ₽</span><div className="price-fields"><input aria-label="Минимальная цена" placeholder="Минимум" inputMode="numeric" value={draft.minPrice} onChange={e => setDraft(x => ({ ...x, minPrice: e.target.value }))}/><input aria-label="Максимальная цена" placeholder="Максимум" inputMode="numeric" value={draft.maxPrice} onChange={e => setDraft(x => ({ ...x, maxPrice: e.target.value }))}/></div>
            {filterError && <p className="filter-error" role="alert">{filterError}</p>}<div className="filter-actions"><button type="button" className="button secondary" onClick={() => applyFilter({ minPrice: '', maxPrice: '' })}>Сбросить</button><button type="button" className="button primary" onClick={() => applyFilter(draft)}>Применить</button></div></div></Modal>}
        {c.error && <Notice message={c.error} retry={c.retry}/>}
        {!c.data && c.loading && (initialLoad.current ? <LaunchLoading/> : <Loading/>)}
        {c.data && !c.products.length && <div className="empty-state"><Icon name="bag" size={30}/><p>{c.query || hasFilters ? 'Ничего не найдено' : 'Новые вещи появятся здесь'}</p>{(c.query || hasFilters) && <button className="text-button" onClick={c.reset}>Сбросить фильтры</button>}</div>}
        <div className="product-grid">{c.products.map(p => <Link key={p.id} href={'/product/' + p.slug} className="product-card"><div className="card-photo"><Picture src={p.images[0]?.thumbnailUrl} alt={p.images[0]?.alt || p.title}/>{p.status === 'SOLD' && <Badge sold/>}</div><div className="card-body"><h2>{p.title}</h2><p className="card-price">{formatPrice(p.priceMinor)}</p></div></Link>)}</div>
        {c.hasMore && <button className="button secondary load-more" disabled={c.loading} onClick={c.loadMore}>{c.loading ? 'Загрузка…' : 'Показать ещё'}</button>}
    </section>;
}

export function ProductScreen({ slug, store }: { slug: string; store: StoreResponse }) {
    const c = useProductController({ slug, store });
    if (!c.product) return c.error ? <Notice message={c.error} retry={c.retry}/> : <Loading/>;
    const p = c.product;
    return <article className="product-detail"><div className="detail-back"><button className="text-button" onClick={() => history.state?.storeNavigation ? history.back() : navigate('/?view=available')}><span className="reverse"><Icon name="arrow" size={18}/></span>Назад</button><button className="icon-button" aria-label="Поделиться" onClick={c.share}><Icon name="share" size={20}/></button></div>
        <div className="detail-layout"><Gallery images={p.images} title={p.title}/><section className="product-info">{p.brand && <p className="product-brand">{p.brand}</p>}<h1>{p.title}</h1><p className="detail-price">{formatPrice(p.priceMinor)}</p>
            <dl className="properties">{p.categoryId && <div><dt>Категория</dt><dd>{store.categories.find(category => category.id === p.categoryId)?.title}</dd></div>}{p.size && <div><dt>Размер</dt><dd>{p.size}</dd></div>}{p.condition && <div><dt>Состояние</dt><dd>{p.condition}</dd></div>}</dl>
            {p.sizeOptions.length > 0 && <fieldset className="size-picker"><legend>Выберите размер</legend>{p.sizeOptions.map(size => <label key={size}><input type="radio" name="size" value={size} checked={c.selectedSize === size} onChange={() => c.selectSize(size)} disabled={c.sold}/><span>{size}</span></label>)}</fieldset>}
            {p.description && <p className="description">{p.description}</p>}
            {c.error && <Notice message={c.error}/>}{c.shareError && <p className="share-status" role="status">{c.shareError}</p>}
            <div className="purchase-panel">{c.sold ? <p className="sold-banner">Продано</p> : <><button className="button primary" onClick={c.buy} disabled={c.busy || !store.settings.managerUrl}>{c.busy ? 'Проверяем…' : 'Купить'}<Icon name="arrow" size={18}/></button>{!store.settings.managerUrl && <p className="small muted">Контакт менеджера скоро появится</p>}</>}</div>
        </section></div>
        {c.draft && <Modal title="Сообщение для продавца" onClose={c.dismissDraft}><textarea aria-label="Сообщение для продавца" readOnly value={c.draft} rows={7} onFocus={e => e.target.select()}/><div className="stack"><a className="button primary" href={c.chatUrl} target="_blank" rel="noopener noreferrer" onClick={e => { if (getTelegramWebApp()) { e.preventDefault(); openTelegramUrl(c.chatUrl); } }}>Открыть чат<Icon name="arrow" size={18}/></a><button className="button secondary" onClick={() => c.copy(c.draft)}>Скопировать сообщение</button>{c.copyState && <p role="status">{c.copyState}</p>}</div></Modal>}
    </article>;
}

