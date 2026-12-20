import React, { useEffect, useRef, useState } from 'react';
import { t } from '../core/i18n.ts';
export function BrandMark({ compact = false }: { compact?: boolean }) {
    return <svg className={`brand-mark${compact ? ' is-compact' : ''}`} viewBox="0 0 112 16" fill="none" aria-hidden="true" focusable="false"><path d="M1 8C24 8 26 2 49 8M63 8C86 2 88 8 111 8" stroke="currentColor" strokeWidth="1"/><path d="m56 3 5 5-5 5-5-5 5-5Z" stroke="currentColor" strokeWidth="1"/></svg>;
}
export function Icon({ name, size = 20 }: {
    name: 'arrow' | 'search' | 'plus' | 'close' | 'moon' | 'share' | 'check' | 'grid' | 'settings' | 'sort' | 'home' | 'bag' | 'message' | 'send';
    size?: number;
}) {
    const paths = { home: 'M3 11l9-8 9 8M5 10v11h5v-7h4v7h5V10', bag: 'M5 7h14l2 14H3L5 7M8 8V6a4 4 0 0 1 8 0v2', message: 'M21 11a9 9 0 0 1-9 9H4l-2 2 1-7a9 9 0 1 1 18-4M8 11h.01M12 11h.01M16 11h.01', send: 'M22 2L9 15M22 2l-7 20-6-7-7-6L22 2', arrow: 'M5 12h14M13 6l6 6-6 6', search: 'M21 21l-5-5M10 18a8 8 0 1 0 0-16 8 8 0 0 0 0 16', plus: 'M12 5v14M5 12h14', close: 'M6 6l12 12M18 6L6 18', moon: 'M20 15.5A9 9 0 0 1 8.5 4 9 9 0 1 0 20 15.5', share: 'M12 16V3M7 8l5-5 5 5M5 13v7h14v-7', check: 'M5 12l4 4L19 6', grid: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z', settings: 'M5 3v10m0 4v4M12 3v3m0 4v11M19 3v10m0 4v4M3 15a2 2 0 1 0 4 0 2 2 0 1 0-4 0M10 8a2 2 0 1 0 4 0 2 2 0 1 0-4 0M17 15a2 2 0 1 0 4 0 2 2 0 1 0-4 0', sort: 'M3 5h12M3 10h9M3 15h6M18 21V8m-4 4 4-4 4 4' };
    return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={paths[name]}/></svg>;
}
export function Notice({ message, retry }: {
    message: string;
    retry?: () => void;
}) { return <div className="notice" role="alert"><p>{message}</p>{retry && <button type="button" className="button secondary" onClick={retry}>{t.retry}</button>}</div>; }
export function Loading() { return <div className="loading" role="status"><span className="spinner"/>{t.loading}</div>; }
export function Modal({ children, onClose, title }: {
    children: React.ReactNode;
    onClose: () => void;
    title: string;
}) {
    const ref = useRef<HTMLDialogElement>(null);
    useEffect(() => { const d = ref.current; d?.showModal(); const previous = document.body.style.overflow; document.body.style.overflow = 'hidden'; return () => { d?.close(); document.body.style.overflow = previous; }; }, []);
    return <dialog ref={ref} className="modal" onCancel={e => { e.preventDefault(); onClose(); }} onClick={e => { if (e.target === ref.current)
        onClose(); }} aria-label={title}><div className="modal-content"><header className="row"><h2>{title}</h2><button type="button" className="icon-button" onClick={onClose} aria-label={t.close}><Icon name="close"/></button></header>{children}</div></dialog>;
}
export function Badge({ sold }: {
    sold: boolean;
}) { return <span className={`badge ${sold ? 'sold' : 'available'}`}>{sold ? 'Продано' : t.inStock}</span>; }
export function Field({ label, children, error }: {
    label: string;
    children: React.ReactNode;
    error?: string;
}) {
    const id = React.useId();
    const controls = React.Children.map(children, child => React.isValidElement<Record<string, unknown>>(child) && ['input', 'select', 'textarea'].includes(String(child.type)) ? React.cloneElement(child, { 'aria-labelledby': id, 'aria-describedby': error ? id + '-error' : undefined, 'aria-invalid': error ? true : undefined }) : child);
    return <label className="field"><span id={id}>{label}</span>{controls}{error && <small id={id + '-error'} className="field-error" role="alert">{error}</small>}</label>;
}
export function Picture({ src, alt, className = '', eager = false }: {
    src?: string;
    alt: string;
    className?: string;
    eager?: boolean;
}) {
    const [failed, setFailed] = useState(false);
    if (!src || failed)
        return <div className={`no-photo ${className}`} role="img" aria-label={alt}><BrandMark compact/><span>{t.noPhoto}</span></div>;
    return <img src={src} alt={alt} className={className} loading={eager ? 'eager' : 'lazy'} decoding="async" onError={() => setFailed(true)}/>;
}

