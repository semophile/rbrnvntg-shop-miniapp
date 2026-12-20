import React from 'react';
import { formatPrice } from '../../shared/model.ts';
import { useCatalogController } from '../core/useCatalogController.ts';
import { Link } from '../core/navigation.tsx';
import { Picture } from './ui.tsx';

export function HomeAvailability() {
    const catalog = useCatalogController({
        view: 'available',
        params: new URLSearchParams({ sort: 'newest' }),
        onParamsChange: () => undefined,
    });
    const products = catalog.products.slice(0, 4);
    return <section className="home-availability" aria-labelledby="home-availability-title">
        <div className="home-availability-heading"><h2 id="home-availability-title">Наличие</h2><Link href="/?view=available">Смотреть всё <span aria-hidden="true">→</span></Link></div>
        {products.length > 0 ? <div className="product-grid">{products.map(product => <Link className="product-card" href={'/product/' + product.slug} key={product.id}><div className="card-photo"><Picture src={product.images[0]?.thumbnailUrl} alt={product.images[0]?.alt || product.title}/></div><div className="card-body"><h3>{product.title}</h3><p className="card-price">{formatPrice(product.priceMinor)}</p></div></Link>)}</div>
            : catalog.loading ? <div className="home-product-loading" aria-label="Загружаем вещи"><span/><span/></div>
            : <p className="home-product-empty">{catalog.error ? 'Не удалось загрузить наличие.' : 'Пока нет опубликованных вещей.'} {catalog.error && <button type="button" onClick={catalog.retry}>Повторить</button>}</p>}
    </section>;
}
