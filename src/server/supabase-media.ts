import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { AppError } from '../shared/errors.ts';
import { actualImageMime, MAX_PRODUCT_IMAGE_BYTES } from '../shared/image-policy.ts';
import type { MediaStorage, StoredImage, UploadSpec } from '../media/storage.ts';
import { STORE_MEDIA_BUCKET } from '../shared/deployment.ts';

export const RBRNVNTG_BUCKET = STORE_MEDIA_BUCKET;
const objectPattern = /^[0-9a-f-]{36}\/[0-9a-f-]{36}\.(jpg|png|webp|avif)$/i;

function objectPath(filePath: string): string {
    const relative = filePath.startsWith('/kirka/') ? filePath.slice('/kirka/'.length) : filePath;
    if (!objectPattern.test(relative))
        throw new AppError(400, 'MEDIA_PATH', 'Invalid RBRNVNTG media path');
    return relative;
}

function dimensions(bytes: Uint8Array, mime: string): { width: number; height: number } | null {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    if (mime === 'image/png' && bytes.length >= 24)
        return { width: view.getUint32(16), height: view.getUint32(20) };
    if (mime === 'image/jpeg') {
        for (let offset = 2; offset + 8 < bytes.length;) {
            if (bytes[offset] !== 0xff) { offset++; continue; }
            const marker = bytes[offset + 1];
            if (marker === 0xd8 || marker === 0xd9) { offset += 2; continue; }
            if (offset + 4 > bytes.length) break;
            const length = view.getUint16(offset + 2);
            if (length < 2 || offset + 2 + length > bytes.length) break;
            if ((marker >= 0xc0 && marker <= 0xc3) || (marker >= 0xc5 && marker <= 0xc7) || (marker >= 0xc9 && marker <= 0xcb) || (marker >= 0xcd && marker <= 0xcf))
                return { width: view.getUint16(offset + 7), height: view.getUint16(offset + 5) };
            offset += 2 + length;
        }
    }
    if (mime === 'image/webp' && bytes.length >= 30) {
        const kind = new TextDecoder('ascii').decode(bytes.subarray(12, 16));
        const uint24le = (offset: number) => bytes[offset] | (bytes[offset + 1] << 8) | (bytes[offset + 2] << 16);
        if (kind === 'VP8X') return { width: uint24le(24) + 1, height: uint24le(27) + 1 };
        if (kind === 'VP8L' && bytes[20] === 0x2f)
            return { width: 1 + bytes[21] + ((bytes[22] & 0x3f) << 8), height: 1 + (bytes[22] >> 6) + (bytes[23] << 2) + ((bytes[24] & 0x0f) << 10) };
        if (kind === 'VP8 ' && bytes[23] === 0x9d && bytes[24] === 0x01 && bytes[25] === 0x2a)
            return { width: view.getUint16(26, true) & 0x3fff, height: view.getUint16(28, true) & 0x3fff };
    }
    if (mime === 'image/avif') {
        const ascii = new TextDecoder('ascii').decode(bytes);
        let offset = ascii.indexOf('ispe');
        while (offset >= 4) {
            const boxSize = view.getUint32(offset - 4);
            if (boxSize >= 20 && offset + 16 <= bytes.length)
                return { width: view.getUint32(offset + 8), height: view.getUint32(offset + 12) };
            offset = ascii.indexOf('ispe', offset + 4);
        }
    }
    return null;
}

export class SupabaseMediaStorage implements MediaStorage {
    private readonly service: SupabaseClient;
    private readonly publicKey: string;
    private inspected: { path: string; image: StoredImage; bytes: Uint8Array } | null = null;

    constructor(readonly url: string, serviceKey: string, anonKey: string) {
        if (!/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(url) || !serviceKey || !anonKey)
            throw new Error('Supabase Storage configuration is incomplete');
        this.service = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
        this.publicKey = anonKey;
    }

    private bucket() { return this.service.storage.from(RBRNVNTG_BUCKET); }

    async authorize(spec: UploadSpec) {
        const path = objectPath(spec.filePath);
        const { data, error } = await this.bucket().createSignedUploadUrl(path);
        if (error || !data)
            throw new AppError(503, 'MEDIA_PROVIDER', 'Cannot authorize image upload');
        return { endpoint: data.signedUrl, fields: { provider: 'supabase', url: this.url, anonKey: this.publicKey, bucket: RBRNVNTG_BUCKET, path, token: data.token, fileId: path } };
    }

    async upload(spec: UploadSpec, bytes: Uint8Array): Promise<StoredImage> {
        const path = objectPath(spec.filePath);
        const size = dimensions(bytes, spec.mime);
        if (bytes.length !== spec.size || bytes.length > MAX_PRODUCT_IMAGE_BYTES || actualImageMime(bytes) !== spec.mime || !size || size.width < 1 || size.height < 1 || size.width * size.height > 100000000)
            throw new AppError(400, 'IMAGE_INVALID', 'Invalid image format, size or dimensions');
        const { error } = await this.bucket().upload(path, bytes, { contentType: spec.mime, upsert: false });
        if (error)
            throw new AppError(503, 'UPLOAD_REJECTED', 'Supabase Storage upload failed');
        return { provider: 'supabase', providerFileId: path, filePath: spec.filePath, size: bytes.length, mime: spec.mime, ...size };
    }

    async inspect(id: string): Promise<StoredImage> {
        const path = objectPath(id);
        const { data: info, error: infoError } = await this.bucket().info(path);
        if (infoError || !info)
            throw new AppError(404, 'MEDIA_ID', 'Image not found');
        const { data: blob, error } = await this.bucket().download(path);
        if (error || !blob)
            throw new AppError(503, 'MEDIA_PROVIDER', 'Image download failed');
        const bytes = new Uint8Array(await blob.arrayBuffer());
        const mime = info.contentType ?? '';
        const size = dimensions(bytes, mime);
        if (bytes.length !== info.size || bytes.length > MAX_PRODUCT_IMAGE_BYTES || actualImageMime(bytes) !== mime || !size || size.width < 1 || size.height < 1 || size.width * size.height > 100000000)
            throw new AppError(400, 'IMAGE_INVALID', 'Invalid stored image');
        const image: StoredImage = { provider: 'supabase', providerFileId: path, filePath: `/kirka/${path}`, size: bytes.length, mime, ...size };
        this.inspected = { path, image, bytes };
        return image;
    }

    async verify(image: StoredImage, spec: UploadSpec): Promise<void> {
        const path = objectPath(spec.filePath);
        if (this.inspected?.path !== path)
            await this.inspect(path);
        const checked = this.inspected!;
        if (image.provider !== 'supabase' || image.providerFileId !== path || image.filePath !== spec.filePath || image.size !== spec.size || image.mime !== spec.mime || checked.image.width !== image.width || checked.image.height !== image.height || actualImageMime(checked.bytes) !== spec.mime)
            throw new AppError(400, 'IMAGE_INVALID', 'Image metadata mismatch');
    }

    async delivery(image: Pick<StoredImage, 'filePath'>, _kind: 'thumb' | 'detail' | 'original'): Promise<string> {
        const { data, error } = await this.bucket().createSignedUrl(objectPath(image.filePath), 3600);
        if (error || !data)
            throw new AppError(503, 'MEDIA_PROVIDER', 'Cannot sign image URL');
        return data.signedUrl;
    }

    async delete(id: string): Promise<void> {
        const path = objectPath(id);
        const { error } = await this.bucket().remove([path]);
        if (error)
            throw new AppError(503, 'MEDIA_PROVIDER', 'Cannot remove image');
    }
    async deletePrepared(spec: UploadSpec): Promise<void> {
        await this.delete(spec.filePath);
    }
}
