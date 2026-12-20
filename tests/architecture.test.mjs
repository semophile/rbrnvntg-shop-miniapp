import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';

function files(dir) {
    return readdirSync(dir, { withFileTypes: true }).flatMap(e => e.isDirectory() ? files(path.join(dir, e.name)) : [path.join(dir, e.name)]);
}
test('ARCH core/admin/server cannot import a concrete storefront, core has no presentation', () => {
    for (const dir of ['src/client/core', 'src/client/admin', 'src/server', 'src/worker', 'src/telegram', 'src/shared']) {
        for (const file of files(dir).filter(p => /\.tsx?$/.test(p))) {
            const source = readFileSync(file, 'utf8');
            const imports = [...source.matchAll(/(?:from\s*|import\s*\(?\s*)['"]([^'"]+)['"]/g)].map(m => m[1]);
            for (const imported of imports) {
                const target = path.resolve(path.dirname(file), imported).replaceAll('\\', '/');
                assert.doesNotMatch(target, /\/client\/storefront\//, `${file} -> ${imported}`);
                if (dir === 'src/client/core') assert.doesNotMatch(target, /\/admin\/|\.css$/, `${file} -> ${imported}`);
            }
            if (dir === 'src/client/core') assert.doesNotMatch(source, /kirka|#0B0A0C|className=["']|<div|<main|<nav/i, file);
        }
    }
});
test('ARCH each presentation owns its CSS; shared CSS has no customer composition', () => {
    const common = files('src/client/styles').map(p => readFileSync(p, 'utf8')).join('\n');
    // shadcn base tokens (including --accent) are shared primitives, not a storefront composition.
    assert.doesNotMatch(common, /product-grid|product-card|bottom-nav|site-header|font-family/);
    const admin = readFileSync('src/client/admin/admin.css', 'utf8');
    assert.doesNotMatch(admin, /product-grid|product-card|bottom-nav|home-screen|hero-asset|storefront/);
    const storefront = readFileSync('src/client/storefront/styles.css', 'utf8');
    assert.doesNotMatch(storefront, /admin-product|admin-toolbar|editor-save/);
    assert.match(admin, /data-ui="admin"/);
    assert.match(storefront, /data-ui="storefront"/);
});
test('ARCH proof storefront uses the public controllers, never original customer JSX', () => {
    const proof = readFileSync('e2e/proof-storefront/App.tsx', 'utf8');
    assert.match(proof, /useCatalogController/); assert.match(proof, /useProductController/);
    assert.doesNotMatch(proof, /client\/storefront|CatalogScreen|ProductScreen|product-card|bottom-nav/);
});
