import { existsSync, mkdirSync } from 'node:fs';
import { readFile, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { AppError } from '../shared/errors.ts';
import { actualImageMime, imageExtensions, MAX_PRODUCT_IMAGE_BYTES } from '../shared/image-policy.ts';
import type { MediaStorage, StoredImage, UploadSpec } from '../media/storage.ts';

const idPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const storedPathPattern = /^\/kirka\/[0-9a-f-]+\/([0-9a-f-]+)\.(jpg|png|webp|avif)$/i;

function uint24le(bytes: Uint8Array, offset: number): number {
    return bytes[offset] | (bytes[offset + 1] << 8) | (bytes[offset + 2] << 16);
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
        if (kind === 'VP8X') return { width: uint24le(bytes, 24) + 1, height: uint24le(bytes, 27) + 1 };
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

export class LocalMediaStorage implements MediaStorage {
    constructor(readonly root: string) {
        mkdirSync(root, { recursive: true, mode: 0o700 });
    }

    private paths(id: string, extension?: string) {
        if (!idPattern.test(id)) throw new AppError(400, 'MEDIA_ID', 'Invalid file ID');
        return { metadata: path.join(this.root, `${id}.json`), data: extension ? path.join(this.root, `${id}.${extension}`) : '' };
    }

    async authorize(): Promise<never> {
        throw new AppError(409, 'UPLOAD_MODE', 'Local media uses server uploads');
    }

    async upload(spec: UploadSpec, bytes: Uint8Array): Promise<StoredImage> {
        const match = spec.filePath.match(storedPathPattern);
        const extension = imageExtensions.get(spec.mime);
        const size = dimensions(bytes, spec.mime);
        if (!match || match[1] !== spec.id || match[2] !== extension || bytes.byteLength !== spec.size || bytes.byteLength > MAX_PRODUCT_IMAGE_BYTES || actualImageMime(bytes) !== spec.mime || !size || size.width < 1 || size.height < 1 || size.width * size.height > 100000000)
            throw new AppError(400, 'IMAGE_INVALID', 'Invalid image format, size or dimensions');
        const files = this.paths(spec.id, extension);
        if (existsSync(files.metadata) || existsSync(files.data))
            throw new AppError(409, 'MEDIA_EXISTS', 'Upload already exists');
        const image: StoredImage = { provider: 'local', providerFileId: spec.id, filePath: spec.filePath, size: bytes.length, mime: spec.mime, width: size.width, height: size.height };
        const temporary = `${files.data}.${crypto.randomUUID()}.tmp`;
        try {
            await writeFile(temporary, bytes, { flag: 'wx', mode: 0o600 });
            await rename(temporary, files.data);
            await writeFile(files.metadata, JSON.stringify(image), { flag: 'wx', mode: 0o600 });
            return image;
        }
        catch (error) {
            await Promise.all([rm(temporary, { force: true }), rm(files.data, { force: true }), rm(files.metadata, { force: true })]);
            throw error;
        }
    }

    async inspect(id: string): Promise<StoredImage> {
        const files = this.paths(id);
        let image: StoredImage;
        try { image = JSON.parse(await readFile(files.metadata, 'utf8')) as StoredImage; }
        catch (error) {
            if ((error as NodeJS.ErrnoException).code === 'ENOENT') throw new AppError(404, 'MEDIA_ID', 'File not found');
            throw new AppError(503, 'MEDIA_METADATA', 'Cannot read image metadata');
        }
        const match = image.filePath.match(storedPathPattern);
        if (image.provider !== 'local' || image.providerFileId !== id || !match || match[1] !== id || !imageExtensions.has(image.mime))
            throw new AppError(503, 'MEDIA_METADATA', 'Invalid image metadata');
        return image;
    }

    async verify(image: StoredImage, spec: UploadSpec): Promise<void> {
        if (image.provider !== 'local' || image.providerFileId !== spec.id || image.filePath !== spec.filePath || image.size !== spec.size || image.mime !== spec.mime)
            throw new AppError(400, 'IMAGE_INVALID', 'Image metadata mismatch');
        const extension = imageExtensions.get(image.mime);
        const bytes = new Uint8Array(await readFile(this.paths(image.providerFileId, extension).data));
        const size = dimensions(bytes, image.mime);
        if (bytes.length !== image.size || actualImageMime(bytes) !== image.mime || !size || size.width !== image.width || size.height !== image.height)
            throw new AppError(400, 'IMAGE_INVALID', 'Image contents changed');
    }

    async delivery(image: Pick<StoredImage, 'filePath'>): Promise<string> {
        const match = image.filePath.match(storedPathPattern);
        if (!match || !idPattern.test(match[1])) throw new AppError(503, 'MEDIA_PATH', 'Invalid stored path');
        return `/media/${match[1]}.${match[2]}`;
    }

    async delete(id: string): Promise<void> {
        const image = await this.inspect(id).catch(error => {
            if (error instanceof AppError && error.status === 404) return null;
            throw error;
        });
        if (!image) return;
        const extension = imageExtensions.get(image.mime);
        await Promise.all([rm(this.paths(id, extension).data, { force: true }), rm(this.paths(id).metadata, { force: true })]);
    }
}

export function localMediaFile(root: string, pathname: string): string | null {
    const match = pathname.match(/^\/media\/([0-9a-f-]+\.(?:jpg|png|webp|avif))$/i);
    if (!match || !idPattern.test(match[1].slice(0, match[1].lastIndexOf('.')))) return null;
    const candidate = path.resolve(root, match[1]);
    return path.dirname(candidate) === path.resolve(root) ? candidate : null;
}
