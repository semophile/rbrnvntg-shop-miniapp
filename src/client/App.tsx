import React, { lazy, Suspense, useEffect } from 'react';
import { useLocation, navigate } from './core/navigation.tsx';
import { initializeTelegram } from './core/telegram.ts';
import { LaunchLoading } from './storefront/LaunchLoading.tsx';

const Storefront = lazy(() => import('./storefront/App.tsx').then(m => ({ default: m.App })));
const Admin = lazy(() => import('./admin/AdminApp.tsx').then(m => ({ default: m.AdminApp })));

/** Composition only: no customer shell, theme, page list or navigation UI. */
export function App() {
    const url = useLocation();
    useEffect(() => initializeTelegram(), []);
    const token = url.searchParams.get('tgWebAppStartParam') ?? url.searchParams.get('startapp');
    const adminLaunch = url.pathname === '/' && token === 'admin';
    useEffect(() => { if (adminLaunch) navigate('/admin', true); }, [adminLaunch]);
    const admin = url.pathname === '/admin' || url.pathname.startsWith('/admin/') || adminLaunch;
    return <Suspense fallback={admin ? <p role="status">Загрузка…</p> : <LaunchLoading/>}>{admin ? <Admin/> : <Storefront/>}</Suspense>;
}
