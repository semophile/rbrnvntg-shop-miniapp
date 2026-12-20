import { AppError, assertRecord, int, oneOf, str, uuid } from '../shared/errors.ts';
import { productInput, settingsInput } from '../shared/validation.ts';
import { MAX_PRODUCT_IMAGE_BYTES } from '../shared/image-policy.ts';
import { ImageKitStorage, type MediaStorage } from '../media/storage.ts';
import { Catalog } from './catalog.ts';
import { Uploads } from './uploads.ts';
import { readJson, requireAdmin, rateLimit, readBytes } from './security.ts';
import type { Env, Fetcher } from './types.ts';
import { webhook } from '../telegram/bot.ts';
const json = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'permissions-policy': 'camera=(), microphone=(), geolocation=()' } });
export interface Dependencies {
    media?: MediaStorage;
    request?: Fetcher;
    now?: number;
}
export async function handle(req: Request, env: Env, deps: Dependencies = {}): Promise<Response> {
    const now = deps.now ?? Date.now(), url = new URL(req.url), path = url.pathname, method = req.method;
    try {
        const media = deps.media ?? new ImageKitStorage(env, deps.request, now), catalog = new Catalog(env.DB, media, now);
        if (path === '/api/telegram/webhook' && method === 'POST')
            return json(await webhook(req, env, () => catalog.settings(), deps.request, now, media));
        if (path.startsWith('/api/admin/')) {
            // An authenticated request from another web origin is still rejected. No CORS wildcard.
            const origin = req.headers.get('origin');
            if (origin && origin !== new URL(env.APP_URL).origin)
                throw new AppError(403, 'ORIGIN', 'Invalid origin');
            await rateLimit(env.DB, 'auth:attempts', 600, 60000, now);
            const admin = await requireAdmin(req, env, now);
            await rateLimit(env.DB, `admin:${admin.id}`, 180, 60000, now);
            const uploads = new Uploads(env.DB, media, env, now);
            if (path === '/api/admin/me' && method === 'GET')
                return json({ id: admin.id });
            if (path === '/api/admin/products') {
                if (method === 'GET')
                    return json(await catalog.list(url.searchParams, true));
                if (method === 'POST')
                    return json(await catalog.create(productInput(await readJson(req), true)), 201);
            }
            const productMatch = path.match(/^\/api\/admin\/products\/([^/]+)(\/status)?$/);
            if (productMatch) {
                const id = uuid(productMatch[1]);
                if (productMatch[2] && method === 'PUT') {
                    const p = assertRecord(await readJson(req));
                    return json(await catalog.setStatus(id, oneOf(p.status, ['IN_STOCK', 'SOLD'], 'status'), int(p.revision, 'revision')));
                }
                if (!productMatch[2]) {
                    if (method === 'GET')
                        return json(await catalog.detail(id, true, true));
                    if (method === 'PUT')
                        return json(await catalog.update(id, productInput(await readJson(req))));
                    if (method === 'DELETE') {
                        await catalog.deleteProduct(id, int(Number(url.searchParams.get('revision') ?? NaN), 'revision'));
                        return json({ ok: true });
                    }
                }
            }
            if (path === '/api/admin/categories') {
                if (method === 'GET')
                    return json(await catalog.categories());
                if (method === 'POST') {
                    const p = assertRecord(await readJson(req));
                    return json(await catalog.saveCategory(uuid(p.id), str(p.title, 'title', 80, 1), int(p.sortOrder ?? 0, 'sortOrder', -100000, 100000), 0, true), 201);
                }
            }
            const categoryMatch = path.match(/^\/api\/admin\/categories\/([^/]+)$/);
            if (categoryMatch) {
                const id = uuid(categoryMatch[1]);
                if (method === 'PUT') {
                    const p = assertRecord(await readJson(req));
                    return json(await catalog.saveCategory(id, str(p.title, 'title', 80, 1), int(p.sortOrder ?? 0, 'sortOrder', -100000, 100000), int(p.revision, 'revision')));
                }
                if (method === 'DELETE') {
                    await catalog.deleteCategory(id, int(Number(url.searchParams.get('revision') ?? NaN), 'revision'));
                    return json({ ok: true });
                }
            }
            if (path === '/api/admin/settings' && method === 'PUT')
                return json(await catalog.saveSettings(settingsInput(await readJson(req))));
            if (path === '/api/admin/media-usage' && method === 'GET')
                return json(await uploads.usage());
            if (path === '/api/admin/uploads/prepare' && method === 'POST') {
                await rateLimit(env.DB, `upload:${admin.id}`, 24, 60000, now);
                return json(await uploads.prepare(await readJson(req), admin.id), 201);
            }
            const bodyMatch = path.match(/^\/api\/admin\/uploads\/([^/]+)\/body$/);
            if (bodyMatch && method === 'PUT') {
                const bytes = await readBytes(req, MAX_PRODUCT_IMAGE_BYTES);
                return json(await uploads.body(uuid(bodyMatch[1]), admin.id, bytes, req.headers.get('content-type') ?? ''));
            }
            if (path === '/api/admin/uploads/complete' && method === 'POST')
                return json(await uploads.complete(await readJson(req), admin.id));
            if (path === '/api/admin/uploads/cleanup' && method === 'POST') {
                await rateLimit(env.DB, `cleanup:${admin.id}`, 2, 60000, now);
                return json(await uploads.cleanup(admin.id));
            }
        }
        else {
            if (path === '/api/store' && method === 'GET') {
                const [settings, categories] = await Promise.all([catalog.settings(), catalog.categories()]);
                return json({ settings, categories, botUsername: env.BOT_USERNAME ?? '' });
            }
            if (path === '/api/products' && method === 'GET')
                return json(await catalog.list(url.searchParams));
            const detail = path.match(/^\/api\/products\/([a-z0-9][a-z0-9-]{0,49})$/);
            if (detail && method === 'GET')
                return json(await catalog.detail(detail[1]));
        }
        if (path === '/api' || path.startsWith('/api/'))
            throw new AppError(404, 'NOT_FOUND', '\u041c\u0430\u0440\u0448\u0440\u0443\u0442 \u043d\u0435 \u043d\u0430\u0439\u0434\u0435\u043d');
        return env.ASSETS ? await env.ASSETS.fetch(req) : new Response('Not found', { status: 404 });
    }
    catch (e) {
        if (e instanceof AppError)
            return json({ error: { code: e.code, message: e.message, ...(e.fields ? { fields: e.fields } : {}) } }, e.status);
        // Do not expose SQL, Telegram payloads, API keys or stack traces.
        if (String(e).includes('UNIQUE'))
            return json({ error: { code: 'CONFLICT', message: '\u0417\u0430\u043f\u0438\u0441\u044c \u0443\u0436\u0435 \u0441\u0443\u0449\u0435\u0441\u0442\u0432\u0443\u0435\u0442.' } }, 409);
        if (String(e).includes('FOREIGN KEY'))
            return json({ error: { code: 'REFERENCE_INVALID', message: '\u0421\u0432\u044f\u0437\u0430\u043d\u043d\u044b\u0435 \u0434\u0430\u043d\u043d\u044b\u0435 \u0438\u0437\u043c\u0435\u043d\u0438\u043b\u0438\u0441\u044c. \u041e\u0431\u043d\u043e\u0432\u0438\u0442\u0435 \u044d\u043a\u0440\u0430\u043d.' } }, 409);
        return json({ error: { code: 'BACKEND_UNAVAILABLE', message: '\u0421\u0435\u0440\u0432\u0438\u0441 \u0432\u0440\u0435\u043c\u0435\u043d\u043d\u043e \u043d\u0435\u0434\u043e\u0441\u0442\u0443\u043f\u0435\u043d. \u041f\u043e\u0432\u0442\u043e\u0440\u0438\u0442\u0435 \u043f\u043e\u043f\u044b\u0442\u043a\u0443.' } }, 503);
    }
}
export default { fetch: (req: Request, env: Env) => handle(req, env) };
