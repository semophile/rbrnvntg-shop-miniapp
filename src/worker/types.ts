// Narrow structural D1 port, implemented by the actual Cloudflare binding.
// No global runtime polyfill is installed in production.
export type SqlValue = string | number | null;
export interface SqlResult<T = Record<string, unknown>> {
    success: boolean;
    results: T[];
    meta: {
        changes: number;
        rows_read?: number;
        rows_written?: number;
        [key: string]: unknown;
    };
}
export interface Statement {
    bind(...values: SqlValue[]): Statement;
    first<T = Record<string, unknown>>(column?: string): Promise<T | null>;
    all<T = Record<string, unknown>>(): Promise<SqlResult<T>>;
    run<T = Record<string, unknown>>(): Promise<SqlResult<T>>;
}
export interface Database {
    prepare(sql: string): Statement;
    batch<T = Record<string, unknown>>(queries: Statement[]): Promise<SqlResult<T>[]>;
}
export interface Env {
    DB: Database;
    ASSETS?: {
        fetch(request: Request): Promise<Response>;
    };
    APP_URL: string;
    BOT_TOKEN?: string;
    BOT_USERNAME?: string;
    SOURCE_CHANNEL_ID?: string;
    ADMIN_TELEGRAM_IDS?: string;
    TELEGRAM_WEBHOOK_SECRET?: string;
    IMAGEKIT_PRIVATE_KEY?: string;
    IMAGEKIT_PUBLIC_KEY?: string;
    IMAGEKIT_URL_ENDPOINT?: string;
    IMAGEKIT_UPLOAD_MODE?: 'server' | 'direct';
    RICH_MESSAGES?: 'auto' | 'plain';
}
export type Fetcher = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
