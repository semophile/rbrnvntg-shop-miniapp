import { AppError, assertRecord } from '../shared/errors.ts';
import type { StoreSettings } from '../shared/model.ts';
import type { Env, Fetcher } from '../worker/types.ts';
import type { MediaStorage } from '../media/storage.ts';
import { equal, isAdmin, readJson } from '../worker/security.ts';
import { template, type MessageTemplate } from './rich.ts';
interface ApiResult {
    ok: boolean;
    result?: unknown;
    error_code?: number;
    description?: string;
    parameters?: {
        retry_after?: number;
    };
}
export class TelegramTransport {
    constructor(private token: string, private request: Fetcher = fetch) { }
    async call(method: string, payload: unknown): Promise<ApiResult> {
        let r: Response;
        try {
            r = await this.request(`https://api.telegram.org/bot${this.token}/${method}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload), signal: AbortSignal.timeout(12000), redirect: 'error' });
        }
        catch {
            throw new AppError(503, 'TELEGRAM_AMBIGUOUS', 'Unknown Telegram delivery result');
        }
        try {
            const v = await r.json() as ApiResult;
            if (typeof v.ok !== 'boolean')
                throw new Error();
            return v;
        }
        catch {
            throw new AppError(503, 'TELEGRAM_AMBIGUOUS', 'Invalid Telegram response');
        }
    }
    async getFile(fileId: string) {
        if (!/^[A-Za-z0-9_-]{1,256}$/.test(fileId))
            throw new AppError(400, 'TELEGRAM_FILE_ID', 'Invalid Telegram file id');
        const result = await this.call('getFile', { file_id: fileId });
        if (!result.ok || !result.result || typeof result.result !== 'object' || typeof (result.result as { file_path?: unknown }).file_path !== 'string')
            throw new AppError(502, 'TELEGRAM_FILE', 'Telegram file is unavailable');
        return (result.result as { file_path: string }).file_path;
    }
    async downloadFile(filePath: string) {
        if (!/^[A-Za-z0-9_./-]{1,512}$/.test(filePath) || filePath.includes('..'))
            throw new AppError(502, 'TELEGRAM_FILE', 'Invalid Telegram file path');
        let response: Response;
        try {
            response = await this.request(`https://api.telegram.org/file/bot${this.token}/${filePath}`, { signal: AbortSignal.timeout(25000), redirect: 'error' });
        }
        catch {
            throw new AppError(503, 'TELEGRAM_FILE_AMBIGUOUS', 'Telegram file download result is unknown');
        }
        if (!response.ok)
            throw new AppError(503, 'TELEGRAM_FILE', 'Telegram file download failed');
        const length = Number(response.headers.get('content-length') ?? 0);
        if (length > 8388608)
            throw new AppError(413, 'IMAGE_TOO_LARGE', 'Image is too large');
        return new Uint8Array(await response.arrayBuffer());
    }
    async send(chatId: number, t: MessageTemplate, plain = false) {
        if (!plain) {
            const r = await this.call('sendRichMessage', { chat_id: chatId, rich_message: { blocks: t.blocks } });
            if (r.ok)
                return;
            const fallback = (r.error_code === 400 && /rich|block|button|media|photo|unsupported|not supported/i.test(r.description ?? '')) || (r.error_code === 404 && /method|not found/i.test(r.description ?? ''));
            if (!fallback)
                this.error(r);
        }
        const r = await this.call('sendMessage', { chat_id: chatId, text: t.text, parse_mode: 'HTML', reply_markup: { inline_keyboard: t.keyboard }, link_preview_options: { is_disabled: true } });
        if (!r.ok)
            this.error(r);
    }
    private error(r: ApiResult): never { if (r.error_code === 429) {
        const e = new AppError(429, 'TELEGRAM_RATE_LIMIT', String(Math.min(86400, Math.max(1, r.parameters?.retry_after ?? 60))));
        throw e;
    } throw new AppError(502, 'TELEGRAM_REJECTED', `Telegram API ${r.error_code ?? 'error'}`); }
}
export async function webhook(req: Request, env: Env, settings: () => Promise<StoreSettings>, request: Fetcher = fetch, now = Date.now(), media?: MediaStorage) {
    const secret = env.TELEGRAM_WEBHOOK_SECRET;
    if (!secret || !/^[A-Za-z0-9_-]{12,256}$/.test(secret) || !env.BOT_TOKEN)
        throw new AppError(503, 'BOT_UNCONFIGURED', 'Bot not configured');
    if (!equal(req.headers.get('X-Telegram-Bot-Api-Secret-Token') ?? '', secret))
        throw new AppError(401, 'WEBHOOK_SECRET', 'Invalid webhook secret');
    const update = assertRecord(await readJson(req, 65536));
    const id = update.update_id;
    if (typeof id !== 'number' || !Number.isSafeInteger(id) || id < 0)
        throw new AppError(400, 'INVALID_UPDATE', 'Invalid update');
    if (update.callback_query) {
        const { handleForwardAction } = await import('./forwarded.ts');
        return handleForwardAction(assertRecord(update.callback_query), env, request);
    }
    if (update.channel_post || update.edited_channel_post) return { ok: true };
    if (!update.message)
        return { ok: true };
    const m = assertRecord(update.message), chat = assertRecord(m.chat), from = m.from ? assertRecord(m.from) : {};
    if ((m.forward_origin || m.forward_date) && chat.type === 'private' && isAdmin(String(from.id), env)) {
        if (!media) throw new AppError(503, 'MEDIA_UNCONFIGURED', 'Import storage is unavailable');
        const { importForward } = await import('./forwarded.ts');
        return { ok: true, ...await importForward(m, env, media, request, now) };
    }
    if (typeof chat.id !== 'number' || !Number.isSafeInteger(chat.id) || typeof m.text !== 'string')
        return { ok: true };
    const match = m.text.match(/^\/(start|catalog|help|admin)(?:@([A-Za-z0-9_]+))?(?:\s|$)/);
    if (!match)
        return { ok: true };
    if (match[2] && match[2].toLowerCase() !== env.BOT_USERNAME?.toLowerCase())
        return { ok: true };
    if (match[1] === 'admin' && (chat.type !== 'private' || !isAdmin(String(from.id), env)))
        return { ok: true };
    // Resolve DB/config before claiming: a transient failure here is safely retried by Telegram.
    const t = template(match[1], await settings(), env.APP_URL, chat.type === 'private');
    const claimed = await env.DB.prepare("INSERT INTO telegram_updates(update_id,state,created_at) VALUES(?,'SENDING',?) ON CONFLICT(update_id) DO UPDATE SET state='SENDING',created_at=excluded.created_at WHERE telegram_updates.state='RETRY' AND telegram_updates.retry_at<=?").bind(id, now, now).run();
    if (!claimed.meta.changes) {
        const row = await env.DB.prepare('SELECT state,retry_at FROM telegram_updates WHERE update_id=?').bind(id).first<{
            state: string;
            retry_at: number;
        }>();
        if (row?.state === 'RETRY')
            throw new AppError(503, 'TELEGRAM_BACKOFF', 'Retry later');
        return { ok: true };
    }
    try {
        await new TelegramTransport(env.BOT_TOKEN, request).send(chat.id, t, env.RICH_MESSAGES === 'plain');
        await env.DB.prepare("UPDATE telegram_updates SET state='SENT' WHERE update_id=?").bind(id).run();
    }
    catch (e) {
        if (e instanceof AppError && e.code === 'TELEGRAM_RATE_LIMIT') {
            await env.DB.prepare("UPDATE telegram_updates SET state='RETRY',retry_at=? WHERE update_id=?").bind(now + Number(e.message) * 1000, id).run();
            throw new AppError(503, 'TELEGRAM_BACKOFF', 'Retry later');
        }
        await env.DB.prepare('UPDATE telegram_updates SET state=? WHERE update_id=?').bind(e instanceof AppError && e.code === 'TELEGRAM_REJECTED' ? 'FAILED' : 'AMBIGUOUS', id).run();
        // Acknowledging ambiguous sends avoids duplicate customer messages. Inspect operational ledger manually.
    }
    return { ok: true };
}
