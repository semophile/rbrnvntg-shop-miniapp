import React, { useEffect } from 'react';
import { useStore } from '../core/useStore.ts';
import { getTelegramWebApp, setTelegramColors } from '../core/telegram.ts';
import { Link, navigate } from '../core/navigation.tsx';
import { AdminScreen } from './AdminScreen.tsx';
import { Loading, Notice } from './ui.tsx';
import './admin.css';

export function AdminApp() {
    const { store, error, reload } = useStore();
    useEffect(() => {
        document.documentElement.dataset.ui = 'admin';
        setTelegramColors('#0B0A0C');
        const app = getTelegramWebApp();
        const back = () => navigate('/');
        app?.BackButton?.show(); app?.BackButton?.onClick(back);
        return () => { delete document.documentElement.dataset.ui; app?.BackButton?.offClick(back); };
    }, []);
    return <><a className="skip-link" href="#main">К содержимому</a><div className="site-shell admin-shell">
        <header className="site-header"><Link href="/" className="wordmark"><img src="/brand/logo-silver.png" alt="rbrnvntg" width="2172" height="724"/></Link><span>Управление магазином</span></header>
        <main id="main">{error ? <Notice message={error} retry={reload}/> : !store ? <Loading/> : <AdminScreen store={store} onStoreChanged={reload}/>}</main>
    </div></>;
}

