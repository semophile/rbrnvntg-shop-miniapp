import type { Fetcher, Env } from '../worker/types.ts';
import { AppError } from '../shared/errors.ts';
import { actualImageMime, imageExtensions, MAX_PRODUCT_IMAGE_BYTES } from '../shared/image-policy.ts';
import { hmac, hex } from '../worker/security.ts';
export interface StoredImage {
    provider: string;
    providerFileId: string;
    filePath: string;
    size: number;
    mime: string;
    width: number;
    height: number;
    isPrivate?: boolean;
}
export interface UploadSpec {
    id: string;
    filePath: string;
    size: number;
    mime: string;
    expiresAt: number;
}
export interface UploadAuthorization {
    endpoint: string;
    fields: Record<string, string>;
}
export interface MediaStorage {
    authorize(spec: UploadSpec): Promise<UploadAuthorization>;
    upload(spec: UploadSpec, bytes: Uint8Array): Promise<StoredImage>;
    inspect(id: string): Promise<StoredImage>;
    verify(image: StoredImage, spec: UploadSpec): Promise<void>;
    delivery(image: Pick<StoredImage, 'filePath'>, kind: 'thumb' | 'detail' | 'original'): Promise<string>;
    delete(id: string): Promise<void>;
    // Optional exact-path cleanup for a direct upload whose completion never arrived.
    deletePrepared?(spec: UploadSpec): Promise<void>;
}
const base64url = (s: string) => btoa(s).replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
export class ImageKitStorage implements MediaStorage {
    private readonly endpoint: string;
    constructor(private env: Env, private request: Fetcher = fetch, private now = Date.now()) {
        this.endpoint = (env.IMAGEKIT_URL_ENDPOINT ?? '').replace(/\/$/, '');
    }
    private requireConfig() {
        if (!this.env.IMAGEKIT_PRIVATE_KEY || !/^https:\/\/ik\.imagekit\.io\/[A-Za-z0-9_-]+$/.test(this.endpoint))
            throw new AppError(503, 'MEDIA_UNCONFIGURED', '\u041d\u0430\u0441\u0442\u0440\u043e\u0439\u0442\u0435 ImageKit \u043f\u0435\u0440\u0435\u0434 \u0437\u0430\u0433\u0440\u0443\u0437\u043a\u043e\u0439 \u0444\u043e\u0442\u043e');
    }
    private async api(path: string, init: RequestInit = {}) {
        this.requireConfig();
        let response: Response;
        try {
            response = await this.request(`https://api.imagekit.io/v1/${path}`, { ...init, headers: { ...init.headers, authorization: `Basic ${btoa(this.env.IMAGEKIT_PRIVATE_KEY + ':')}` }, signal: AbortSignal.timeout(12000), redirect: 'error' });
        }
        catch {
            throw new AppError(503, 'MEDIA_NETWORK', 'ImageKit \u0432\u0440\u0435\u043c\u0435\u043d\u043d\u043e \u043d\u0435\u0434\u043e\u0441\u0442\u0443\u043f\u0435\u043d');
        }
        if (!response.ok)
            throw new AppError(response.status === 404 ? 404 : 503, 'MEDIA_PROVIDER', `ImageKit HTTP ${response.status}`);
        return response;
    }
    private uploadFields(spec: UploadSpec) {
        const slash = spec.filePath.lastIndexOf('/');
        return { fileName: spec.filePath.slice(slash + 1), folder: spec.filePath.slice(0, slash), useUniqueFileName: 'false', overwriteFile: 'false', isPrivateFile: 'true' };
    }
    async authorize(spec: UploadSpec) {
        this.requireConfig();
        if (!this.env.IMAGEKIT_PUBLIC_KEY)
            throw new AppError(503, 'MEDIA_UNCONFIGURED', 'ImageKit public key required');
        const fields = this.uploadFields(spec);
        // V2 is explicitly opt-in while ImageKit labels it beta. All parameters are signed.
        const header = base64url(JSON.stringify({ alg: 'HS256', typ: 'JWT', kid: this.env.IMAGEKIT_PUBLIC_KEY }));
        const payload = base64url(JSON.stringify({ ...fields, iat: Math.floor(this.now / 1000), exp: Math.floor(spec.expiresAt / 1000) }));
        const sig = await hmac(this.env.IMAGEKIT_PRIVATE_KEY!, `${header}.${payload}`);
        const signature = btoa(String.fromCharCode(...sig)).replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
        return { endpoint: 'https://upload.imagekit.io/api/v2/files/upload', fields: { ...fields, token: `${header}.${payload}.${signature}` } };
    }
    async upload(spec: UploadSpec, bytes: Uint8Array) {
        this.requireConfig();
        if (bytes.byteLength !== spec.size || actualImageMime(bytes) !== spec.mime || bytes.length > MAX_PRODUCT_IMAGE_BYTES)
            throw new AppError(400, 'IMAGE_INVALID', '\u041d\u0435\u0432\u0435\u0440\u043d\u044b\u0439 \u0444\u043e\u0440\u043c\u0430\u0442 \u0438\u043b\u0438 \u0440\u0430\u0437\u043c\u0435\u0440 \u0444\u043e\u0442\u043e');
        const form = new FormData();
        const fields = this.uploadFields(spec);
        for (const [k, v] of Object.entries(fields))
            form.set(k, v);
        form.set('file', new Blob([bytes as BlobPart], { type: spec.mime }), fields.fileName);
        let r: Response;
        try {
            r = await this.request('https://upload.imagekit.io/api/v1/files/upload', { method: 'POST', headers: { authorization: `Basic ${btoa(this.env.IMAGEKIT_PRIVATE_KEY + ':')}` }, body: form, signal: AbortSignal.timeout(25000), redirect: 'error' });
        }
        catch {
            throw new AppError(503, 'UPLOAD_AMBIGUOUS', '\u0420\u0435\u0437\u0443\u043b\u044c\u0442\u0430\u0442 \u0437\u0430\u0433\u0440\u0443\u0437\u043a\u0438 \u043d\u0435\u0438\u0437\u0432\u0435\u0441\u0442\u0435\u043d. \u041f\u0440\u043e\u0432\u0435\u0440\u044c\u0442\u0435 ImageKit.');
        }
        if (!r.ok)
            throw new AppError(503, 'UPLOAD_REJECTED', `ImageKit HTTP ${r.status}`);
        const p = await r.json() as Record<string, unknown>;
        return this.parse(p);
    }
    private parse(p: Record<string, unknown>): StoredImage {
        if (typeof p.fileId !== 'string' || typeof p.filePath !== 'string' || typeof p.size !== 'number')
            throw new AppError(503, 'MEDIA_RESPONSE', 'Unexpected ImageKit response');
        // Provider mime may be absent in upload response; inspect obtains authoritative metadata.
        const ext = p.filePath.split('.').pop();
        const mime = typeof p.mime === 'string' ? p.mime : ext === 'jpg' ? 'image/jpeg' : `image/${ext}`;
        return { provider: 'imagekit', providerFileId: p.fileId, filePath: p.filePath, size: p.size, mime, width: Number(p.width), height: Number(p.height), isPrivate: p.isPrivateFile === true };
    }
    async inspect(id: string) {
        if (!/^[A-Za-z0-9_-]{1,100}$/.test(id))
            throw new AppError(400, 'MEDIA_ID', 'Invalid file ID');
        return this.parse(await (await this.api(`files/${encodeURIComponent(id)}/details`)).json() as Record<string, unknown>);
    }
    async delivery(image: Pick<StoredImage, 'filePath'>, kind: 'thumb' | 'detail' | 'original') {
        this.requireConfig();
        if (!/^\/kirka\/[a-f0-9-]+\/[a-f0-9-]+\.(jpg|png|webp|avif)$/.test(image.filePath))
            throw new AppError(503, 'MEDIA_PATH', 'Invalid stored path');
        const transform = kind === 'thumb' ? '/tr:w-600,h-750,c-at_max,q-80,f-auto' : kind === 'detail' ? '/tr:w-1600,c-at_max,q-85,f-auto' : '/tr:orig-true';
        const path = transform + image.filePath;
        const expiry = Math.floor(this.now / 1000) + 3600;
        const signature = hex(await hmac(this.env.IMAGEKIT_PRIVATE_KEY!, path.slice(1) + expiry, 'SHA-1'));
        return `${this.endpoint}${path}?ik-t=${expiry}&ik-s=${signature}`;
    }
    async verify(image: StoredImage, spec: UploadSpec) {
        if (image.filePath !== spec.filePath || image.size !== spec.size || image.size > MAX_PRODUCT_IMAGE_BYTES || !imageExtensions.has(image.mime) || image.mime !== spec.mime || !image.isPrivate || !Number.isFinite(image.width) || !Number.isFinite(image.height) || image.width < 1 || image.height < 1 || image.width * image.height > 100000000)
            throw new AppError(400, 'IMAGE_INVALID', 'ImageKit metadata mismatch');
        // Private original signed URL, not a client-selected URL. Stop after a small prefix.
        const url = await this.delivery(image, 'original');
        const r = await this.request(url, { headers: { range: 'bytes=0-255' }, signal: AbortSignal.timeout(12000), redirect: 'error' });
        if (!r.ok || !r.body)
            throw new AppError(503, 'MEDIA_VERIFY', 'Cannot read original image');
        const reader = r.body.getReader();
        const header = new Uint8Array(256);
        let used = 0;
        try {
            while (used < 256) {
                const { done, value } = await reader.read();
                if (done)
                    break;
                const part = value.subarray(0, 256 - used);
                header.set(part, used);
                used += part.length;
            }
        }
        finally {
            await reader.cancel();
        }
        if (actualImageMime(header.subarray(0, used)) !== spec.mime)
            throw new AppError(400, 'IMAGE_INVALID', 'Image signature mismatch');
    }
    async delete(id: string) { if (!/^[A-Za-z0-9_-]{1,100}$/.test(id))
        throw new AppError(400, 'MEDIA_ID', 'Invalid file ID'); try {
        await this.api(`files/${encodeURIComponent(id)}`, { method: 'DELETE' });
    }
    catch (e) {
        if (e instanceof AppError && e.status === 404)
            return;
        throw e;
    } }
}
