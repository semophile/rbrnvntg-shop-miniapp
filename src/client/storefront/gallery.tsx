// Adapted from Kittysells ProductGallery: native scroll snap, keyboard controls,
// image order preserved, reduced motion and separate full-size view.
import React, { useRef, useState } from 'react';
import type { MediaAsset } from '../../shared/model.ts';
import { Icon, Modal, Picture } from './ui.tsx';
import { t } from '../core/i18n.ts';
export function Gallery({ images, title }: {
    images: MediaAsset[];
    title: string;
}) {
    const [index, setIndex] = useState(0), [zoom, setZoom] = useState<number | null>(null);
    const strip = useRef<HTMLDivElement>(null);
    function go(i: number) { const el = strip.current; if (!el)
        return; el.scrollTo({ left: el.clientWidth * i, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); setIndex(i); }
    if (!images.length)
        return <Picture alt={title} className="gallery-placeholder"/>;
    return <section className="gallery" aria-label={t.photos}>
 <div ref={strip} className="gallery-strip" onScroll={() => { const el = strip.current; if (el)
        setIndex(Math.round(el.scrollLeft / el.clientWidth)); }}>
 {images.map((im, i) => <button type="button" key={im.id} className="gallery-slide" onClick={() => setZoom(i)} aria-label={`${t.zoom} ${i + 1}`}><Picture src={im.url} alt={im.alt || `${title}, ${i + 1}`} eager={i === 0}/></button>)}
 </div><div className="gallery-controls"><button className="icon-button reverse" type="button" disabled={index === 0} onClick={() => go(index - 1)} aria-label={t.prev}><Icon name="arrow"/></button><span>{index + 1} / {images.length}</span><button className="icon-button" type="button" disabled={index >= images.length - 1} onClick={() => go(index + 1)} aria-label={t.next}><Icon name="arrow"/></button></div>
 {zoom !== null && <Modal title={`${t.photos} ${zoom + 1} / ${images.length}`} onClose={() => setZoom(null)}><div className="zoom-scroll"><img src={images[zoom].url} alt={images[zoom].alt || title} className="zoom-image"/></div><div className="row"><button className="button secondary" disabled={zoom === 0} onClick={() => setZoom(zoom - 1)}>{t.prev}</button><button className="button secondary" disabled={zoom === images.length - 1} onClick={() => setZoom(zoom + 1)}>{t.next}</button></div></Modal>}
 </section>;
}
