import { AppError } from '../shared/errors.ts';
import { actualImageMime, imageExtensions, MAX_PRODUCT_IMAGE_BYTES } from '../shared/image-policy.ts';
import { normalizeSearch } from '../shared/model.ts';
import type { MediaStorage, UploadSpec } from '../media/storage.ts';
import type { Database, Env, Fetcher } from '../worker/types.ts';
import { TelegramTransport } from './bot.ts';

export interface TelegramEntity {
    type?: string;
    offset?: number;
    length?: number;
}

export interface TelegramPhotoSize {
    file_id?: string;
    width?: number;
    height?: number;
}

export interface TelegramChannelPost {
    message_id?: number;
    date?: number;
    media_group_id?: string;
    chat?: { id?: number; type?: string };
    text?: string;
    caption?: string;
    entities?: TelegramEntity[];
    caption_entities?: TelegramEntity[];
    photo?: TelegramPhotoSize[];
}

interface ParsedPost {
    text: string;
    title: string;
    description: string;
    size: string;
    sizeOptions: string[];
    priceMinor: number;
    hashtags: string[];
    sold: boolean;
    isProduct: boolean;
}

interface TelegramSyncState {
    version: 1;
    title: string;
    description: string;
    size: string;
    priceMinor: number;
    categoryId: string | null;
    status: 'IN_STOCK' | 'SOLD';
}

interface SyncedProductRow {
    title: string;
    description: string;
    size: string;
    price_minor: number;
    category_id: string | null;
    status: 'IN_STOCK' | 'SOLD';
    brand: string;
    telegram_raw_caption: string | null;
    telegram_sync_state: string;
}

interface StoredPost {
    channel_id: string;
    message_id: number;
    media_group_id: string | null;
    post_date: number;
    raw_caption: string;
    hashtags: string;
    photo_file_ids: string;
    product_id: string | null;
}

export const HASHTAG_CATEGORY_MAP: Record<string, string> = {
    майка: 'tops', майки: 'tops', топ: 'tops', топы: 'tops',
    футболка: 'tshirts', футболки: 'tshirts',
    обувь: 'shoes', сумка: 'bags', сумки: 'bags',
    куртка: 'outerwear', куртки: 'outerwear', верхняяодежда: 'outerwear',
    аксессуары: 'accessories', аксессуар: 'accessories',
};

const CATEGORY_ALIASES: Record<string, string[]> = {
    tops: ['tops', 'майка', 'майки', 'топ', 'топы'],
    tshirts: ['tshirts', 'футболка', 'футболки'],
    shoes: ['shoes', 'обувь'],
    bags: ['bags', 'сумка', 'сумки'],
    outerwear: ['outerwear', 'куртка', 'куртки', 'верхняя одежда', 'верхняяодежда'],
    accessories: ['accessories', 'аксессуар', 'аксессуары'],
    uncategorized: ['uncategorized', 'без категории'],
};

const serviceLine = /^(?:наличие|в наличии|за покупкой|купить|пишите|связь|доставка|канал|отзывы)(?=\s|$)/i;
const sizeLine = /^(?:размер(?:\s+по\s+(?:бирке|тегу))?|size)\s*[:-]?\s*(.+)$/iu;
const labelledPriceLine = /^(?:цена|price)\s*[:-]?\s*([0-9][0-9\s.,]*)\s*(?:₽|rub|руб(?:лей|ля)?\.?)?\s*$/iu;
const barePriceLine = /^([0-9][0-9\s.,]*)\s*(?:₽|rub|руб(?:лей|ля)?\.?)\s*$/iu;
// Explicit units distinguish dimensions from clothing variants and prices.
const dimensionsLine = /^(\d+(?:[.,]\d+)?)\s*(?:[xх×]|на)\s*(\d+(?:[.,]\d+)?)(?:\s*(?:[xх×]|на)\s*(\d+(?:[.,]\d+)?))?\s*(?:cm|см)\s*$/iu;
const clothingToken = /^(?:X{0,3}[SL]|M|[2-5]XL|OS|ONE\s*SIZE|\d{1,3})$/iu;
function parseSize(value: string, labelled: boolean): { size: string; sizeOptions: string[] } | null {
    const dimensions = value.match(dimensionsLine);
    if (dimensions) return { size: dimensions.slice(1, 4).filter(Boolean).map(v => v.replace(',', '.')).join(' × ') + ' cm', sizeOptions: [] };
    // Preserve support for existing tagged sizes with a parenthesized note.
    const candidate = labelled ? value.replace(/\s*\([^)]*\)\s*$/, '').trim() : value.trim();
    const parts = candidate.split(/\s*[/,–-]\s*/).map(v => v.trim().toUpperCase());
    if (parts.length > 12 || !parts.every(v => clothingToken.test(v))) return null;
    if (!labelled && (parts.length < 2 || parts.some(v => /^\d+$/.test(v)) || candidate.includes(','))) return null;
    const options = [...new Set(parts)];
    return { size: parts.join(candidate.includes('/') ? '/' : candidate.includes(',') ? ', ' : '-'), sizeOptions: options.length > 1 ? options : [] };
}
const soldLine = /(?:^|\s)#продано(?=\s|$)|(?:^|[\n\r])\s*продано(?:\s|$)/iu;

function cleanLine(line: string) {
    const value = line.replace(/[\u200B\uFEFF]/g, '').trim();
    // Remove a wrapper around the entire line, keeping quotes inside descriptions.
    return /^[>❝❞“”«»]/u.test(value)
        ? value.replace(/^[>❝❞“”«»]+\s*/, '').replace(/\s*[❝❞“”«»]+\s*$/, '').trim()
        : value;
}
function hashtagValues(text: string, entities: TelegramEntity[] = []) {
    const result: string[] = [];
    for (const entity of entities) {
        if (entity.type !== 'hashtag' || !Number.isSafeInteger(entity.offset) || !Number.isSafeInteger(entity.length))
            continue;
        const value = text.slice(entity.offset!, entity.offset! + entity.length!);
        if (/^#[\p{L}\p{N}_-]+$/u.test(value))
            result.push(value.slice(1).toLocaleLowerCase('ru-RU'));
    }
    for (const match of text.matchAll(/#[\p{L}\p{N}_-]+/gu))
        result.push(match[0].slice(1).toLocaleLowerCase('ru-RU'));
    return [...new Set(result)];
}

export function parseProductPost(post: TelegramChannelPost): ParsedPost {
    const text = String(post.caption ?? post.text ?? '').replace(/\r/g, '').trim();
    const entities = post.caption !== undefined ? post.caption_entities : post.entities;
    const hashtags = hashtagValues(text, entities);
    const lines = text.split('\n').map(cleanLine).filter(Boolean);
    let size = '', sizeOptions: string[] = [], priceMinor = 0, hasPrice = false;
    const meaningful: string[] = [];
    for (const line of lines) {
        const sizeMatch = line.match(sizeLine);
        const parsedSize = parseSize(sizeMatch ? sizeMatch[1].trim() : line, !!sizeMatch);
        if (parsedSize) {
            size = parsedSize.size;
            sizeOptions = parsedSize.sizeOptions;
            continue;
        }
        const priceMatch = line.match(labelledPriceLine) ?? line.match(barePriceLine);
        if (priceMatch) {
            const value = priceMatch[1].replace(/[\s.,]/g, '');
            if (/^\d{1,8}$/.test(value) && Number(value) > 0) {
                priceMinor = Number(value) * 100;
                hasPrice = true;
                continue;
            }
        }
        const withoutHashtags = line.replace(/#[\p{L}\p{N}_-]+/gu, '').replace(/@[\p{L}\p{N}_]+/gu, '').trim();
        if (!withoutHashtags || /^продано$/iu.test(withoutHashtags) || serviceLine.test(withoutHashtags))
            continue;
        meaningful.push(withoutHashtags);
    }
    const title = meaningful.shift() ?? '';
    const description = meaningful.filter(line => !line.includes('#') && !serviceLine.test(line) && !/^продано$/iu.test(line)).join('\n').trim();
    const hasPhoto = Array.isArray(post.photo) && post.photo.some(photo => typeof photo.file_id === 'string');
    return { text, title, description, size, sizeOptions, priceMinor, hashtags, sold: soldLine.test(text), isProduct: hasPhoto && (hasPrice || !!size || hashtags.length > 0) };
}

function slugPart(value: string) {
    const translit: Record<string, string> = { а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'e', ж: 'zh', з: 'z', и: 'i', й: 'j', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'h', ц: 'c', ч: 'ch', ш: 'sh', щ: 'sch', ъ: '', ы: 'y', ь: '', э: 'e', ю: 'yu', я: 'ya' };
    return [...value.toLocaleLowerCase('ru-RU')].map(char => translit[char] ?? char).join('').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 36) || 'item';
}

export class TelegramImporter {
    private readonly transport: TelegramTransport;
    constructor(private db: Database, private media: MediaStorage, private env: Env, request: Fetcher = fetch, private now = Date.now()) { this.transport = new TelegramTransport(env.BOT_TOKEN!, request); }

    async process(post: TelegramChannelPost, edited = false) {
        const channelId = String(post.chat?.id ?? '');
        const sourceChannelId = String(this.env.SOURCE_CHANNEL_ID ?? '').trim();
        if (!sourceChannelId) {
            console.info('[telegram-import] ignored: source channel is not configured');
            return { imported: false, ignored: true };
        }
        if (!channelId || channelId !== sourceChannelId || post.chat?.type !== 'channel') {
            console.info('[telegram-import] ignored: channel is not allowed');
            return { imported: false, ignored: true };
        }
        if (!Number.isSafeInteger(post.message_id) || post.message_id! < 0)
            throw new AppError(400, 'INVALID_CHANNEL_POST', 'Invalid channel post');
        const parsed = parseProductPost(post), messageId = post.message_id!, groupId = typeof post.media_group_id === 'string' && post.media_group_id ? post.media_group_id : null;
        const photos = this.photoIds(post);
        const date = Number.isSafeInteger(post.date) ? post.date! * 1000 : this.now;
        const existing = await this.db.prepare('SELECT * FROM telegram_posts WHERE channel_id=? AND message_id=?').bind(channelId, messageId).first<StoredPost>();
        const shouldReplace = edited || !existing;
        if (!existing) {
            await this.db.prepare('INSERT INTO telegram_posts(channel_id,message_id,media_group_id,post_date,raw_caption,hashtags,photo_file_ids,updated_at) VALUES(?,?,?,?,?,?,?,?)').bind(channelId, messageId, groupId, date, parsed.text, JSON.stringify(parsed.hashtags), JSON.stringify(photos), this.now).run();
        }
        else if (shouldReplace) {
            await this.db.prepare('UPDATE telegram_posts SET media_group_id=?,post_date=?,raw_caption=?,hashtags=?,photo_file_ids=?,updated_at=? WHERE channel_id=? AND message_id=?').bind(groupId, date, parsed.text, JSON.stringify(parsed.hashtags), JSON.stringify(photos), this.now, channelId, messageId).run();
        }
        let productId = existing?.product_id ?? null;
        if (!productId && groupId)
            productId = (await this.db.prepare('SELECT product_id FROM telegram_album_groups WHERE channel_id=? AND media_group_id=?').bind(channelId, groupId).first<{ product_id: string }>())?.product_id ?? null;
        if (!productId && !parsed.isProduct)
            return { imported: false, ignored: true, pending: !!groupId };
        if (!productId)
            productId = await this.createProduct(channelId, messageId, groupId, date, parsed);
        if (groupId) {
            await this.db.prepare('INSERT OR IGNORE INTO telegram_album_groups(channel_id,media_group_id,product_id) VALUES(?,?,?)').bind(channelId, groupId, productId).run();
            await this.db.prepare('UPDATE telegram_posts SET product_id=? WHERE channel_id=? AND media_group_id=?').bind(productId, channelId, groupId).run();
        }
        else {
            await this.db.prepare('UPDATE telegram_posts SET product_id=? WHERE channel_id=? AND message_id=?').bind(productId, channelId, messageId).run();
        }
        if (edited && (parsed.isProduct || parsed.text))
            await this.updateProduct(productId, parsed);
        const replacementOrders = edited ? await this.reconcilePhotos(productId) : [];
        const postRows = groupId ? (await this.db.prepare('SELECT * FROM telegram_posts WHERE channel_id=? AND media_group_id=? ORDER BY message_id').bind(channelId, groupId).all<StoredPost>()).results : [await this.db.prepare('SELECT * FROM telegram_posts WHERE channel_id=? AND message_id=?').bind(channelId, messageId).first<StoredPost>() as StoredPost];
        for (const row of postRows)
            await this.importPhotos(productId, row);
        if (replacementOrders.length && photos.length)
            await this.restoreReplacementOrder(productId, photos, replacementOrders);
        return { imported: true, productId, edited, photos: postRows.reduce((n, row) => n + this.photoIdsFromJson(row.photo_file_ids).length, 0) };
    }

    private photoIds(post: TelegramChannelPost) { return post.photo?.at(-1)?.file_id ? [post.photo.at(-1)!.file_id!] : []; }
    private photoIdsFromJson(value: string) { try { const parsed = JSON.parse(value); return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === 'string') : []; } catch { return []; } }
    private async category(tags: string[]) {
        const wanted = tags.map(tag => HASHTAG_CATEGORY_MAP[normalizeSearch(tag)]).filter(Boolean);
        const categories = (await this.db.prepare('SELECT id,title FROM categories').all<{ id: string; title: string }>()).results;
        for (const canonical of wanted) {
            const aliases = CATEGORY_ALIASES[canonical] ?? [canonical];
            const found = categories.find(category => category.id === canonical || aliases.includes(normalizeSearch(category.title)));
            if (found)
                return found.id;
        }
        return categories.find(category => category.id === 'uncategorized')?.id ?? null;
    }
    private async createProduct(channelId: string, messageId: number, groupId: string | null, date: number, parsed: ParsedPost) {
        const id = await this.stableId(`${channelId}:${groupId ? `group:${groupId}` : `message:${messageId}`}`);
        let slug = `${slugPart(parsed.title)}-${messageId}`.slice(0, 50);
        const slugOwner = await this.db.prepare('SELECT id FROM products WHERE slug=?').bind(slug).first<{ id: string }>();
        if (slugOwner && slugOwner.id !== id)
            slug = `tg-${messageId}-${id.slice(0, 8)}`.slice(0, 50);
        const categoryId = await this.category(parsed.hashtags);
        const title = parsed.title || `Товар ${messageId}`;
        const syncState = { ...this.syncState(parsed, categoryId), title };
        try {
            await this.db.prepare(`INSERT INTO products(id,slug,title,description,price_minor,category_id,size,size_options,brand,condition,status,publication,sort_order,search_text,revision,created_at,updated_at,import_source,telegram_channel_id,telegram_message_id,telegram_media_group_id,telegram_post_date,telegram_raw_caption,telegram_hashtags,telegram_sync_state) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).bind(id, slug, title, parsed.description, parsed.priceMinor, categoryId, parsed.size, '[]', '', '', syncState.status, 'PUBLISHED', 0, normalizeSearch(`${title} ${parsed.description} ${parsed.size} ${parsed.hashtags.join(' ')}`), 0, this.now, this.now, 'telegram', channelId, messageId, groupId, date, parsed.text, JSON.stringify(parsed.hashtags), JSON.stringify(syncState)).run();
        }
        catch (error) {
            if (!String(error).includes('UNIQUE'))
                throw error;
            const sameId = await this.db.prepare('SELECT id FROM products WHERE id=?').bind(id).first<{ id: string }>();
            if (sameId)
                return sameId.id;
            const existing = await this.db.prepare('SELECT id FROM products WHERE telegram_channel_id=? AND telegram_message_id=?').bind(channelId, messageId).first<{ id: string }>();
            if (existing)
                return existing.id;
            if (groupId) {
                const grouped = await this.db.prepare('SELECT product_id FROM telegram_album_groups WHERE channel_id=? AND media_group_id=?').bind(channelId, groupId).first<{ product_id: string }>();
                if (grouped)
                    return grouped.product_id;
            }
            throw error;
        }
        return id;
    }
    private async stableId(value: string) {
        const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value)));
        digest[6] = (digest[6] & 0x0f) | 0x40;
        digest[8] = (digest[8] & 0x3f) | 0x80;
        const hex = [...digest].map(byte => byte.toString(16).padStart(2, '0')).join('');
        return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
    }
    private syncState(parsed: ParsedPost, categoryId: string | null, previousStatus: 'IN_STOCK' | 'SOLD' = 'IN_STOCK'): TelegramSyncState {
        return { version: 1, title: parsed.title || 'Без названия', description: parsed.description, size: parsed.size, priceMinor: parsed.priceMinor, categoryId, status: previousStatus === 'SOLD' || parsed.sold ? 'SOLD' : 'IN_STOCK' };
    }
    private storedSyncState(value: string): TelegramSyncState | null {
        try {
            const state = JSON.parse(value) as Partial<TelegramSyncState>;
            if (state.version !== 1 || typeof state.title !== 'string' || typeof state.description !== 'string' || typeof state.size !== 'string' || !Number.isSafeInteger(state.priceMinor) || (state.categoryId !== null && typeof state.categoryId !== 'string') || (state.status !== 'IN_STOCK' && state.status !== 'SOLD'))
                return null;
            return state as TelegramSyncState;
        }
        catch {
            return null;
        }
    }
    private async updateProduct(id: string, parsed: ParsedPost) {
        const row = await this.db.prepare("SELECT title,description,size,price_minor,category_id,status,brand,telegram_raw_caption,telegram_sync_state FROM products WHERE id=? AND import_source='telegram'").bind(id).first<SyncedProductRow>();
        if (!row)
            return;
        const categoryId = await this.category(parsed.hashtags);
        let previous = this.storedSyncState(row.telegram_sync_state);
        if (!previous) {
            const oldParsed = parseProductPost({ caption: row.telegram_raw_caption ?? '', photo: [{ file_id: 'stored' }] });
            previous = this.syncState(oldParsed, await this.category(oldParsed.hashtags));
        }
        const next = this.syncState(parsed, categoryId, previous.status);
        const keepAdminValue = <T>(current: T, oldTelegram: T, nextTelegram: T) => current === oldTelegram ? nextTelegram : current;
        const title = keepAdminValue(row.title, previous.title, next.title);
        const description = keepAdminValue(row.description, previous.description, next.description);
        const priceMinor = keepAdminValue(row.price_minor, previous.priceMinor, next.priceMinor);
        const nextCategory = keepAdminValue(row.category_id, previous.categoryId, next.categoryId);
        const size = keepAdminValue(row.size, previous.size, next.size);
        const status = keepAdminValue(row.status, previous.status, next.status);
        await this.db.prepare(`UPDATE products SET title=?,description=?,price_minor=?,category_id=?,size=?,search_text=?,telegram_raw_caption=?,telegram_hashtags=?,telegram_sync_state=?,status=?,revision=revision+1,updated_at=? WHERE id=? AND import_source='telegram'`).bind(title, description, priceMinor, nextCategory, size, normalizeSearch(`${title} ${description} ${row.brand} ${size} ${parsed.hashtags.join(' ')}`), parsed.text, JSON.stringify(parsed.hashtags), JSON.stringify(next), status, this.now, id).run();
    }
    private async reconcilePhotos(productId: string) {
        const postRows = (await this.db.prepare('SELECT photo_file_ids FROM telegram_posts WHERE product_id=?').bind(productId).all<{ photo_file_ids: string }>()).results;
        const wanted = new Set(postRows.flatMap(row => this.photoIdsFromJson(row.photo_file_ids)));
        const assets = (await this.db.prepare('SELECT a.id,a.provider_file_id,a.telegram_file_id,pi.sort_order FROM assets a LEFT JOIN product_images pi ON pi.asset_id=a.id WHERE a.product_id=? AND a.telegram_file_id IS NOT NULL').bind(productId).all<{ id: string; provider_file_id: string; telegram_file_id: string; sort_order: number | null }>()).results;
        const replacementOrders: number[] = [];
        for (const asset of assets) {
            if (wanted.has(asset.telegram_file_id))
                continue;
            if (Number.isSafeInteger(asset.sort_order))
                replacementOrders.push(Number(asset.sort_order));
            await this.db.batch([
                this.db.prepare('DELETE FROM product_images WHERE product_id=? AND asset_id=?').bind(productId, asset.id),
                this.db.prepare('DELETE FROM assets WHERE id=? AND product_id=? AND telegram_file_id=?').bind(asset.id, productId, asset.telegram_file_id),
            ]);
            await this.media.delete(asset.provider_file_id).catch(() => console.warn('[telegram-import] stale Telegram image cleanup failed'));
        }
        return replacementOrders.sort((a, b) => a - b);
    }
    private async restoreReplacementOrder(productId: string, fileIds: string[], orders: number[]) {
        for (let index = 0; index < Math.min(fileIds.length, orders.length); index++)
            await this.db.prepare('UPDATE product_images SET sort_order=? WHERE product_id=? AND asset_id=(SELECT id FROM assets WHERE product_id=? AND telegram_file_id=?)').bind(orders[index], productId, productId, fileIds[index]).run();
    }
    private async importPhotos(productId: string, post: StoredPost) {
        const fileIds = this.photoIdsFromJson(post.photo_file_ids);
        const current = await this.db.prepare('SELECT count(*) AS count,COALESCE(max(sort_order),-1) AS max_order FROM product_images WHERE product_id=?').bind(productId).first<{ count: number; max_order: number }>();
        let count = Number(current?.count ?? 0), order = Number(current?.max_order ?? -1) + 1;
        for (const fileId of fileIds) {
            const known = await this.db.prepare('SELECT id,product_id FROM assets WHERE telegram_file_id=?').bind(fileId).first<{ id: string; product_id: string }>();
            if (known) {
                if (known.product_id === productId && count < 8) {
                    const linked = await this.db.prepare('INSERT OR IGNORE INTO product_images(product_id,asset_id,sort_order,alt) VALUES(?,?,?,?)').bind(productId, known.id, order, '').run();
                    if (linked.meta.changes) {
                        count++;
                        order++;
                    }
                }
                continue;
            }
            if (count >= 8)
                break;
            const filePath = await this.transport.getFile(fileId);
            const bytes = await this.transport.downloadFile(filePath);
            if (bytes.length > MAX_PRODUCT_IMAGE_BYTES)
                throw new AppError(413, 'IMAGE_TOO_LARGE', 'Image is too large');
            const mime = actualImageMime(bytes);
            if (!mime || !imageExtensions.has(mime))
                throw new AppError(400, 'IMAGE_INVALID', 'Unsupported Telegram image');
            const assetId = crypto.randomUUID(), spec: UploadSpec = { id: assetId, filePath: `/kirka/${productId}/${assetId}.${imageExtensions.get(mime)}`, size: bytes.length, mime, expiresAt: this.now + 600000 };
            const image = await this.media.upload(spec, bytes);
            try {
                await this.media.verify(image, spec);
                await this.db.batch([
                    this.db.prepare('INSERT INTO assets(id,product_id,provider,provider_file_id,file_path,width,height,size,mime,created_at,telegram_file_id) VALUES(?,?,?,?,?,?,?,?,?,?,?)').bind(assetId, productId, image.provider, image.providerFileId, image.filePath, image.width, image.height, image.size, image.mime, this.now, fileId),
                    this.db.prepare('INSERT INTO product_images(product_id,asset_id,sort_order,alt) VALUES(?,?,?,?)').bind(productId, assetId, order, ''),
                ]);
            }
            catch (error) {
                await this.media.delete(image.providerFileId).catch(() => undefined);
                if (!String(error).includes('UNIQUE'))
                    throw error;
                const duplicate = await this.db.prepare('SELECT id,product_id FROM assets WHERE telegram_file_id=?').bind(fileId).first<{ id: string; product_id: string }>();
                if (duplicate?.product_id === productId)
                    await this.db.prepare('INSERT OR IGNORE INTO product_images(product_id,asset_id,sort_order,alt) VALUES(?,?,?,?)').bind(productId, duplicate.id, order, '').run();
            }
            count++;
            order++;
        }
    }
}
