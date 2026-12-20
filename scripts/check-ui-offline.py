"""Offline component QA, not Vite/workerd E2E. No browser networking.
Uses actual React TSX transpiled with local TypeScript, a real SQLite test model,
and explicit test-only memory navigation/Telegram/media adapters.
"""
import base64
import json
import subprocess
import threading
import sys
from pathlib import Path
from urllib.parse import urlparse, parse_qs
from playwright.sync_api import sync_playwright, expect
ROOT = Path(__file__).resolve().parent.parent
process = subprocess.Popen(['node', '--experimental-sqlite', 'scripts/offline-model.mjs'], cwd=ROOT,
    stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True)
ready = json.loads(process.stdout.readline())
lock = threading.Lock()
checks, shots, errors = [], [], []
def request(payload):
    with lock:
        process.stdin.write(json.dumps(payload) + '\n')
        process.stdin.flush()
        return json.loads(process.stdout.readline())
def api(path, method='GET', body=None):
    payload = {'path': path, 'method': method, 'headers': {'authorization': 'tma ' + ready['auth'], 'content-type': 'application/json'}}
    if body is not None:
        payload['body'] = base64.b64encode(json.dumps(body).encode()).decode()
    r = request(payload)
    assert r['status'] < 400, r
    return json.loads(r['body'])
def passed(name):
    checks.append(name)
    print('PASS', name, flush=True)
BUNDLE = (ROOT/'.preview/memory-bundle.js').read_text()
CSS = '\n'.join((ROOT / name).read_text(encoding='utf-8') for name in ['src/client/styles/reset.css', 'src/client/styles/accessibility.css', 'src/client/admin/admin.css', 'src/client/storefront/styles.css'])
OUT = ROOT/'artifacts/qa'
OUT.mkdir(parents=True, exist_ok=True)
try:
    with sync_playwright() as w:
        browser = w.chromium.launch(executable_path='/usr/bin/chromium', headless=True, args=['--no-sandbox'])
        page = browser.new_page(viewport={'width': 390, 'height': 844}, device_scale_factor=1)
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.on('dialog', lambda d: d.accept())
        page.expose_function('modelRequest', request)
        page.set_content('<html lang="ru"><head><style>'+CSS+'</style></head><body><div id="root"></div></body></html>')
        page.evaluate('''auth=>{
            // Opaque about:blank lacks secure-context UUID API. Test-only shim.
            if(!crypto.randomUUID)crypto.randomUUID=()=> '10000000-1000-4000-8000-100000000000'.replace(/[018]/g,c=>(c^crypto.getRandomValues(new Uint8Array(1))[0]&15>>c/4).toString(16));
            window.fetch=async(path,o={})=>{let body;if(o.body){let bytes=o.body instanceof Blob?new Uint8Array(await o.body.arrayBuffer()):new TextEncoder().encode(o.body);let s='';for(const n of bytes)s+=String.fromCharCode(n);body=btoa(s);}const r=await window.modelRequest({path,method:o.method,headers:o.headers,body});return new Response(r.body,{status:r.status,headers:r.headers});};
            window.Telegram={WebApp:{initData:auth,version:'10.3',platform:'web',colorScheme:'light',themeParams:{},isVersionAtLeast:()=>true,ready(){},expand(){},setHeaderColor(){},setBackgroundColor(){},setBottomBarColor(){},onEvent(){},offEvent(){},BackButton:{show(){},hide(){},onClick(){},offClick(){}},openTelegramLink(url){window.__lastTelegramLink=url}}};
        }''', ready['auth'])
        page.add_script_tag(type='module', content=BUNDLE)
        page.wait_for_selector('.product-card', timeout=8000)
        t = page.evaluate('window.__qaT')
        def go(path, selector=None):
            page.evaluate('(path)=>window.__qaNavigate()(path)', path)
            page.wait_for_timeout(150)
            if selector:
                page.locator(selector).first.wait_for(state='visible', timeout=5000)
        assert page.locator('.product-card').count() == 4
        assert page.locator('.product-card .badge.sold').count() == 0
        go('/?view=catalog', '.product-card')
        assert page.locator('.product-card').count() == 6
        assert page.locator('.product-card .badge.sold').count() == 2
        passed('CAT-001/002 public availability and mixed archive')
        page.get_by_role('textbox', name=t['search']).fill('DENIM')
        page.get_by_role('button', name=t['find'], exact=True).click()
        page.wait_for_timeout(300)
        assert page.locator('.product-card').count() == 1
        passed('CAT-004 search filters actual SQL-backed list')
        go('/product/demo-item-1', '.product-detail')
        page.get_by_role('button', name=t['zoom']).first.click()
        expect(page.locator('dialog')).to_be_visible()
        page.keyboard.press('Escape')
        expect(page.locator('dialog')).to_have_count(0)
        passed('CAT-004 gallery zoom and Escape dismissal')
        page.get_by_role('button', name=t['buy'], exact=True).click()
        page.wait_for_selector('dialog textarea')
        link = page.evaluate('window.__lastTelegramLink')
        assert urlparse(link).path == '/kirkaStr', link
        draft = parse_qs(urlparse(link).query)['text'][0]
        assert 'demo-item-1' in draft and 'M' in draft
        page.get_by_role('button', name=t['copy'], exact=True).click()
        expect(page.get_by_text(t['copyFallback'], exact=True)).to_be_visible()
        page.keyboard.press('Escape')
        passed('BUY-001/002/003 draft recipient and manual clipboard fallback')
        go('/product/demo-item-3', '.sold-banner')
        expect(page.get_by_role('button', name=t['buy'], exact=True)).to_have_count(0)
        passed('CAT-002 sold detail excludes purchase CTA')
        # Latest status changes before click are detected by real API refresh.
        go('/product/demo-item-2', '.product-detail')
        p = api('/api/products/demo-item-2')
        api('/api/admin/products/'+p['id']+'/status', 'PUT', {'revision': p['revision'], 'status': 'SOLD'})
        page.get_by_role('button', name=t['buy'], exact=True).click()
        expect(page.locator('.sold-banner')).to_be_visible()
        expect(page.locator('dialog')).to_have_count(0)
        p = api('/api/products/demo-item-2')
        api('/api/admin/products/'+p['id']+'/status', 'PUT', {'revision': p['revision'], 'status': 'IN_STOCK'})
        passed('BUY-001 latest SOLD blocks previously available purchase')
        go('/admin', '.admin-toolbar')
        page.get_by_role('button', name=t['addProduct'], exact=True).click()
        page.locator('.editor').wait_for()
        page.get_by_label(t['title'], exact=True).fill('UI QA ITEM')
        page.get_by_label(t['price'], exact=True).fill('1250,50')
        page.get_by_label(t['size'], exact=True).fill('M')
        page.get_by_label(t['description'], exact=True).fill('LOCAL QA ONLY')
        page.get_by_label(t['publication'], exact=True).select_option('PUBLISHED')
        page.get_by_role('button', name=t['save'], exact=True).click()
        page.get_by_role('status').filter(has_text=t['saved']).wait_for()
        slug = page.get_by_label(t['slug'], exact=True).input_value()
        page.locator('input[type=file]').set_input_files(str(ROOT/'tests/fixtures/garment-1.png'))
        page.wait_for_selector('.photo-editor img', timeout=5000)
        assert api('/api/products/'+slug)['images'][0]['mime'] == 'image/png'
        passed('ADMIN-001/MEDIA create, publish, save price and verified image upload')
        # Preserve an editor entry for screenshots; return through actual UI back button.
        page.locator('.editor-header').get_by_role('button', name=t['back'], exact=True).click()
        page.wait_for_selector('.admin-toolbar')
        go('/?view=available', '.product-card')
        assert page.locator('.product-card').count() == 5
        p = api('/api/products/'+slug)
        assert p['priceMinor'] == 125050
        api('/api/admin/products/'+p['id']+'/status', 'PUT', {'status':'SOLD', 'revision':p['revision']})
        go('/?view=catalog', '.product-card')
        assert page.locator('.product-card').count() == 7
        passed('ADMIN-001/CAT new product appears and SOLD remains in archive')
        # Six actual app states, five widths, both themes. Fixture media is not shop content.
        for width in ([] if "--text-only" in sys.argv else [320,360,375,390,430]):
            page.set_viewport_size({'width':width, 'height':844})
            for theme in ['light','dark']:
                page.evaluate('(theme)=>document.documentElement.dataset.theme=theme',theme)
                for name,path,selector in [
                    ('available','/?view=available','.product-card'),
                    ('catalog','/?view=catalog','.product-card'),
                    ('detail','/product/demo-item-1','.product-detail'),
                    ('sold','/product/demo-item-3','.sold-banner'),
                    ('admin','/admin','.admin-toolbar')]:
                    go(path,selector)
                    assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+1'), (width,theme,name,'overflow')
                    file=f'{name}-{width}-{theme}.png'
                    page.screenshot(path=str(OUT/file),full_page=True)
                    shots.append(file)
                page.get_by_role('button',name=t['edit'],exact=True).first.click()
                page.wait_for_selector('.editor')
                assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+1'), (width,theme,'editor','overflow')
                file=f'editor-{width}-{theme}.png'
                page.screenshot(path=str(OUT/file),full_page=True)
                shots.append(file)
                page.locator('.editor-header').get_by_role('button',name=t['back'],exact=True).click()
                page.wait_for_selector('.admin-toolbar')
        if shots:
            passed(f'UI-004 {len(shots)} state/width/theme screenshots without horizontal overflow')
        # Text enlargement check at 320px; no emulated production network claim.
        go('/?view=catalog','.product-card')
        page.set_viewport_size({'width':320,'height':844})
        page.add_style_tag(content='html { font-size: 200% !important; }')
        page.screenshot(path=str(OUT/'text-200-percent.png'),full_page=True)
        if not page.evaluate('document.documentElement.scrollWidth<=innerWidth+1'):
            print(page.evaluate("[...document.querySelectorAll('body *')].filter(e=>e.getBoundingClientRect().right>innerWidth+1).map(e=>[e.tagName,e.className,e.getBoundingClientRect().right]).slice(0,20)"))
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+1')
        passed('UI-004 200-percent root text size at 320px without page overflow')
        assert not errors, errors
        passed('UI no unhandled browser exceptions')
        browser.close()
finally:
    process.terminate()
    process.wait()
    report={'mode':'Offline React component QA + real Node SQLite + test-only memory navigation and Telegram/media; NOT Vite or workerd integration','checks':checks,'screenshots':shots,'browserErrors':errors}
    (OUT/'offline-report.json').write_text(json.dumps(report,ensure_ascii=False,indent=2))
print('COMPLETE',len(checks),'checks;',len(shots),'matrix screenshots')
