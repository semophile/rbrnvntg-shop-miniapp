export const MAX_PRODUCT_IMAGE_BYTES = 8 * 1024 * 1024;
export const MAX_PRODUCT_IMAGES = 8;
export const IMAGE_SIZE_ERROR = 'Фото должно быть непустым и не больше 8 МБ. Выберите файл меньшего размера.';
export const IMAGE_TYPE_ERROR = 'Разрешены только фотографии JPEG, PNG, WebP и AVIF.';
export const imageExtensions = new Map([
    ['image/jpeg', 'jpg'], ['image/png', 'png'], ['image/webp', 'webp'], ['image/avif', 'avif'],
]);
export function validateImageMetadata(file: {
    size: number;
    type: string;
}) {
    if (!Number.isSafeInteger(file.size) || file.size < 1 || file.size > MAX_PRODUCT_IMAGE_BYTES)
        throw new Error(IMAGE_SIZE_ERROR);
    if (!imageExtensions.has(file.type))
        throw new Error(IMAGE_TYPE_ERROR);
}
export function actualImageMime(bytes: Uint8Array) {
    if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff)
        return 'image/jpeg';
    if (bytes.length >= 8 && bytes.slice(0, 8).every((byte, index) => byte === [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a][index]))
        return 'image/png';
    const ascii = new TextDecoder('ascii').decode(bytes.slice(0, 16));
    if (ascii.startsWith('RIFF') && ascii.slice(8, 12) === 'WEBP')
        return 'image/webp';
    if (ascii.slice(4, 12).includes('ftypavif') || ascii.slice(4, 12).includes('ftypavis'))
        return 'image/avif';
    return null;
}
