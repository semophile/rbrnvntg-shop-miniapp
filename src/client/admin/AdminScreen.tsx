import React, { useEffect, useState } from 'react';
import type { Category, MediaAsset, Product, ProductInput, ProductList, StoreResponse, StoreSettings } from '../../shared/model.ts';
import { formatPrice } from '../../shared/model.ts';
import { productInput } from '../../shared/validation.ts';
import { validateImageMetadata, actualImageMime } from '../../shared/image-policy.ts';
import { api, ApiError, errorText } from '../core/api.ts';
import { Badge, Field, Icon, Loading, Modal, Notice, Picture } from './ui.tsx';
import { ProductPreview } from './ProductPreview.tsx';
import { t } from '../core/i18n.ts';
import { getTelegramWebApp } from '../core/telegram.ts';
import { isStoreUploadTarget } from '../../shared/deployment.ts';
const publicationLabel = { DRAFT: t.draft, PUBLISHED: t.published, ARCHIVED: t.archived };
function initialForm(p?: Product): ProductInput { const id = p?.id ?? crypto.randomUUID(); return p ? { ...p, images: p.images.map(i => ({ id: i.id, alt: i.alt })) } : { id, slug: `item-${id.slice(0, 8)}`, title: '', description: '', priceMinor: 0, categoryId: null, size: '', sizeOptions: [], brand: '', condition: '', status: 'IN_STOCK', publication: 'DRAFT', sortOrder: 0, revision: 0, images: [] }; }
function money(text: string) { const value = text.trim().replace(',', '.'); if (!/^\d{1,7}(\.\d{1,2})?$/.test(value))
    throw new ApiError(400, 'VALIDATION', t.price, { priceMinor: t.price }); const [a, b = ''] = value.split('.'); return Number(a) * 100 + Number(b.padEnd(2, '0')); }
export function AdminScreen({ store, onStoreChanged }: {
    store: StoreResponse;
    onStoreChanged: () => void;
}) {
    const [allowed, setAllowed] = useState<boolean | null>(null), [error, setError] = useState(''), [tab, setTab] = useState('products'), [editor, setEditor] = useState<Product | 'new' | null>(null), [tick, setTick] = useState(0);
    useEffect(() => { api('/api/admin/me').then(() => setAllowed(true)).catch(e => { setError(errorText(e)); setAllowed(false); }); }, []);
    useEffect(() => {
        if (!allowed) return;
        const url = new URL(location.href), id = url.searchParams.get('edit');
        if (!id || !/^[0-9a-f-]{36}$/i.test(id)) return;
        url.searchParams.delete('edit'); history.replaceState(history.state, '', url);
        api<Product>('/api/admin/products/' + id).then(setEditor).catch(e => setError(errorText(e)));
    }, [allowed]);
    if (allowed === null)
        return <Loading />;
    if (!allowed)
        return <section className="empty-state"><Icon name="settings" size={32}/><h1>{t.admin}</h1><p>{getTelegramWebApp() ? error : t.loginHint}</p><button type="button" className="button secondary" onClick={() => location.reload()}>{t.reload}</button></section>;
    if (editor)
        return <ProductEditor key={editor === 'new' ? 'new' : editor.id} initial={editor === 'new' ? undefined : editor} store={store} onClose={() => { setEditor(null); setTick(x => x + 1); }}/>;
    return <><div className="catalog-heading"><h1>{t.admin}</h1></div><nav className="admin-tabs" aria-label={t.admin}>{[['products', t.products], ['categories', t.categories], ['settings', t.settings]].map(([key, label]) => <button key={key} className={tab === key ? 'active' : ''} onClick={() => setTab(key)}>{label}</button>)}</nav>
 {tab === 'products' && <AdminProducts tick={tick} onEdit={setEditor}/>}{tab === 'categories' && <CategoryEditor onChanged={onStoreChanged}/>}{tab === 'settings' && <SettingsEditor settings={store.settings} onChanged={onStoreChanged}/>}</>;
}
function AdminProducts({ tick, onEdit }: {
    tick: number;
    onEdit: (v: Product | 'new') => void;
}) {
    const [items, setItems] = useState<ProductList | null>(null), [filter, setFilter] = useState(''), [search, setSearch] = useState(''), [error, setError] = useState(''), [busy, setBusy] = useState(''), [reload, setReload] = useState(0);
    useEffect(() => { const abort = new AbortController(), p = new URLSearchParams({ q: search, ...(filter ? { publication: filter } : {}) }); setItems(null); api<ProductList>('/api/admin/products?' + p, { signal: abort.signal }).then(setItems).catch(e => { if (!abort.signal.aborted)
        setError(errorText(e)); }); return () => abort.abort(); }, [tick, filter, search, reload]);
    async function edit(id: string) { setBusy(id); setError(''); try {
        onEdit(await api<Product>('/api/admin/products/' + id));
    }
    catch (e) {
        setError(errorText(e));
    }
    finally {
        setBusy('');
    } }
    async function status(p: Product) { setBusy(p.id); setError(''); try {
        const updated = await api<Product>(`/api/admin/products/${p.id}/status`, { method: 'PUT', body: { status: p.status === 'SOLD' ? 'IN_STOCK' : 'SOLD', revision: p.revision } });
        setItems(old => old ? { ...old, products: old.products.map(i => i.id === updated.id ? updated : i) } : old);
    }
    catch (e) {
        setError(errorText(e));
    }
    finally {
        setBusy('');
    } }
    async function more() { if (!items?.nextCursor)
        return; setBusy('more'); try {
        const p = new URLSearchParams({ q: search, cursor: items.nextCursor, ...(filter ? { publication: filter } : {}) });
        const next = await api<ProductList>('/api/admin/products?' + p);
        setItems({ products: [...items.products, ...next.products], nextCursor: next.nextCursor });
    }
    catch (e) {
        setError(errorText(e));
    }
    finally {
        setBusy('');
    } }
    async function remove(p: Product) {
        setBusy(p.id); setError('');
        try {
            await api(`/api/admin/products/${p.id}?revision=${p.revision}`, { method: 'DELETE' });
            setItems(old => old ? { ...old, products: old.products.filter(item => item.id !== p.id) } : old);
        } catch (e) { setError(errorText(e)); }
        finally { setBusy(''); }
    }
    return <section><div className="admin-toolbar"><button className="button primary" onClick={() => onEdit('new')}><Icon name="plus"/>{t.addProduct}</button><select aria-label={t.publication} value={filter} onChange={e => setFilter(e.target.value)}><option value="">{t.all}</option>{Object.entries(publicationLabel).map(([v, label]) => <option key={v} value={v}>{label}</option>)}</select></div><input className="full-input" aria-label={t.search} placeholder={t.search} value={search} onChange={e => setSearch(e.target.value)} maxLength={100}/>{error && <Notice message={error} retry={() => { setError(''); setReload(x => x + 1); }}/>}{!items && <Loading />}{items?.products.length === 0 && <div className="empty-state"><h2>{t.empty}</h2></div>}
 <div className="admin-products" aria-busy={!!busy}>{items?.products.map(p => <article className="admin-product" key={p.id}><button className="admin-thumb" aria-label={`${t.edit} ${p.title}`} disabled={!!busy} onClick={() => edit(p.id)}><Picture src={p.images[0]?.thumbnailUrl} alt={p.title}/></button><div className="admin-product-body"><div className="row"><span className="small muted">{publicationLabel[p.publication]}</span><Badge sold={p.status === 'SOLD'}/></div><h2>{p.title}</h2><p>{formatPrice(p.priceMinor)} <span className="muted">/ {p.size || 'OS'}</span></p><div className="row wrap"><button className="text-button" disabled={!!busy} onClick={() => edit(p.id)}>{t.edit}</button><button className="button secondary compact" disabled={!!busy} onClick={() => status(p)}>{p.status === 'SOLD' ? t.returnStock : 'Продано'}</button><button className="button danger compact" title="Удалить товар и его фотографии навсегда" disabled={!!busy} onClick={() => remove(p)}>Удалить</button></div></div></article>)}</div>{items?.nextCursor && <button className="button secondary load-more" disabled={!!busy} onClick={more}>{t.more}</button>}</section>;
}
function ProductEditor({ initial, store, onClose }: {
    initial?: Product;
    store: StoreResponse;
    onClose: () => void;
}) {
    const [form, setForm] = useState<ProductInput>(() => initialForm(initial)), [price, setPrice] = useState(initial ? String(initial.priceMinor / 100) : ''), [images, setImages] = useState<MediaAsset[]>(initial?.images ?? []), [persisted, setPersisted] = useState(!!initial), [busy, setBusy] = useState(false), [error, setError] = useState(''), [fields, setFields] = useState<Record<string, string>>({}), [saved, setSaved] = useState(''), [preview, setPreview] = useState(false), [pending, setPending] = useState<{
        intentId: string;
        fileId?: string;
    } | null>(null);
    const change = <K extends keyof ProductInput>(key: K, value: ProductInput[K]) => { setForm(f => ({ ...f, [key]: value })); setSaved(''); };
    function adopt(p: Product) { setForm(initialForm(p)); setPrice(String(p.priceMinor / 100)); setImages(p.images); setPersisted(true); }
    function failed(e: unknown) { setError(errorText(e)); setFields(e instanceof ApiError ? e.fields ?? {} : ((typeof e === 'object' && e !== null && 'fields' in e) ? (e as {
        fields: Record<string, string>;
    }).fields : {})); }
    async function persist() { const payload = productInput({ ...form, priceMinor: money(price), images: images.map(i => ({ id: i.id, alt: i.alt })) }, !persisted); const p = await api<Product>(persisted ? '/api/admin/products/' + form.id : '/api/admin/products', { method: persisted ? 'PUT' : 'POST', body: payload }); adopt(p); return p; }
    async function save() { setBusy(true); setError(''); setFields({}); try {
        await persist();
        setSaved(t.saved);
    }
    catch (e) {
        failed(e);
    }
    finally {
        setBusy(false);
    } }
    async function reload() { if (!persisted)
        return; setBusy(true); try {
        adopt(await api<Product>('/api/admin/products/' + form.id));
        setError('');
    }
    catch (e) {
        failed(e);
    }
    finally {
        setBusy(false);
    } }
    async function upload(files: FileList | null) {
        if (!files?.length)
            return;
        const selected = Array.from(files);
        setBusy(true);
        setError('');
        setFields({});
        try {
            if (images.length + selected.length > 8)
                throw new Error(t.photoHelp);
            for (const file of selected) {
                validateImageMetadata(file);
                if (actualImageMime(new Uint8Array(await file.slice(0, 256).arrayBuffer())) !== file.type)
                    throw new Error(t.photoHelp);
            }
            const p = await persist();
            for (const file of selected) {
                const prepared = await api<{
                    intentId: string;
                    mode: 'server' | 'direct';
                    endpoint?: string;
                    authorization?: {
                        endpoint: string;
                        fields: Record<string, string>;
                    };
                }>('/api/admin/uploads/prepare', { method: 'POST', body: { productId: p.id, mime: file.type, size: file.size } });
                let fileId: string | undefined;
                if (prepared.mode === 'server')
                    await api(prepared.endpoint!, { method: 'PUT', raw: file });
                else {
                    const auth = prepared.authorization!;
                    if (auth.fields.provider === 'supabase') {
                        const origin = new URL(auth.fields.url);
                        if (!isStoreUploadTarget(origin.href, auth.fields.bucket))
                            throw new Error('Invalid Supabase upload destination');
                        const { createClient } = await import('@supabase/supabase-js');
                        const client = createClient(auth.fields.url, auth.fields.anonKey, { auth: { persistSession: false, autoRefreshToken: false } });
                        const { error } = await client.storage.from(auth.fields.bucket).uploadToSignedUrl(auth.fields.path, auth.fields.token, file, { contentType: file.type });
                        if (error)
                            throw new Error('Supabase Storage upload failed');
                        fileId = auth.fields.fileId;
                    }
                    else {
                        if (auth.endpoint !== 'https://upload.imagekit.io/api/v2/files/upload')
                            throw new Error('Invalid upload endpoint');
                        const body = new FormData();
                        Object.entries(auth.fields).forEach(([k, v]) => body.set(k, v));
                        body.set('file', file);
                        const r = await fetch(auth.endpoint, { method: 'POST', body, signal: AbortSignal.timeout(40000) });
                        if (!r.ok)
                            throw new Error(`ImageKit HTTP ${r.status}`);
                        fileId = (await r.json()).fileId;
                    }
                }
                const request = { intentId: prepared.intentId, ...(fileId ? { fileId } : {}) };
                setPending(request);
                const done = await api<Product>('/api/admin/uploads/complete', { method: 'POST', body: request });
                adopt(done);
                setPending(null);
            }
            setSaved(t.saved);
        }
        catch (e) {
            failed(e);
        }
        finally {
            setBusy(false);
        }
    }
    async function complete() { if (!pending)
        return; setBusy(true); try {
        adopt(await api<Product>('/api/admin/uploads/complete', { method: 'POST', body: pending }));
        setPending(null);
        setError('');
    }
    catch (e) {
        failed(e);
    }
    finally {
        setBusy(false);
    } }
    function move(index: number, delta: number) { setImages(old => { const next = [...old]; [next[index], next[index + delta]] = [next[index + delta], next[index]]; return next; }); setSaved(''); }
    async function remove() { setBusy(true); try {
        await api(`/api/admin/products/${form.id}?revision=${form.revision}`, { method: 'DELETE' });
        onClose();
    }
    catch (e) {
        failed(e);
    }
    finally {
        setBusy(false);
    } }
    const previewProduct: Product = { ...form, id: form.id!, priceMinor: /^\d+(?:[.,]\d{1,2})?$/.test(price) ? Math.round(Number(price.replace(',', '.')) * 100) : 0, categoryTitle: store.categories.find(c => c.id === form.categoryId)?.title ?? null, createdAt: initial?.createdAt ?? 0, updatedAt: 0, images };
    return <section className="editor"><header className="row editor-header"><button className="text-button" onClick={onClose} disabled={busy}><span className="reverse"><Icon name="arrow"/></span>{t.back}</button><span className="eyebrow">{persisted ? 'EDIT ITEM' : 'NEW ITEM'}</span><button className="text-button" onClick={() => setPreview(true)}>{t.preview}</button></header><h1>{persisted ? t.edit : t.addProduct}</h1>
 <form onSubmit={e => { e.preventDefault(); void save(); }}><fieldset disabled={busy} className="form-fieldset"><div className="form-grid"><Field label={t.title} error={fields.title}><input required value={form.title} maxLength={160} onChange={e => change('title', e.target.value)}/></Field><Field label={t.price} error={fields.priceMinor}><input required inputMode="decimal" value={price} onChange={e => { setPrice(e.target.value); setSaved(''); }}/></Field><Field label={t.slug} error={fields.slug}><input required pattern="[a-z0-9][a-z0-9-]{0,49}" value={form.slug} readOnly={persisted} onChange={e => change('slug', e.target.value)}/></Field><Field label={t.category}><select value={form.categoryId ?? ''} onChange={e => change('categoryId', e.target.value || null)}><option value="">{t.noCategory}</option>{store.categories.map(c => <option key={c.id} value={c.id}>{c.title}</option>)}</select></Field><Field label={t.size}><input value={form.size} maxLength={100} onChange={e => change('size', e.target.value)}/></Field><Field label={t.condition}><input value={form.condition} maxLength={200} onChange={e => change('condition', e.target.value)}/></Field><Field label={t.labelBrand}><input value={form.brand} maxLength={100} onChange={e => change('brand', e.target.value)}/></Field><Field label={t.sort}><input type="number" min={-100000} max={100000} value={form.sortOrder} onChange={e => change('sortOrder', Number(e.target.value))}/></Field></div>
 <Field label={t.description} error={fields.description}><textarea rows={5} value={form.description} maxLength={4000} onChange={e => change('description', e.target.value)}/></Field><details className="extra-fields"><summary>{t.sizesHelp} / {t.optional}</summary><input aria-label={t.sizesHelp} value={form.sizeOptions.join(', ')} onChange={e => change('sizeOptions', e.target.value.split(',').map(s => s.trim()))} onBlur={() => change('sizeOptions', form.sizeOptions.filter(Boolean))}/></details>
 <div className="form-grid"><Field label={t.publication}><select value={form.publication} onChange={e => change('publication', e.target.value as Product['publication'])}>{Object.entries(publicationLabel).map(([v, label]) => <option key={v} value={v}>{label}</option>)}</select></Field><Field label={t.inStock}><select value={form.status} onChange={e => change('status', e.target.value as Product['status'])}><option value="IN_STOCK">{t.inStock}</option><option value="SOLD">SOLD / {t.sold}</option></select></Field></div>
 <section className="editor-photos"><div className="row"><h2>{t.photos}</h2><span>{images.length} / 8</span></div><p className="small muted">{t.photoHelp} {t.uploadNote}</p><div className="photo-editor-grid">{images.map((im, i) => <div className="photo-editor" key={im.id}><Picture src={im.thumbnailUrl} alt={im.alt || form.title}/><input aria-label={`${t.alt} ${i + 1}`} maxLength={200} value={im.alt} placeholder={t.alt} onChange={e => setImages(old => old.map(v => v.id === im.id ? { ...v, alt: e.target.value } : v))}/><div className="row"><button type="button" className="icon-button reverse" disabled={i === 0} onClick={() => move(i, -1)} aria-label={t.earlier}><Icon name="arrow" size={16}/></button><button type="button" className="icon-button" disabled={i === images.length - 1} onClick={() => move(i, 1)} aria-label={t.later}><Icon name="arrow" size={16}/></button><button type="button" className="icon-button" onClick={() => setImages(old => old.filter(x => x.id !== im.id))} aria-label={`${t.removePhoto} ${i + 1}`}><Icon name="close" size={16}/></button></div></div>)}</div><label className="button secondary upload-button"><Icon name="plus"/>{t.addPhoto}<input type="file" accept="image/jpeg,image/png,image/webp,image/avif" multiple disabled={busy || images.length >= 8} onChange={e => { void upload(e.target.files); e.target.value = ''; }}/></label></section>
 </fieldset>{error && <Notice message={error}/>}<div className="editor-save"><button className="button primary" type="submit" disabled={busy}>{busy ? t.loading : t.save}<Icon name="check"/></button>{saved && <span className="small" role="status">{saved}</span>}{error && persisted && <button type="button" className="button secondary" disabled={busy} onClick={reload}>{t.reload}</button>}{pending && <button type="button" className="button secondary" disabled={busy} onClick={complete}>{t.retry} / complete</button>}</div></form>
 {persisted && <button type="button" className="button danger" title="Удалить товар и его фотографии навсегда" onClick={remove} disabled={busy}>Удалить товар</button>}{preview && <Modal title={t.preview} onClose={() => setPreview(false)}><ProductPreview product={previewProduct}/></Modal>}</section>;
}
function CategoryEditor({ onChanged }: {
    onChanged: () => void;
}) {
    const [items, setItems] = useState<Category[]>([]), [editing, setEditing] = useState<Category | null>(null), [isNew, setIsNew] = useState(false), [error, setError] = useState(''), [busy, setBusy] = useState(false);
    useEffect(() => { api<Category[]>('/api/admin/categories').then(setItems).catch(e => setError(errorText(e))); }, []);
    async function save() { if (!editing)
        return; setBusy(true); setError(''); try {
        setItems(await api<Category[]>(isNew ? '/api/admin/categories' : '/api/admin/categories/' + editing.id, { method: isNew ? 'POST' : 'PUT', body: editing }));
        setEditing(null);
        onChanged();
    }
    catch (e) {
        setError(errorText(e));
    }
    finally {
        setBusy(false);
    } }
    async function remove(c: Category) { if (!confirm(t.confirmDelete))
        return; try {
        await api(`/api/admin/categories/${c.id}?revision=${c.revision}`, { method: 'DELETE' });
        setItems(old => old.filter(x => x.id !== c.id));
        onChanged();
    }
    catch (e) {
        setError(errorText(e));
    } }
    return <section className="panel"><button className="button primary" onClick={() => { setEditing({ id: crypto.randomUUID(), title: '', sortOrder: 0, revision: 0 }); setIsNew(true); }}><Icon name="plus"/>{t.add}</button>{error && <Notice message={error}/>}{items.map(c => <div className="category-row" key={c.id}><span>{c.title}</span><div className="row"><button className="text-button" onClick={() => { setEditing(c); setIsNew(false); }}>{t.edit}</button><button className="icon-button" onClick={() => remove(c)} aria-label={t.delete + ' ' + c.title}><Icon name="close"/></button></div></div>)}{editing && <Modal title={t.category} onClose={() => setEditing(null)}><form onSubmit={e => { e.preventDefault(); void save(); }}><Field label={t.title}><input required maxLength={80} value={editing.title} onChange={e => setEditing({ ...editing, title: e.target.value })}/></Field><Field label={t.sort}><input type="number" value={editing.sortOrder} onChange={e => setEditing({ ...editing, sortOrder: Number(e.target.value) })}/></Field>{error && <Notice message={error}/>}<button className="button primary" disabled={busy}>{busy ? t.loading : t.save}</button></form></Modal>}</section>;
}
function SettingsEditor({ settings, onChanged }: {
    settings: StoreSettings;
    onChanged: () => void;
}) {
    const [form, setForm] = useState(settings), [error, setError] = useState(''), [busy, setBusy] = useState(false), [saved, setSaved] = useState(''), [usage, setUsage] = useState<{
        bytes: number;
        files: number;
        warning: boolean;
    } | null>(null);
    useEffect(() => { api<{
        bytes: number;
        files: number;
        warning: boolean;
    }>('/api/admin/media-usage').then(setUsage).catch(() => { }); }, []);
    async function save() { setBusy(true); setError(''); try {
        setForm(await api<StoreSettings>('/api/admin/settings', { method: 'PUT', body: form }));
        onChanged();
        setSaved(t.saved);
    }
    catch (e) {
        setError(errorText(e));
    }
    finally {
        setBusy(false);
    } }
    async function cleanup() { if (!confirm(t.cleanup + '?'))
        return; setBusy(true); try {
        const result = await api<{
            removed: number;
            unknown: number;
        }>('/api/admin/uploads/cleanup', { method: 'POST', body: {} });
        setSaved(`${t.cleanup}: ${result.removed}; unknown: ${result.unknown}`);
    }
    catch (e) {
        setError(errorText(e));
    }
    finally {
        setBusy(false);
    } }
    return <section className="panel"><form onSubmit={e => { e.preventDefault(); void save(); }}>{(['storeTitle', 'description', 'channelUrl', 'reviewsUrl', 'managerUrl'] as const).map((key, i) => <Field key={key} label={[t.storeTitle, t.description, t.channel, t.reviews, t.contact][i]}><input required type={key.endsWith('Url') ? 'url' : 'text'} value={form[key]} maxLength={500} onChange={e => { setForm({ ...form, [key]: e.target.value }); setSaved(''); }}/></Field>)}<Field label={t.template}><textarea rows={5} value={form.purchaseTemplate} onChange={e => setForm({ ...form, purchaseTemplate: e.target.value })}/><small>{'{title} {size} {price} {url}'}</small></Field>{error && <Notice message={error}/>}<button className="button primary" disabled={busy}>{t.save}</button>{saved && <p role="status">{saved}</p>}</form><section className="media-usage"><h2>{t.mediaUsage}</h2>{usage && <p className={usage.warning ? 'field-error' : ''}>{(usage.bytes / 1e6).toFixed(1)} MB / 3 000 MB <span className="muted">({usage.files} {t.photos.toLowerCase()})</span></p>}<p className="small muted">{t.photoHelp}</p><button className="button secondary" disabled={busy} onClick={cleanup}>{t.cleanup}</button></section></section>;
}
