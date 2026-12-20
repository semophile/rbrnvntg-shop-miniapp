import { AppError, assertRecord, int, oneOf, uuid } from '../shared/errors.ts';
import { actualImageMime, imageExtensions, MAX_PRODUCT_IMAGE_BYTES } from '../shared/image-policy.ts';
import type { MediaStorage, UploadSpec } from '../media/storage.ts';
import type { Database, Env } from './types.ts';
import { Catalog } from './catalog.ts';
interface Intent {
    id: string;
    product_id: string;
    admin_id: string;
    file_path: string;
    mime: string;
    size: number;
    mode: 'server' | 'direct';
    state: string;
    provider_file_id: string | null;
    asset_id: string | null;
    expires_at: number;
}
export class Uploads {
    constructor(private db: Database, private storage: MediaStorage, private env: Env, private now = Date.now()) { }
    private spec(i: Intent): UploadSpec { return { id: i.id, filePath: i.file_path, size: i.size, mime: i.mime, expiresAt: i.expires_at }; }
    private async intent(id: string, admin: string) { const i = await this.db.prepare('SELECT * FROM upload_intents WHERE id=? AND admin_id=?').bind(id, admin).first<Intent>(); if (!i)
        throw new AppError(404, 'UPLOAD_NOT_FOUND', 'Upload not found'); return i; }
    async prepare(input: unknown, admin: string) {
        const p = assertRecord(input), productId = uuid(p.productId, 'productId');
        const size = int(p.size, 'size', 1, MAX_PRODUCT_IMAGE_BYTES);
        const mime = oneOf(p.mime, ['image/jpeg', 'image/png', 'image/webp', 'image/avif'] as const, 'mime');
        const exists = await this.db.prepare('SELECT id FROM products WHERE id=?').bind(productId).first();
        if (!exists)
            throw new AppError(404, 'NOT_FOUND', 'Product not found');
        const id = crypto.randomUUID();
        const mode = this.env.IMAGEKIT_UPLOAD_MODE === 'direct' ? 'direct' : 'server';
        const spec: UploadSpec = { id, filePath: `/kirka/${productId}/${id}.${imageExtensions.get(mime)}`, size, mime, expiresAt: this.now + 10 * 60 * 1000 };
        // Authorize before reserving a slot: a missing provider key must not exhaust all slots.
        const authorization = mode === 'direct' ? await this.storage.authorize(spec) : null;
        const reservations = await this.db.batch([this.db.prepare("UPDATE products SET updated_at=updated_at WHERE id=? AND (mutation_key IS NULL OR mutation_key NOT LIKE 'delete:%')").bind(productId), this.db.prepare(`INSERT INTO upload_intents(id,product_id,admin_id,file_path,mime,size,mode,created_at,expires_at) SELECT ?,?,?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM products WHERE id=? AND (mutation_key IS NULL OR mutation_key NOT LIKE 'delete:%')) AND (SELECT count(*) FROM product_images WHERE product_id=?) + (SELECT count(*) FROM upload_intents WHERE product_id=? AND state IN('PREPARED','UPLOADING','UPLOADED') AND expires_at>?) < 8`).bind(id, productId, admin, spec.filePath, mime, size, mode, this.now, spec.expiresAt, productId, productId, productId, this.now)]);
        const r = reservations[1];
        if (!r.meta.changes)
            throw new AppError(409, 'IMAGE_LIMIT', '\u041d\u0435 \u0431\u043e\u043b\u0435\u0435 8 \u0444\u043e\u0442\u043e; \u0434\u043e\u0436\u0434\u0438\u0442\u0435\u0441\u044c \u0442\u0435\u043a\u0443\u0449\u0438\u0445 \u0437\u0430\u0433\u0440\u0443\u0437\u043e\u043a');
        return { intentId: id, mode, expiresAt: spec.expiresAt, ...(authorization ? { authorization } : { endpoint: `/api/admin/uploads/${id}/body` }) };
    }
    async body(id: string, admin: string, bytes: Uint8Array, mime: string) {
        const i = await this.intent(id, admin);
        if (i.mode !== 'server')
            throw new AppError(409, 'UPLOAD_MODE', 'Direct upload expected');
        if (i.state === 'UPLOADED' || i.state === 'COMPLETE')
            return { intentId: id, uploaded: true };
        if (i.expires_at <= this.now)
            throw new AppError(409, 'UPLOAD_EXPIRED', '\u0417\u0430\u0433\u0440\u0443\u0437\u043a\u0430 \u0438\u0441\u0442\u0435\u043a\u043b\u0430. \u0412\u044b\u0431\u0435\u0440\u0438\u0442\u0435 \u0444\u043e\u0442\u043e \u0441\u043d\u043e\u0432\u0430.');
        if (bytes.length !== i.size || mime !== i.mime || actualImageMime(bytes) !== i.mime)
            throw new AppError(400, 'IMAGE_INVALID', '\u0424\u043e\u0440\u043c\u0430\u0442 \u0438\u043b\u0438 \u0440\u0430\u0437\u043c\u0435\u0440 \u0444\u043e\u0442\u043e \u043d\u0435 \u0441\u043e\u0432\u043f\u0430\u0434\u0430\u0435\u0442');
        const r = await this.db.prepare("UPDATE upload_intents SET state='UPLOADING' WHERE id=? AND state='PREPARED'").bind(id).run();
        if (!r.meta.changes)
            throw new AppError(409, 'UPLOAD_IN_PROGRESS', '\u0417\u0430\u0433\u0440\u0443\u0437\u043a\u0430 \u0443\u0436\u0435 \u043d\u0430\u0447\u0430\u0442\u0430. \u041d\u0435 \u043f\u043e\u0432\u0442\u043e\u0440\u044f\u0439\u0442\u0435 \u0435\u0451 \u0432\u0441\u043b\u0435\u043f\u0443\u044e.');
        try {
            const image = await this.storage.upload(this.spec(i), bytes);
            if (image.filePath !== i.file_path)
                throw new AppError(503, 'MEDIA_RESPONSE', 'Unexpected image path');
            await this.db.prepare("UPDATE upload_intents SET provider_file_id=?,state='UPLOADED' WHERE id=? AND state='UPLOADING'").bind(image.providerFileId, id).run();
            return { intentId: id, uploaded: true };
        }
        catch (e) {
            if (e instanceof AppError && ['UPLOAD_REJECTED', 'IMAGE_INVALID', 'MEDIA_UNCONFIGURED'].includes(e.code))
                await this.db.prepare("UPDATE upload_intents SET state='FAILED' WHERE id=? AND state='UPLOADING'").bind(id).run();
            throw e;
        }
    }
    async complete(input: unknown, admin: string) {
        const p = assertRecord(input), id = uuid(p.intentId, 'intentId'), i = await this.intent(id, admin);
        const catalog = new Catalog(this.db, this.storage, this.now);
        if (i.state === 'COMPLETE')
            return catalog.detail(i.product_id, true, true);
        if (i.expires_at <= this.now)
            throw new AppError(409, 'UPLOAD_EXPIRED', 'Upload expired');
        if (i.state !== 'UPLOADED' && !(i.mode === 'direct' && i.state === 'PREPARED'))
            throw new AppError(409, 'UPLOAD_STATE', 'Upload not ready');
        const fileId = i.mode === 'server' ? i.provider_file_id : typeof p.fileId === 'string' ? p.fileId : null;
        if (!fileId)
            throw new AppError(400, 'MEDIA_ID', 'Missing fileId');
        const image = await this.storage.inspect(fileId);
        // Never delete an arbitrary file supplied by a client, even after validation fails.
        if (image.filePath !== i.file_path)
            throw new AppError(400, 'IMAGE_OWNER', 'Wrong upload identity');
        await this.db.prepare('UPDATE upload_intents SET provider_file_id=? WHERE id=? AND state<>\'COMPLETE\'').bind(fileId, id).run();
        try {
            await this.storage.verify(image, this.spec(i));
        }
        catch (e) {
            if (e instanceof AppError && e.status === 400) {
                await this.storage.delete(fileId);
                await this.db.prepare("UPDATE upload_intents SET state='FAILED' WHERE id=? AND state<>'COMPLETE'").bind(id).run();
            }
            throw e;
        }
        const key = crypto.randomUUID();
        const gate = 'EXISTS(SELECT 1 FROM upload_intents WHERE id=? AND mutation_key=?)';
        const queries = [
            this.db.prepare("UPDATE products SET updated_at=updated_at WHERE id=? AND (mutation_key IS NULL OR mutation_key NOT LIKE 'delete:%')").bind(i.product_id),
            this.db.prepare("UPDATE upload_intents SET state='COMPLETE',asset_id=?,mutation_key=? WHERE id=? AND state IN('PREPARED','UPLOADED') AND expires_at>? AND EXISTS(SELECT 1 FROM products WHERE id=? AND (mutation_key IS NULL OR mutation_key NOT LIKE 'delete:%'))").bind(id, key, id, this.now, i.product_id),
            this.db.prepare(`INSERT INTO assets(id,product_id,provider,provider_file_id,file_path,width,height,size,mime,created_at) SELECT ?,?,?,?,?,?,?,?,?,? WHERE ${gate}`).bind(id, i.product_id, image.provider, image.providerFileId, image.filePath, image.width, image.height, image.size, image.mime, this.now, id, key),
            this.db.prepare(`INSERT INTO product_images(product_id,asset_id,sort_order,alt) SELECT ?,?,COALESCE((SELECT MAX(sort_order)+1 FROM product_images WHERE product_id=?),0),'' WHERE ${gate}`).bind(i.product_id, id, i.product_id, id, key),
            this.db.prepare(`UPDATE products SET revision=revision+1,updated_at=? WHERE id=? AND ${gate}`).bind(this.now, i.product_id, id, key),
        ];
        try {
            const result = await this.db.batch(queries);
            if (!result[1].meta.changes) {
                const latest = await this.intent(id, admin);
                if (latest.state !== 'COMPLETE')
                    throw new AppError(409, 'UPLOAD_STATE', 'Upload changed');
            }
        }
        catch (e) {
            if (String(e).includes('IMAGE_LIMIT'))
                throw new AppError(409, 'IMAGE_LIMIT', '\u041b\u0438\u043c\u0438\u0442 8 \u0444\u043e\u0442\u043e \u0434\u043e\u0441\u0442\u0438\u0433\u043d\u0443\u0442');
            throw e;
        }
        return catalog.detail(i.product_id, true, true);
    }
    async cleanup(admin: string) {
        // Explicit, bounded, owner-scoped maintenance. Attached/SOLD photos are excluded.
        const rows = (await this.db.prepare("SELECT * FROM upload_intents WHERE admin_id=? AND expires_at<? AND state IN('PREPARED','UPLOADED','FAILED','UPLOADING','CLEANING') AND asset_id IS NULL LIMIT 20").bind(admin, this.now - 3600000).all<Intent>()).results;
        let removed = 0, unknown = 0;
        for (const i of rows) {
            if (i.state === 'UPLOADING' && !i.provider_file_id) {
                unknown++;
                continue;
            }
            const claimed = await this.db.prepare("UPDATE upload_intents SET state='CLEANING' WHERE id=? AND asset_id IS NULL AND state<>'COMPLETE'").bind(i.id).run();
            if (!claimed.meta.changes)
                continue;
            if (i.provider_file_id) {
                const img = await this.storage.inspect(i.provider_file_id).catch(e => { if (e instanceof AppError && e.status === 404)
                    return null; throw e; });
                if (img) {
                    if (img.filePath !== i.file_path)
                        continue;
                    await this.storage.delete(i.provider_file_id);
                }
            }
            await this.db.prepare("DELETE FROM upload_intents WHERE id=? AND state='CLEANING'").bind(i.id).run();
            removed++;
        }
        // Finite housekeeping of operational records. No customer clickstream is kept.
        await this.db.batch([this.db.prepare('DELETE FROM rate_limits WHERE key IN(SELECT key FROM rate_limits WHERE expires_at<? LIMIT 500)').bind(this.now), this.db.prepare('DELETE FROM telegram_updates WHERE update_id IN(SELECT update_id FROM telegram_updates WHERE created_at<? LIMIT 500)').bind(this.now - 7 * 86400000)]);
        return { removed, unknown };
    }
    async usage() { const row = await this.db.prepare('SELECT COALESCE(sum(size),0) AS bytes,count(*) AS files FROM assets').first<{
        bytes: number;
        files: number;
    }>(); return { ...row, storageBudgetBytes: 3000000000, estimated: true, warning: (row?.bytes ?? 0) > 2400000000, note: 'Only verified application assets are counted.' }; }
}
