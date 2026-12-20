import { AppError, int, invalid, oneOf, str } from '../shared/errors.ts';
import { defaultSettings, normalizeSearch, type Category, type MediaAsset, type Product, type ProductInput, type ProductList, type StoreSettings } from '../shared/model.ts';
import type { Database, SqlValue } from './types.ts';
import type { MediaStorage } from '../media/storage.ts';
import { runImportExclusive } from './import-lock.ts';
type Row = Record<string, unknown>;
export class Catalog {
    constructor(public db: Database, private media: MediaStorage, private now = Date.now()) { }
    async settings(): Promise<StoreSettings> { const row = await this.db.prepare('SELECT json,revision FROM settings WHERE id=1').first<{
        json: string;
        revision: number;
    }>(); return row ? { ...defaultSettings, ...JSON.parse(row.json), revision: row.revision } : defaultSettings; }
    async categories(): Promise<Category[]> { return (await this.db.prepare('SELECT id,title,sort_order AS sortOrder,revision FROM categories ORDER BY sort_order,title,id').all<Category>()).results; }
    private async image(row: Row): Promise<MediaAsset> {
        const base = { id: String(row.id), provider: String(row.provider), providerFileId: String(row.provider_file_id), filePath: String(row.file_path), width: Number(row.width), height: Number(row.height), size: Number(row.size), mime: String(row.mime), alt: String(row.alt ?? '') };
        const [url, thumbnailUrl] = await Promise.all([this.media.delivery(base, 'detail'), this.media.delivery(base, 'thumb')]);
        return { ...base, url, thumbnailUrl };
    }
    private async product(p: Row, images: MediaAsset[] = []): Promise<Product> { return { id: String(p.id), slug: String(p.slug), title: String(p.title), description: String(p.description), priceMinor: Number(p.price_minor), categoryId: p.category_id ? String(p.category_id) : null, categoryTitle: p.category_title ? String(p.category_title) : null, size: String(p.size), sizeOptions: JSON.parse(String(p.size_options)), brand: String(p.brand), condition: String(p.condition), status: p.status as Product['status'], publication: p.publication as Product['publication'], sortOrder: Number(p.sort_order), revision: Number(p.revision), createdAt: Number(p.created_at), updatedAt: Number(p.updated_at), images }; }
    async list(params: URLSearchParams, admin = false): Promise<ProductList> {
        const where: string[] = [];
        const values: SqlValue[] = [];
        if (!admin) {
            where.push("p.publication='PUBLISHED'");
            const view = oneOf(params.get('view') ?? 'available', ['available', 'catalog'], 'view');
            if (view === 'available')
                where.push("p.status='IN_STOCK'");
        }
        const status = params.get('status');
        if (status) {
            where.push('p.status=?');
            values.push(oneOf(status, ['IN_STOCK', 'SOLD'], 'status'));
        }
        const publication = params.get('publication');
        if (admin && publication) {
            where.push('p.publication=?');
            values.push(oneOf(publication, ['DRAFT', 'PUBLISHED', 'ARCHIVED'], 'publication'));
        }
        const category = params.get('category');
        if (category) {
            where.push('p.category_id=?');
            values.push(str(category, 'category', 100));
        }
        const size = params.get('size');
        if (size) {
            where.push('(p.size=? OR EXISTS(SELECT 1 FROM json_each(p.size_options) WHERE value=?))');
            values.push(str(size, 'size', 100), size);
        }
        const q = params.get('q');
        if (q) {
            const term = normalizeSearch(str(q, 'q', 100)).replace(/[\\%_]/g, '\\$&');
            where.push("p.search_text LIKE ? ESCAPE '\\'");
            values.push(`%${term}%`);
        }
        for (const [name, operator] of [['minPrice', '>='], ['maxPrice', '<=']] as const) {
            const raw = params.get(name);
            if (raw === null || raw === '') continue;
            if (!/^\d{1,8}$/.test(raw)) throw invalid(name);
            const rubles = Number(raw);
            if (!Number.isSafeInteger(rubles * 100)) throw invalid(name);
            // Product prices are capped at 100,000,000 kopecks. Keep out-of-range
            // filter inputs meaningful without binding a value outside int4.
            if (rubles > 1000000) {
                if (name === 'minPrice') where.push('1=0');
                continue;
            }
            where.push(`p.price_minor ${operator} ?`);
            values.push(rubles * 100);
        }
        const minPrice = params.get('minPrice'), maxPrice = params.get('maxPrice');
        if (minPrice && maxPrice && Number(minPrice) > Number(maxPrice)) throw invalid('maxPrice');
        const sort = oneOf(params.get('sort') ?? 'manual', ['manual', 'newest', 'oldest', 'price-asc', 'price-desc'], 'sort');
        const order = { 'manual': 'p.sort_order ASC,p.created_at DESC,p.id', 'newest': 'p.created_at DESC,p.id', 'oldest': 'p.created_at ASC,p.id', 'price-asc': 'p.price_minor ASC,p.id', 'price-desc': 'p.price_minor DESC,p.id' }[sort];
        const limit = int(Number(params.get('limit') ?? 24), 'limit', 1, 48);
        const offset = int(Number(params.get('cursor') ?? 0), 'cursor', 0, 10000);
        const rows = (await this.db.prepare(`SELECT p.*,c.title category_title,a.id cover_id,a.provider,a.provider_file_id,a.file_path,a.width,a.height,a.size media_size,a.mime,pi.alt FROM products p LEFT JOIN categories c ON c.id=p.category_id LEFT JOIN product_images pi ON pi.asset_id=(SELECT asset_id FROM product_images WHERE product_id=p.id ORDER BY sort_order,asset_id LIMIT 1) LEFT JOIN assets a ON a.id=pi.asset_id ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY ${order} LIMIT ? OFFSET ?`).bind(...values, limit + 1, offset).all<Row>()).results;
        const nextCursor = rows.length > limit ? String(offset + limit) : null;
        return { products: await Promise.all(rows.slice(0, limit).map(async (p) => this.product(p, p.cover_id ? [await this.image({ ...p, id: p.cover_id, size: p.media_size })] : []))), nextCursor };
    }
    async detail(id: string, admin = false, byId = false): Promise<Product> {
        const row = await this.db.prepare(`SELECT p.*,c.title category_title FROM products p LEFT JOIN categories c ON c.id=p.category_id WHERE p.${byId ? 'id' : 'slug'}=? ${admin ? '' : "AND p.publication='PUBLISHED'"}`).bind(id).first<Row>();
        if (!row)
            throw new AppError(404, 'NOT_FOUND', '\u0412\u0435\u0449\u044c \u043d\u0435 \u043d\u0430\u0439\u0434\u0435\u043d\u0430');
        const images = (await this.db.prepare('SELECT a.*,pi.alt FROM product_images pi JOIN assets a ON a.id=pi.asset_id WHERE pi.product_id=? ORDER BY pi.sort_order,pi.asset_id').bind(String(row.id)).all<Row>()).results;
        return this.product(row, await Promise.all(images.map(p => this.image(p))));
    }
    async create(p: ProductInput) {
        if (!p.id)
            throw invalid('id');
        const existing = await this.db.prepare('SELECT id,slug FROM products WHERE id=?').bind(p.id).first<{
            id: string;
            slug: string;
        }>();
        if (existing) {
            if (existing.slug !== p.slug)
                throw new AppError(409, 'ID_CONFLICT', 'Product ID already exists');
            return this.detail(p.id, true, true);
        }
        try {
            await this.db.prepare(`INSERT INTO products(id,slug,title,description,price_minor,category_id,size,size_options,brand,condition,status,publication,sort_order,search_text,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).bind(p.id, p.slug, p.title, p.description, p.priceMinor, p.categoryId, p.size, JSON.stringify(p.sizeOptions), p.brand, p.condition, p.status, p.publication, p.sortOrder, normalizeSearch(`${p.title} ${p.description} ${p.brand} ${p.size}`), this.now, this.now).run();
        }
        catch (e) {
            if (String(e).includes('UNIQUE'))
                throw new AppError(409, 'SLUG_CONFLICT', '\u0422\u0430\u043a\u043e\u0439 slug \u0443\u0436\u0435 \u0437\u0430\u043d\u044f\u0442');
            throw e;
        }
        return this.detail(p.id, true, true);
    }
    async update(id: string, p: ProductInput) {
        const old = await this.db.prepare('SELECT slug,revision FROM products WHERE id=?').bind(id).first<{
            slug: string;
            revision: number;
        }>();
        if (!old)
            throw new AppError(404, 'NOT_FOUND', 'Product not found');
        if (old.slug !== p.slug)
            throw invalid('slug', '\u0421\u0441\u044b\u043b\u043a\u0430 \u0432\u0435\u0449\u0438 \u043f\u043e\u0441\u0442\u043e\u044f\u043d\u043d\u0430');
        if (old.revision !== p.revision)
            throw this.conflict();
        if (p.images?.length) {
            const owned = (await this.db.prepare('SELECT id FROM assets WHERE product_id=?').bind(id).all<{
                id: string;
            }>()).results;
            const ids = new Set(owned.map(x => x.id));
            if (p.images.some(x => !ids.has(x.id)))
                throw invalid('images');
        }
        const key = crypto.randomUUID();
        const queries = [this.db.prepare(`UPDATE products SET title=?,description=?,price_minor=?,category_id=?,size=?,size_options=?,brand=?,condition=?,status=?,publication=?,sort_order=?,search_text=?,revision=revision+1,mutation_key=?,updated_at=? WHERE id=? AND revision=? AND (mutation_key IS NULL OR mutation_key NOT LIKE 'delete:%')`).bind(p.title, p.description, p.priceMinor, p.categoryId, p.size, JSON.stringify(p.sizeOptions), p.brand, p.condition, p.status, p.publication, p.sortOrder, normalizeSearch(`${p.title} ${p.description} ${p.brand} ${p.size}`), key, this.now, id, p.revision)];
        if (p.images) {
            queries.push(this.db.prepare('DELETE FROM product_images WHERE product_id=? AND EXISTS(SELECT 1 FROM products WHERE id=? AND mutation_key=?)').bind(id, id, key));
            p.images.forEach((im, i) => queries.push(this.db.prepare('INSERT INTO product_images(product_id,asset_id,sort_order,alt) SELECT ?,?,?,? WHERE EXISTS(SELECT 1 FROM products WHERE id=? AND mutation_key=?)').bind(id, im.id, i, im.alt, id, key)));
        }
        const result = await this.db.batch(queries);
        if (!result[0].meta.changes)
            throw this.conflict();
        return this.detail(id, true, true);
    }
    async setStatus(id: string, status: 'IN_STOCK' | 'SOLD', revision: number) {
        const row = await this.db.prepare('SELECT status,revision FROM products WHERE id=?').bind(id).first<{
            status: string;
            revision: number;
        }>();
        if (!row)
            throw new AppError(404, 'NOT_FOUND', 'Product not found');
        if (row.status === status)
            return this.detail(id, true, true);
        const changed = await this.db.prepare("UPDATE products SET status=?,revision=revision+1,updated_at=? WHERE id=? AND revision=? AND (mutation_key IS NULL OR mutation_key NOT LIKE 'delete:%')").bind(status, this.now, id, revision).run();
        if (!changed.meta.changes)
            throw this.conflict();
        return this.detail(id, true, true);
    }
    async deleteDraft(id: string, revision: number) {
        const result = await this.db.prepare("DELETE FROM products WHERE id=? AND revision=? AND publication='DRAFT' AND status='IN_STOCK' AND NOT EXISTS(SELECT 1 FROM assets WHERE product_id=?) AND NOT EXISTS(SELECT 1 FROM upload_intents WHERE product_id=?)").bind(id, revision, id, id).run();
        if (!result.meta.changes)
            throw new AppError(409, 'ARCHIVE_REQUIRED', '\u0412\u0435\u0449\u044c \u0441 \u0438\u0441\u0442\u043e\u0440\u0438\u0435\u0439 \u0438\u043b\u0438 \u0444\u043e\u0442\u043e \u043b\u0443\u0447\u0448\u0435 \u043f\u0435\u0440\u0435\u0432\u0435\u0441\u0442\u0438 \u0432 \u0430\u0440\u0445\u0438\u0432');
    }
    async deleteProduct(id: string, revision: number) {
        return runImportExclusive(this.db, async () => {
            const row = await this.db.prepare('SELECT revision,mutation_key FROM products WHERE id=?').bind(id).first<{ revision: number; mutation_key: string | null }>();
            if (!row) return; // Retrying a completed deletion is harmless.
            const deleting = row.mutation_key?.startsWith('delete:');
            if (row.revision !== revision) throw this.conflict();
            const pendingDirect = (await this.db.prepare("SELECT id,file_path,size,mime,expires_at FROM upload_intents WHERE product_id=? AND mode='direct' AND provider_file_id IS NULL").bind(id).all<{ id: string; file_path: string; size: number; mime: string; expires_at: number }>()).results;
            if (pendingDirect.length && !this.media.deletePrepared) throw new AppError(409, 'UPLOAD_IN_PROGRESS', 'Проверьте незавершённую загрузку перед удалением товара.');
            const key = deleting ? row.mutation_key! : `delete:${crypto.randomUUID()}`;
            if (!deleting) {
                // Reserve deletion before touching storage. Prepared signed uploads
                // must expire; ambiguous uploads must be reconciled first.
                const claim = await this.db.prepare("UPDATE products SET publication='ARCHIVED',mutation_key=? WHERE id=? AND revision=? AND NOT EXISTS(SELECT 1 FROM upload_intents WHERE product_id=? AND (state='UPLOADING' OR (state='PREPARED' AND expires_at>?)))").bind(key, id, revision, id, this.now).run();
                if (!claim.meta.changes) throw new AppError(409, 'UPLOAD_IN_PROGRESS', 'Дождитесь завершения загрузки фотографий и повторите удаление.');
            }
            // Keep durable file identities until all provider deletions succeed.
            // A provider error leaves a hidden, retryable deletion rather than
            // orphaning photos after removing their only cleanup metadata.
            const files = (await this.db.prepare('SELECT provider_file_id FROM assets WHERE product_id=? UNION SELECT provider_file_id FROM upload_intents WHERE product_id=? AND provider_file_id IS NOT NULL').bind(id, id).all<{ provider_file_id: string }>()).results;
            for (const file of files) await this.media.delete(file.provider_file_id);
            for (const intent of pendingDirect) await this.media.deletePrepared!({ id: intent.id, filePath: intent.file_path, size: intent.size, mime: intent.mime, expiresAt: intent.expires_at });
            const gate = 'EXISTS(SELECT 1 FROM products WHERE id=? AND mutation_key=?)';
            await this.db.batch([
                this.db.prepare(`DELETE FROM product_images WHERE product_id=? AND ${gate}`).bind(id, id, key),
                this.db.prepare(`DELETE FROM upload_intents WHERE product_id=? AND ${gate}`).bind(id, id, key),
                this.db.prepare(`DELETE FROM assets WHERE product_id=? AND ${gate}`).bind(id, id, key),
                // FK SET NULL preserves imported=1 receipts as tombstones.
                this.db.prepare('DELETE FROM products WHERE id=? AND mutation_key=?').bind(id, key),
            ]);
        });
    }
    async saveSettings(settings: StoreSettings) {
        const result = await this.db.prepare('INSERT INTO settings(id,json,revision) SELECT 1,?,1 WHERE ?=0 OR EXISTS(SELECT 1 FROM settings WHERE id=1) ON CONFLICT(id) DO UPDATE SET json=excluded.json,revision=settings.revision+1 WHERE settings.revision=?').bind(JSON.stringify(settings), settings.revision, settings.revision).run();
        if (!result.meta.changes)
            throw this.conflict();
        return this.settings();
    }
    async saveCategory(id: string, title: string, sortOrder: number, revision: number, create = false) {
        if (create) {
            await this.db.prepare('INSERT INTO categories(id,title,sort_order) VALUES(?,?,?)').bind(id, title, sortOrder).run();
        }
        else {
            const r = await this.db.prepare('UPDATE categories SET title=?,sort_order=?,revision=revision+1 WHERE id=? AND revision=?').bind(title, sortOrder, id, revision).run();
            if (!r.meta.changes)
                throw this.conflict();
        }
        return this.categories();
    }
    async deleteCategory(id: string, revision: number) {
        const r = await this.db.prepare('DELETE FROM categories WHERE id=? AND revision=? AND NOT EXISTS(SELECT 1 FROM products WHERE category_id=?)').bind(id, revision, id).run();
        if (!r.meta.changes)
            throw new AppError(409, 'CATEGORY_USED', '\u041a\u0430\u0442\u0435\u0433\u043e\u0440\u0438\u044f \u0438\u0441\u043f\u043e\u043b\u044c\u0437\u0443\u0435\u0442\u0441\u044f \u0438\u043b\u0438 \u0438\u0437\u043c\u0435\u043d\u0435\u043d\u0430');
    }
    private conflict() { return new AppError(409, 'REVISION_CONFLICT', '\u0414\u0430\u043d\u043d\u044b\u0435 \u0438\u0437\u043c\u0435\u043d\u0438\u043b\u0438\u0441\u044c. \u041e\u0431\u043d\u043e\u0432\u0438\u0442\u0435 \u043a\u0430\u0440\u0442\u043e\u0447\u043a\u0443.'); }
}
