import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { handle, type Dependencies } from '../worker/index.ts';
import type { Env } from '../worker/types.ts';
import { LocalMediaStorage, localMediaFile } from './local-media.ts';
import { SqliteDatabase } from './sqlite.ts';

const MAX_REQUEST_BYTES = 9 * 1024 * 1024;
const MIME: Record<string, string> = {
    '.avif': 'image/avif', '.css': 'text/css; charset=utf-8', '.gif': 'image/gif',
    '.html': 'text/html; charset=utf-8', '.ico': 'image/x-icon', '.jpeg': 'image/jpeg',
    '.jpg': 'image/jpeg', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8',
    '.png': 'image/png', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.woff2': 'font/woff2',
};

function required(name: string): string {
    const value = process.env[name]?.trim();
    if (!value)
        throw new Error(`Missing ${name}`);
    return value;
}

function environment(database: SqliteDatabase): Env {
    const appUrl = new URL(required('APP_URL'));
    if (appUrl.protocol !== 'https:' || appUrl.username || appUrl.password || appUrl.search || appUrl.hash || appUrl.pathname !== '/')
        throw new Error('APP_URL must be an HTTPS origin');
    return {
        DB: database,
        APP_URL: appUrl.origin + '/',
        BOT_TOKEN: process.env.BOT_TOKEN?.trim(),
        BOT_USERNAME: process.env.BOT_USERNAME?.trim()?.replace(/^@/, ''),
        SOURCE_CHANNEL_ID: process.env.SOURCE_CHANNEL_ID?.trim(),
        ADMIN_TELEGRAM_IDS: process.env.ADMIN_TELEGRAM_IDS?.trim(),
        TELEGRAM_WEBHOOK_SECRET: process.env.TELEGRAM_WEBHOOK_SECRET?.trim(),
        IMAGEKIT_PRIVATE_KEY: process.env.IMAGEKIT_PRIVATE_KEY?.trim(),
        IMAGEKIT_PUBLIC_KEY: process.env.IMAGEKIT_PUBLIC_KEY?.trim(),
        IMAGEKIT_URL_ENDPOINT: process.env.IMAGEKIT_URL_ENDPOINT?.trim(),
        IMAGEKIT_UPLOAD_MODE: process.env.IMAGEKIT_UPLOAD_MODE === 'direct' ? 'direct' : 'server',
        RICH_MESSAGES: process.env.RICH_MESSAGES === 'plain' ? 'plain' : 'auto',
    };
}

async function requestBody(request: IncomingMessage): Promise<Uint8Array | undefined> {
    if (request.method === 'GET' || request.method === 'HEAD')
        return undefined;
    const declared = Number(request.headers['content-length'] ?? 0);
    if (Number.isFinite(declared) && declared > MAX_REQUEST_BYTES)
        throw Object.assign(new Error('Request body too large'), { status: 413 });
    const chunks: Buffer[] = [];
    let total = 0;
    for await (const chunk of request) {
        const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        total += buffer.length;
        if (total > MAX_REQUEST_BYTES)
            throw Object.assign(new Error('Request body too large'), { status: 413 });
        chunks.push(buffer);
    }
    return chunks.length ? Buffer.concat(chunks) : undefined;
}

async function webRequest(request: IncomingMessage, appUrl: string): Promise<Request> {
    const body = await requestBody(request);
    const requestBodyBuffer = body?.buffer.slice(body.byteOffset, body.byteOffset + body.byteLength) as ArrayBuffer | undefined;
    return new Request(new URL(request.url ?? '/', appUrl), {
        method: request.method,
        headers: request.headers as HeadersInit,
        body: requestBodyBuffer,
    });
}

async function sendWebResponse(response: Response, target: ServerResponse): Promise<void> {
    target.statusCode = response.status;
    response.headers.forEach((value, key) => target.setHeader(key, value));
    if (!response.body) {
        target.end();
        return;
    }
    const reader = response.body.getReader();
    for (;;) {
        const { done, value } = await reader.read();
        if (done)
            break;
        target.write(value);
    }
    target.end();
}

function safeStaticFile(staticRoot: string, pathname: string): string | null {
    let decoded: string;
    try {
        decoded = decodeURIComponent(pathname);
    }
    catch {
        return null;
    }
    if (decoded.includes('\0') || decoded.split('/').some(part => part === '..' || part.startsWith('.')))
        return null;
    const candidate = path.resolve(staticRoot, '.' + decoded);
    const relative = path.relative(staticRoot, candidate);
    if (relative.startsWith('..') || path.isAbsolute(relative))
        return null;
    return candidate;
}

function serveFile(file: string, request: IncomingMessage, response: ServerResponse): void {
    const stat = statSync(file);
    response.statusCode = 200;
    response.setHeader('content-type', MIME[path.extname(file).toLowerCase()] ?? 'application/octet-stream');
    response.setHeader('content-length', stat.size);
    response.setHeader('x-content-type-options', 'nosniff');
    response.setHeader('cache-control', path.basename(file) === 'index.html' ? 'no-cache' : 'public, max-age=3600');
    if (request.method === 'HEAD') {
        response.end();
        return;
    }
    createReadStream(file).pipe(response);
}

export function createApplicationServer(options: { databasePath?: string; staticDir?: string; dependencies?: Dependencies } = {}) {
    const databasePath = options.databasePath ?? required('DATABASE_PATH');
    const staticRoot = path.resolve(options.staticDir ?? process.env.STATIC_DIR?.trim() ?? 'dist');
    const uploadRoot = path.resolve(process.env.UPLOADS_PATH?.trim() || path.join(path.dirname(path.resolve(databasePath)), 'uploads'));
    const database = new SqliteDatabase(databasePath);
    const env = environment(database);
    const dependencies: Dependencies = { ...options.dependencies, media: options.dependencies?.media ?? new LocalMediaStorage(uploadRoot) };
    const server = createServer(async (request, response) => {
        const started = Date.now();
        let pathname = '/';
        try {
            pathname = new URL(request.url ?? '/', env.APP_URL).pathname;
            if (pathname === '/api' || pathname.startsWith('/api/')) {
                await sendWebResponse(await handle(await webRequest(request, env.APP_URL), env, dependencies), response);
            }
            else if (request.method === 'GET' || request.method === 'HEAD') {
                const media = localMediaFile(uploadRoot, pathname);
                const candidate = media ?? safeStaticFile(staticRoot, pathname === '/' ? '/index.html' : pathname);
                if (candidate && existsSync(candidate) && statSync(candidate).isFile())
                    serveFile(candidate, request, response);
                else if (!path.extname(pathname)) {
                    const fallback = path.join(staticRoot, 'index.html');
                    if (!existsSync(fallback))
                        throw Object.assign(new Error('Frontend build is missing'), { status: 503 });
                    serveFile(fallback, request, response);
                }
                else {
                    response.writeHead(404, { 'content-type': 'text/plain; charset=utf-8', 'x-content-type-options': 'nosniff' });
                    response.end('Not found');
                }
            }
            else {
                response.writeHead(405, { allow: 'GET, HEAD', 'content-type': 'text/plain; charset=utf-8' });
                response.end('Method not allowed');
            }
        }
        catch (error) {
            const status = typeof error === 'object' && error && 'status' in error ? Number(error.status) : 500;
            if (!response.headersSent)
                response.writeHead(status, { 'content-type': 'text/plain; charset=utf-8', 'x-content-type-options': 'nosniff' });
            response.end(status === 413 ? 'Request body too large' : 'Service unavailable');
        }
        finally {
            console.info(`${request.method ?? 'GET'} ${pathname} ${response.statusCode} ${Date.now() - started}ms`);
        }
    });
    server.on('close', () => database.close());
    return server;
}

function main(): void {
    const host = process.env.HOST?.trim() || '127.0.0.1';
    const port = Number(process.env.PORT?.trim() || '3000');
    if (!Number.isInteger(port) || port < 1 || port > 65535)
        throw new Error('PORT must be an integer from 1 to 65535');
    const server = createApplicationServer();
    server.listen(port, host, () => console.info(`rbrnvntg listening on http://${host}:${port}`));
    const stop = () => server.close(error => {
        if (error) {
            console.error('Graceful shutdown failed');
            process.exitCode = 1;
        }
    });
    process.once('SIGINT', stop);
    process.once('SIGTERM', stop);
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href)
    main();
