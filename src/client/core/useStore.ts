import { useEffect, useState } from 'react';
import type { StoreResponse } from '../../shared/model.ts';
import { api, errorText } from './api.ts';
export function useStore() {
    const [store, setStore] = useState<StoreResponse | null>(null);
    const [error, setError] = useState('');
    const [revision, setRevision] = useState(0);
    useEffect(() => {
        const abort = new AbortController(); setError('');
        api<StoreResponse>('/api/store', { signal: abort.signal }).then(s => {
            if (!abort.signal.aborted) { setStore(s); document.title = s.settings.storeTitle; }
        }).catch(e => { if (!abort.signal.aborted) setError(errorText(e)); });
        return () => abort.abort();
    }, [revision]);
    return { store, error, loading: !store && !error, reload: () => setRevision(n => n + 1) };
}
