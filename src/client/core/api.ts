import { getTelegramWebApp } from './telegram.ts';
import { t } from './i18n.ts';
export class ApiError extends Error {
    constructor(public status: number, public code: string, message: string, public fields?: Record<string, string>) { super(message); }
}
export async function api<T>(path: string, options: {
    method?: string;
    body?: unknown;
    raw?: Blob;
    signal?: AbortSignal;
} = {}): Promise<T> {
    if (!path.startsWith('/api/'))
        throw new Error('Only same-origin API paths allowed');
    const auth = path.startsWith('/api/admin/') ? getTelegramWebApp()?.initData : '';
    const headers: Record<string, string> = { ...(auth ? { authorization: `tma ${auth}` } : {}) };
    let body: BodyInit | undefined;
    if (options.raw) {
        body = options.raw;
        headers['content-type'] = options.raw.type;
    }
    else if (options.body !== undefined) {
        body = JSON.stringify(options.body);
        headers['content-type'] = 'application/json';
    }
    const controller = new AbortController();
    const abort = () => controller.abort();
    if (options.signal?.aborted)
        abort();
    else
        options.signal?.addEventListener('abort', abort, { once: true });
    const timeout = setTimeout(abort, options.raw ? 40000 : 15000);
    try {
        const r = await fetch(path, { method: options.method ?? 'GET', headers, body, cache: 'no-store', signal: controller.signal });
        const data = await r.json().catch(() => { throw new ApiError(r.status, 'RESPONSE', t.unknownError); });
        if (!r.ok)
            throw new ApiError(r.status, data.error?.code ?? 'ERROR', data.error?.message ?? t.unknownError, data.error?.fields);
        return data as T;
    }
    catch (e) {
        if (options.signal?.aborted || e instanceof ApiError)
            throw e;
        throw new ApiError(0, 'NETWORK', t.unknownError);
    }
    finally {
        clearTimeout(timeout);
        options.signal?.removeEventListener('abort', abort);
    }
}
export const errorText = (error: unknown) => error instanceof Error ? error.message : t.unknownError;
