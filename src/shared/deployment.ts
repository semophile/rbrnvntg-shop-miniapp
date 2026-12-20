// One deployment owns one namespace. This contains no credentials.
export const STORE_NAMESPACE = 'rbrnvntg';
export const STORE_MEDIA_BUCKET = `${STORE_NAMESPACE}-product-images`;
export const STORE_DATABASE_ROLE = `${STORE_NAMESPACE}_app`;

export function isStoreUploadTarget(url: string, bucket: unknown): boolean {
    try {
        const origin = new URL(url);
        return origin.protocol === 'https:' && /^[a-z0-9]+\.supabase\.co$/.test(origin.hostname)
            && !origin.username && !origin.password && !origin.port
            && origin.pathname === '/' && !origin.search && !origin.hash
            && bucket === STORE_MEDIA_BUCKET;
    } catch { return false; }
}
