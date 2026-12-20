import { handle } from '../.build/worker/index.js';
import { PostgresDatabase } from '../.build/server/postgres.js';
import { SupabaseMediaStorage } from '../.build/server/supabase-media.js';

let database = null;
let media = null;

function required(name) {
    const value = process.env[name]?.trim();
    if (!value)
        throw new Error(`Missing ${name}`);
    return value;
}

function environment() {
    // Every Preview deployment has a different verified host. Its admin origin
    // and edit links must follow that host, while Production keeps APP_URL.
    const previewUrl = process.env.VERCEL_ENV === 'preview' && process.env.VERCEL_URL
        ? `https://${process.env.VERCEL_URL}/` : null;
    const appUrl = new URL(previewUrl ?? required('APP_URL'));
    if (appUrl.protocol !== 'https:' || appUrl.username || appUrl.password || appUrl.search || appUrl.hash || appUrl.pathname !== '/')
        throw new Error('APP_URL must be an HTTPS origin');
    database ??= new PostgresDatabase(required('DATABASE_URL'));
    return {
        DB: database,
        APP_URL: appUrl.origin + '/',
        BOT_TOKEN: process.env.BOT_TOKEN?.trim(),
        BOT_USERNAME: process.env.BOT_USERNAME?.trim()?.replace(/^@/, ''),
        SOURCE_CHANNEL_ID: process.env.SOURCE_CHANNEL_ID?.trim(),
        ADMIN_TELEGRAM_IDS: process.env.ADMIN_TELEGRAM_IDS?.trim(),
        TELEGRAM_WEBHOOK_SECRET: process.env.TELEGRAM_WEBHOOK_SECRET?.trim(),
        IMAGEKIT_UPLOAD_MODE: 'direct',
        RICH_MESSAGES: process.env.RICH_MESSAGES === 'plain' ? 'plain' : 'auto',
    };
}

export default {
    async fetch(request) {
        try {
            const env = environment();
            media ??= new SupabaseMediaStorage(required('SUPABASE_URL'), required('SUPABASE_SERVICE_ROLE_KEY'), required('SUPABASE_ANON_KEY'));
            const url = new URL(request.url);
            const route = url.searchParams.get('__store_path');
            if (route === null || !/^[a-zA-Z0-9/_-]*$/.test(route))
                return Response.json({ error: { code: 'NOT_FOUND', message: 'Маршрут не найден' } }, { status: 404 });
            url.pathname = `/api/${route}`;
            url.searchParams.delete('__store_path');
            const forwarded = new Request(url, {
                method: request.method,
                headers: request.headers,
                body: request.method === 'GET' || request.method === 'HEAD' ? undefined : request.body,
                ...(request.body ? { duplex: 'half' } : {}),
            });
            return handle(forwarded, env, { media });
        }
        catch {
            return Response.json({ error: { code: 'BACKEND_UNAVAILABLE', message: 'Сервис временно недоступен' } }, { status: 503 });
        }
    },
};
