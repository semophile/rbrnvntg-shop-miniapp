import React from 'react';
import type { StoreResponse } from '../../shared/model.ts';
import { storeConfig } from '../../shared/store.config.ts';
import { getTelegramWebApp, openTelegramUrl } from '../core/telegram.ts';
import { Icon, Notice } from './ui.tsx';
import { content } from './content.ts';

const destinations = [
 { label: 'Связь', setting: 'managerUrl', image: content.contactImages.manager },
 { label: 'Отзывы', setting: 'reviewsUrl', image: content.contactImages.reviews },
 { label: 'Канал', setting: 'channelUrl', image: content.contactImages.channel },
] as const;

export function Reviews({ store, error, retry }: { store: StoreResponse | null; error: string; retry: () => void }) {
    return <section className="reviews-page" aria-label="Отзывы и контакты">
        <h1 className="visually-hidden">Отзывы</h1>
        {error && <Notice message={error} retry={retry}/>}
        <div className="service-list">{destinations.map(({ label, setting, image }, index) => {
            const url = store?.settings[setting] || ({ channelUrl: storeConfig.channelUrl, managerUrl: storeConfig.supportContact, reviewsUrl: storeConfig.reviewsUrl })[setting];
            const contents = <><img src={image} alt="" loading={index === 0 ? 'eager' : 'lazy'} decoding="async"/><span className="service-overlay"><span className="service-index">0{index + 1}</span><span className="service-name">{label}</span><Icon name="arrow" size={24}/></span></>;
            return url ? <a className="service-tile artwork-tile" key={setting} href={url} target="_blank" rel="noopener noreferrer" onClick={event => { if (getTelegramWebApp()) { event.preventDefault(); openTelegramUrl(url); } }} aria-label={`Открыть ${label.toLowerCase()}`}>{contents}</a>
                : <div className="service-tile is-disabled artwork-tile" key={setting} aria-disabled="true" aria-label={`${label}: ссылка пока не указана`}>{contents}</div>;
        })}</div>
    </section>;
}




