import React from 'react';
import { formatPrice, type Product } from '../../shared/model.ts';
import { Badge, Picture } from './ui.tsx';

/** Unsaved editor snapshot, deliberately no public fetch or purchase action. */
export function ProductPreview({ product: p }: { product: Product }) {
    return <article className="admin-preview">
        <p>Предпросмотр данных товара</p><h2>{p.title || 'Без названия'}</h2>
        <Badge sold={p.status === 'SOLD'}/><p>{p.publication}</p><strong>{formatPrice(p.priceMinor)}</strong>
        <dl>{[['Категория', p.categoryTitle], ['Бренд', p.brand], ['Размер', p.size], ['Размеры на выбор', p.sizeOptions.join(' / ')], ['Состояние', p.condition]].filter(([, value]) => value).map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
        <p className="admin-preview-description">{p.description}</p>
        <div className="admin-preview-images">{p.images.length ? p.images.map(image => <figure key={image.id}><Picture src={image.url} alt={image.alt || p.title}/><figcaption>{image.alt}</figcaption></figure>) : <Picture alt={p.title}/>}</div>
        <p className="muted">Показаны текущие поля и порядок фотографий. Оформление витрины задаётся отдельно. Покупка из предпросмотра недоступна.</p>
    </article>;
}
