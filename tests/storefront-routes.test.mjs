import test from 'node:test';
import assert from 'node:assert/strict';
import { resolvePage } from '../src/client/storefront/routes.ts';
import { isNavigationActive, navigationItems } from '../src/client/storefront/navigation.ts';
test('storefront pages are independent of menu membership and filters retain active navigation', () => {
    const url = value => new URL(value, 'https://store.example');
    assert.equal(resolvePage(url('/contact')).kind, 'contacts');
    assert.deepEqual(resolvePage(url('/')), { kind: 'catalog', view: 'available' });
    assert.equal(navigationItems.some(item => item.label === 'Главная'), false);
    assert.equal(isNavigationActive('/?view=available', url('/')), true);
    assert.equal(navigationItems.some(item => item.href === '/contact'), false);
    assert.equal(resolvePage(url('/product/stable-slug')).kind, 'product');
    assert.equal(resolvePage(url('/unknown')).kind, 'not-found');
    assert.equal(isNavigationActive('/?view=available', url('/?view=available&q=coat&size=M')), true);
    assert.equal(isNavigationActive('/', url('/?view=available&q=coat')), false);
    assert.equal(isNavigationActive('/?view=catalog', url('/?view=available')), false);
});
