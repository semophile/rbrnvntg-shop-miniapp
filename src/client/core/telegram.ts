type Insets = {
    top: number;
    bottom: number;
    left: number;
    right: number;
};
type ButtonApi = {
    setText(text: string): ButtonApi;
    show(): ButtonApi;
    hide(): ButtonApi;
    enable(): ButtonApi;
    disable(): ButtonApi;
    showProgress(leaveActive?: boolean): ButtonApi;
    hideProgress(): ButtonApi;
    onClick(handler: () => void): ButtonApi;
    offClick(handler: () => void): ButtonApi;
};
type StorageApi = {
    getItem(key: string, callback: (error: string | null, value?: string) => void): void;
    setItem(key: string, value: string, callback?: (error: string | null, stored?: boolean) => void): void;
};
export type TelegramWebApp = {
    initData: string;
    version: string;
    platform: string;
    colorScheme: 'light' | 'dark';
    themeParams: Record<string, string>;
    isFullscreen?: boolean;
    safeAreaInset?: Insets;
    contentSafeAreaInset?: Insets;
    BackButton: {
        show(): void;
        hide(): void;
        onClick(handler: () => void): void;
        offClick(handler: () => void): void;
    };
    MainButton: ButtonApi;
    SecondaryButton?: ButtonApi;
    HapticFeedback?: {
        impactOccurred(style: 'light' | 'medium' | 'heavy' | 'rigid' | 'soft'): void;
        notificationOccurred(type: 'error' | 'success' | 'warning'): void;
        selectionChanged(): void;
    };
    DeviceStorage?: StorageApi;
    CloudStorage?: StorageApi;
    ready(): void;
    expand(): void;
    close(): void;
    isVersionAtLeast(version: string): boolean;
    setHeaderColor(color: string): void;
    setBackgroundColor(color: string): void;
    setBottomBarColor?(color: string): void;
    requestFullscreen?(): void;
    exitFullscreen?(): void;
    openTelegramLink(url: string): void;
    openLink(url: string): void;
    requestContact?(callback?: (granted: boolean) => void): void;
    requestWriteAccess?(callback?: (granted: boolean) => void): void;
    addToHomeScreen?(): void;
    checkHomeScreenStatus?(callback: (status: 'unsupported' | 'unknown' | 'added' | 'missed') => void): void;
    shareMessage?(id: string, callback?: (sent: boolean) => void): void;
    downloadFile?(params: {
        url: string;
        file_name: string;
    }, callback?: (accepted: boolean) => void): void;
    showAlert(message: string, callback?: () => void): void;
    showConfirm(message: string, callback?: (confirmed: boolean) => void): void;
    onEvent(event: string, handler: () => void): void;
    offEvent(event: string, handler: () => void): void;
};
declare global {
    interface Window {
        Telegram?: {
            WebApp: TelegramWebApp;
        };
    }
}
export function getTelegramWebApp() {
    if (typeof window === 'undefined')
        return undefined;
    const app = window.Telegram?.WebApp;
    return !app || app.platform === 'unknown' ? undefined : app;
}
function applyInsets(prefix: string, insets?: Insets) {
    if (!insets)
        return;
    for (const side of ['top', 'right', 'bottom', 'left'] as const)
        document.documentElement.style.setProperty(`--tg-${prefix}-inset-${side}`, `${insets[side]}px`);
}
export function initializeTelegram() {
    const webApp = getTelegramWebApp();
    if (!webApp)
        return;
    const sync = () => {
        document.documentElement.dataset.telegramTheme = webApp.colorScheme;
        applyInsets('safe-area', webApp.safeAreaInset);
        applyInsets('content-safe-area', webApp.contentSafeAreaInset);
    };
    sync();
    webApp.onEvent('themeChanged', sync);
    webApp.onEvent('safeAreaChanged', sync);
    webApp.onEvent('contentSafeAreaChanged', sync);
    webApp.expand();
    webApp.ready();
    return () => { webApp.offEvent('themeChanged', sync); webApp.offEvent('safeAreaChanged', sync); webApp.offEvent('contentSafeAreaChanged', sync); };
}
/** Optional UI-owned chrome colors; initialization imposes no palette. */
export function setTelegramColors(background: string, header = background, bottom = background) {
    const app = getTelegramWebApp();
    if (app?.isVersionAtLeast('6.1')) {
        app.setHeaderColor(header); app.setBackgroundColor(background);
    }
    if (app?.isVersionAtLeast('7.10')) app.setBottomBarColor?.(bottom);
}
export function haptic(kind: 'tap' | 'success' | 'error' = 'tap') {
    const app = getTelegramWebApp();
    const api = app?.isVersionAtLeast('6.1') ? app.HapticFeedback : undefined;
    if (api) {
        if (kind === 'tap')
            api.impactOccurred('light');
        else
            api.notificationOccurred(kind);
        return;
    }
    // Keep the small feedback useful in a normal mobile browser preview too.
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator)
        navigator.vibrate(kind === 'tap' ? 8 : kind === 'success' ? [8, 24, 8] : [18, 24, 18]);
}
export function openTelegramUrl(url: string) { const api = getTelegramWebApp(); if (api && url.startsWith('https://t.me/'))
    api.openTelegramLink(url);
else
    window.open(url, '_blank', 'noopener,noreferrer'); }
export async function savePreference(key: string, value: string) {
    const app = getTelegramWebApp();
    const storage = app?.isVersionAtLeast('9.0') ? app.DeviceStorage : undefined;
    if (storage)
        return new Promise<void>((resolve) => storage.setItem(key, value, () => resolve()));
    try {
        localStorage.setItem(`store:${key}`, value);
    }
    catch { /* optional preference */ }
}
export async function loadPreference(key: string) {
    const app = getTelegramWebApp();
    const storage = app?.isVersionAtLeast('9.0') ? app.DeviceStorage : undefined;
    if (storage)
        return new Promise<string | null>((resolve) => storage.getItem(key, (_error, value) => resolve(value ?? null)));
    try {
        return localStorage.getItem(`store:${key}`);
    }
    catch {
        return null;
    }
}
export async function sharePreparedMessage(preparedId: string, fallbackUrl: string) {
    const api = getTelegramWebApp();
    if (api?.shareMessage && api.isVersionAtLeast('8.0'))
        return new Promise<boolean>((resolve) => api.shareMessage!(preparedId, resolve));
    if (navigator.share) {
        await navigator.share({ title: document.title, url: fallbackUrl });
        return true;
    }
    await navigator.clipboard.writeText(fallbackUrl);
    api?.showAlert('Ссылка скопирована');
    return false;
}
export function downloadTelegramFile(url: string, fileName: string) {
    const api = getTelegramWebApp();
    if (api?.downloadFile && api.isVersionAtLeast('8.0')) {
        api.downloadFile({ url, file_name: fileName });
        return;
    }
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = fileName;
    anchor.rel = 'noopener';
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
}

