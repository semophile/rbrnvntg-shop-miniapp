export class AppError extends Error {
    constructor(public status: number, public code: string, message: string, public fields?: Record<string, string>) {
        super(message);
        this.name = 'AppError';
    }
}
export const invalid = (field: string, message = '\u041f\u0440\u043e\u0432\u0435\u0440\u044c\u0442\u0435 \u0437\u043d\u0430\u0447\u0435\u043d\u0438\u0435') => new AppError(400, 'VALIDATION', message, { [field]: message });
export function assertRecord(input: unknown): Record<string, unknown> {
    if (!input || typeof input !== 'object' || Array.isArray(input))
        throw invalid('body');
    return input as Record<string, unknown>;
}
export function str(v: unknown, field: string, max = 100, min = 0) {
    if (typeof v !== 'string' || v.trim().length < min || v.length > max || /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(v))
        throw invalid(field);
    return v.trim();
}
export function int(v: unknown, field: string, min = 0, max = Number.MAX_SAFE_INTEGER): number {
    if (typeof v !== 'number' || !Number.isSafeInteger(v) || v < min || v > max)
        throw invalid(field);
    return v;
}
export function oneOf<T extends string>(v: unknown, choices: readonly T[], field: string): T {
    if (typeof v !== 'string' || !choices.includes(v as T))
        throw invalid(field);
    return v as T;
}
export function uuid(v: unknown, field = 'id') {
    const s = str(v, field, 36, 36);
    if (!/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(s))
        throw invalid(field);
    return s;
}
