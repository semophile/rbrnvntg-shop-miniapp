import type { StoreSettings } from '../shared/model.ts';
export interface RichButton {
    text: string;
    style?: 'primary' | 'success' | 'danger' | 'link';
    url?: string;
    web_app?: {
        url: string;
    };
}
export type RichBlock = {
    type: 'heading';
    text: string;
    size: number;
} | {
    type: 'paragraph';
    text: string;
} | {
    type: 'buttons';
    buttons: RichButton[];
};
export interface MessageTemplate {
    blocks: RichBlock[];
    text: string;
    keyboard: ({
        text: string;
        url?: string;
        web_app?: {
            url: string;
        };
    })[][];
}
export const escapeHtml = (s: string) => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
export function template(command: string, settings: StoreSettings, appUrl: string, privateChat: boolean): MessageTemplate {
    const view = (path: string) => new URL(path, appUrl).toString();
    const appButton = (text: string, path: string): RichButton => ({ text, style: 'primary', ...(privateChat ? { web_app: { url: view(path) } } : { url: view(path) }) });
    const open = '\u041e\u0442\u043a\u0440\u044b\u0442\u044c \u043c\u0430\u0433\u0430\u0437\u0438\u043d', available = '\u0410\u043a\u0442\u0443\u0430\u043b\u044c\u043d\u043e\u0435 \u043d\u0430\u043b\u0438\u0447\u0438\u0435', catalog = '\u041a\u0430\u0442\u0430\u043b\u043e\u0433';
    let text = settings.description;
    let buttons: RichButton[][];
    if (command === 'admin') {
        text = '\u0423\u043f\u0440\u0430\u0432\u043b\u0435\u043d\u0438\u0435 \u043c\u0430\u0433\u0430\u0437\u0438\u043d\u043e\u043c';
        buttons = [[appButton(text, '/admin')]];
    }
    else if (command === 'catalog') {
        text = '\u041d\u0430\u043b\u0438\u0447\u0438\u0435 \u0438 \u0430\u0440\u0445\u0438\u0432 \u0432\u0435\u0449\u0435\u0439 \u0432 \u043e\u0434\u043d\u043e\u043c \u043c\u0435\u0441\u0442\u0435.';
        buttons = [[appButton(available, '/?view=available')], [appButton(catalog, '/?view=catalog')]];
    }
    else if (command === 'help') {
        text = '1. \u041e\u0442\u043a\u0440\u043e\u0439\u0442\u0435 \u043c\u0430\u0433\u0430\u0437\u0438\u043d \u0438 \u0432\u044b\u0431\u0435\u0440\u0438\u0442\u0435 \u0432\u0435\u0449\u044c.\n2. \u041d\u0430\u0436\u043c\u0438\u0442\u0435 \u00ab\u041a\u0443\u043f\u0438\u0442\u044c\u00bb.\n3. \u041f\u0440\u043e\u0432\u0435\u0440\u044c\u0442\u0435 \u0438 \u043e\u0442\u043f\u0440\u0430\u0432\u044c\u0442\u0435 \u0441\u043e\u043e\u0431\u0449\u0435\u043d\u0438\u0435 \u043f\u0440\u043e\u0434\u0430\u0432\u0446\u0443.\n\u041a\u043d\u043e\u043f\u043a\u0430 \u043d\u0435 \u0440\u0435\u0437\u0435\u0440\u0432\u0438\u0440\u0443\u0435\u0442 \u0442\u043e\u0432\u0430\u0440. SOLD \u2014 \u0432\u0435\u0449\u044c \u0443\u0436\u0435 \u043f\u0440\u043e\u0434\u0430\u043d\u0430.';
        buttons = [[appButton(open, '/')], [{ text: '\u0421\u0432\u044f\u0437\u0430\u0442\u044c\u0441\u044f', url: settings.managerUrl }]];
    }
    else
        buttons = [[appButton(open, '/')], [{ text: '\u041a\u0430\u043d\u0430\u043b', url: settings.channelUrl }, { text: '\u041e\u0442\u0437\u044b\u0432\u044b', url: settings.reviewsUrl }]];
    return { blocks: [{ type: 'heading', text: settings.storeTitle, size: 2 }, { type: 'paragraph', text }, ...buttons.map(row => ({ type: 'buttons' as const, buttons: row }))], text: `<b>${escapeHtml(settings.storeTitle)}</b>\n\n${escapeHtml(text)}`, keyboard: buttons.map(row => row.map(({ text, url, web_app }) => ({ text, ...(url ? { url } : {}), ...(web_app ? { web_app } : {}) }))) };
}
