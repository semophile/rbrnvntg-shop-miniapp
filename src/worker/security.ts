import { AppError, assertRecord } from '../shared/errors.ts';
import type { Database, Env } from './types.ts';
export async function hmac(key: string | Uint8Array, data: string, algorithm: 'SHA-256' | 'SHA-1' = 'SHA-256') {
    const bytes = typeof key === 'string' ? new TextEncoder().encode(key) : key;
    const k = await crypto.subtle.importKey('raw', bytes as BufferSource, { name: 'HMAC', hash: algorithm }, false, ['sign']);
    return new Uint8Array(await crypto.subtle.sign('HMAC', k, new TextEncoder().encode(data)));
}
export const hex = (b: Uint8Array) => Array.from(b, x => x.toString(16).padStart(2, '0')).join('');
export function equal(a: string, b: string) { let diff = a.length ^ b.length; for (let i = 0; i < Math.max(a.length, b.length); i++)
    diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0); return diff === 0; }
export function isAdmin(id: string, env: Env) { return (env.ADMIN_TELEGRAM_IDS ?? '').split(',').map(s => s.trim()).filter(s => /^\d+$/.test(s)).includes(id); }
// Port of lib/auth/telegram.ts: official HMAC, duplicate-key rejection, bounded lifetime.
export async function validateInitData(raw: string, token: string, now = Date.now()) {
    if (!raw || raw.length > 16384)
        throw new AppError(401, 'AUTH_INVALID', '\u041e\u0442\u043a\u0440\u043e\u0439\u0442\u0435 \u043c\u0430\u0433\u0430\u0437\u0438\u043d \u0432 Telegram');
    const p = new URLSearchParams(raw);
    const seen = new Set<string>();
    for (const [k] of p) {
        if (seen.has(k))
            throw new AppError(401, 'AUTH_INVALID', 'Invalid auth data');
        seen.add(k);
    }
    const hash = p.get('hash') ?? '', date = p.get('auth_date') ?? '';
    if (!/^[0-9a-f]{64}$/i.test(hash) || !/^\d{1,12}$/.test(date))
        throw new AppError(401, 'AUTH_INVALID', 'Invalid signature');
    const check = [...p].filter(([k]) => k !== 'hash').sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0).map(([k, v]) => `${k}=${v}`).join('\n');
    const secret = await hmac('WebAppData', token);
    if (!equal(hex(await hmac(secret, check)), hash.toLowerCase()))
        throw new AppError(401, 'AUTH_INVALID', 'Invalid signature');
    const age = Math.floor(now / 1000) - Number(date);
    if (age > 3600 || age < -30)
        throw new AppError(401, 'AUTH_EXPIRED', '\u041f\u0435\u0440\u0435\u043e\u0442\u043a\u0440\u043e\u0439\u0442\u0435 Mini App: \u0441\u0440\u043e\u043a \u0432\u0445\u043e\u0434\u0430 \u0438\u0441\u0442\u0451\u043a');
    let u: Record<string, unknown>;
    try {
        u = assertRecord(JSON.parse(p.get('user') ?? ''));
    }
    catch {
        throw new AppError(401, 'AUTH_INVALID', 'Invalid user');
    }
    if ((typeof u.id !== 'number' || !Number.isSafeInteger(u.id) || u.id <= 0) && !(typeof u.id === 'string' && /^[1-9]\d{0,15}$/.test(u.id)))
        throw new AppError(401, 'AUTH_INVALID', 'Invalid user');
    return { id: String(u.id) };
}
export async function requireAdmin(req: Request, env: Env, now = Date.now()) {
    if (!env.BOT_TOKEN)
        throw new AppError(503, 'AUTH_UNCONFIGURED', '\u0412\u0445\u043e\u0434 \u0430\u0434\u043c\u0438\u043d\u0438\u0441\u0442\u0440\u0430\u0442\u043e\u0440\u0430 \u0435\u0449\u0451 \u043d\u0435 \u043d\u0430\u0441\u0442\u0440\u043e\u0435\u043d');
    const header = req.headers.get('authorization') ?? '';
    const user = await validateInitData(header.startsWith('tma ') ? header.slice(4) : '', env.BOT_TOKEN, now);
    if (!isAdmin(user.id, env))
        throw new AppError(403, 'FORBIDDEN', '\u041d\u0435\u0442 \u043f\u0440\u0430\u0432 \u0430\u0434\u043c\u0438\u043d\u0438\u0441\u0442\u0440\u0430\u0442\u043e\u0440\u0430');
    return user;
}
export async function rateLimit(db: Database, key: string, limit: number, windowMs = 60000, now = Date.now()) {
    const row = await db.prepare(`INSERT INTO rate_limits(key,count,expires_at) VALUES(?,1,?) ON CONFLICT(key) DO UPDATE SET count=CASE WHEN rate_limits.expires_at<=? THEN 1 ELSE rate_limits.count+1 END,expires_at=CASE WHEN rate_limits.expires_at<=? THEN excluded.expires_at ELSE rate_limits.expires_at END RETURNING count`).bind(key, now + windowMs, now, now).first<{
        count: number;
    }>();
    if (row && row.count > limit)
        throw new AppError(429, 'RATE_LIMIT', '\u0421\u043b\u0438\u0448\u043a\u043e\u043c \u0447\u0430\u0441\u0442\u043e. \u041f\u043e\u0434\u043e\u0436\u0434\u0438\u0442\u0435 \u043c\u0438\u043d\u0443\u0442\u0443.');
}
export async function readBytes(req: Request, max: number) {
    const declared = Number(req.headers.get('content-length'));
    if (declared > max)
        throw new AppError(413, 'TOO_LARGE', '\u0424\u0430\u0439\u043b \u0441\u043b\u0438\u0448\u043a\u043e\u043c \u0431\u043e\u043b\u044c\u0448\u043e\u0439');
    if (!req.body)
        return new Uint8Array();
    const reader = req.body.getReader();
    let total = 0;
    const chunks: Uint8Array[] = [];
    try {
        while (true) {
            const { value, done } = await reader.read();
            if (done)
                break;
            total += value.length;
            if (total > max) {
                await reader.cancel();
                throw new AppError(413, 'TOO_LARGE', 'Payload too large');
            }
            chunks.push(value);
        }
    }
    finally {
        reader.releaseLock();
    }
    const result = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
        result.set(chunk, offset);
        offset += chunk.length;
    }
    return result;
}
export async function readJson(req: Request, max = 65536): Promise<unknown> {
    if (!req.headers.get('content-type')?.startsWith('application/json'))
        throw new AppError(415, 'CONTENT_TYPE', 'Expected application/json');
    const bytes = await readBytes(req, max);
    try {
        return JSON.parse(new TextDecoder().decode(bytes));
    }
    catch {
        throw new AppError(400, 'INVALID_JSON', 'Invalid JSON');
    }
}
