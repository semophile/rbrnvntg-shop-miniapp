import React from 'react';
import './launch-loading.css';
export function LaunchLoading() {
 return <div className="launch-loading" role="status" aria-live="polite" aria-label="Загружаем каталог"><div className="launch-loading-mark"><img src="/brand/logo-silver.png" width="2172" height="724" alt="rbrnvntg"/><span className="launch-loading-glow" aria-hidden="true"/></div><div className="launch-loading-track" aria-hidden="true"><span/></div><p>Загружаем каталог</p></div>;
}

