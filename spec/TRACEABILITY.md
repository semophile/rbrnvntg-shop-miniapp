> Актуальная архитектура базы: REUSABLE_BASE.md. Старые client/storefront.tsx, admin.tsx, telegram.ts, ui.tsx и styles.css ниже перенесены в client/storefront/, client/admin/, client/core/ и client/styles/. Исторические визуальные требования применяются только к примеру storefront.

# Traceability

VERIFIED_LOCAL — указанная проверка выполнена локально, не означает production QA. IMPLEMENTED_PENDING_EXTERNAL — код есть, нужен реальный сервис/сборка. PARTIAL_EXTERNAL — внешняя часть требования не выполнена. Полные результаты и ограничения: docs/QA_REPORT.md. ID и критерии приёмки — в REQUIREMENTS.txt; здесь нет повторного определения scope.

| ID | Implementation / evidence | Status |
|---|---|---|
| PROD-001 | Отдельная ветка, src/client/App.tsx; исходный SHA сохранён, docs/PROVENANCE.md | VERIFIED_LOCAL |
| PROD-002 | settings в model/validation/catalog; tests/core.test.mjs; контакты требуют подтверждения владельца | IMPLEMENTED_PENDING_EXTERNAL |
| PROD-003 | Карта KEEP/ADAPT/REMOVE в STATUS.md; diff исходного commit, image-policy/bridge/gallery/SOLD | VERIFIED_LOCAL |
| PROD-004 | Runtime dependency graph и src; отсутствие order/cart/cargo, package.json; optional favorites сознательно исключено | VERIFIED_LOCAL |
| CAT-001 | worker/catalog.ts; tests/core.test.mjs и offline-report.json: server availability + mixed catalog | VERIFIED_LOCAL |
| CAT-002 | catalog SQL/status, migrations; core hidden/SOLD/reversal/media retention; UI sold/no CTA | VERIFIED_LOCAL |
| CAT-003 | shared/model.ts, validation.ts, migrations/0001_catalog.sql; core constraints/price/slug tests | VERIFIED_LOCAL |
| CAT-004 | client/storefront.tsx, gallery.tsx; core search/pagination/sizeOptions; UI search/zoom/screens. Историю браузера проверит real E2E | IMPLEMENTED_PENDING_EXTERNAL |
| ADMIN-001 | client/admin.tsx, catalog/uploads; SQLite CAS race/rollback/idempotency, UI create/publish/photo/SOLD | VERIFIED_LOCAL |
| BUY-001 | shared/links.ts, ProductScreen; UI stale SOLD + prepared text, без order/reservation | VERIFIED_LOCAL |
| BUY-002 | shared/links.ts; core seller/UTF-8/template tests, UI draft; личный чат реального Telegram ещё не проверен | IMPLEMENTED_PENDING_EXTERNAL |
| BUY-003 | storefront draft modal; UI clipboard rejection/selectable fallback; native Telegram manual pending | IMPLEMENTED_PENDING_EXTERNAL |
| LINK-001 | links/navigation/sharing; core payload URL; e2e/catalog.spec.ts deep reload подготовлен, не выполнен через Vite | IMPLEMENTED_PENDING_EXTERNAL |
| UI-001 | styles.css, MASTER.md; реальные светлые/тёмные снимки без прежней boutique-айдентики | VERIFIED_LOCAL |
| UI-002 | SKILL.md прочитан по официальному репозиторию; local search.py недоступен, не запускался | PARTIAL_EXTERNAL |
| UI-003 | MASTER.md + единые CSS-токены + ручной review; не заявлено автоматическое создание skill | VERIFIED_LOCAL |
| UI-004 | 60 снимков, 200% текст, field aria/focus/reduced-motion. Native Telegram/keyboard/device manual pending | IMPLEMENTED_PENDING_EXTERNAL |
| TG-001 | telegram/bot.ts, worker/index.ts, scripts/bot.mjs; тесты четырёх команд, deploy не выполнялся | IMPLEMENTED_PENDING_EXTERNAL |
| RICH-001 | telegram/rich.ts и tests/telegram.test.mjs; официальный contract сверён, native rendering pending | IMPLEMENTED_PENDING_EXTERNAL |
| RICH-002 | 4 builders + private/group/admin context tests; actual Telegram clients не доступны | IMPLEMENTED_PENDING_EXTERNAL |
| RICH-003 | Центральный типизированный rich module, HTML/keyboard fallback; mock transport tests | VERIFIED_LOCAL |
| RICH-004 | telegram transport tests: format rejection/401/403/429/timeout, no duplicate on ambiguous | VERIFIED_LOCAL |
| TG-002 | worker/security.ts + bot ledger; tests webhook secret before body/update dedupe/retry/ambiguous | VERIFIED_LOCAL |
| INFRA-001 | Vite/Wrangler/React + D1 конфигурация; npm/workerd недоступны, build pending | IMPLEMENTED_PENDING_EXTERNAL |
| INFRA-002 | wrangler assets/run_worker_first, public/_headers, API404 tests; actual static pipeline/CSP pending | IMPLEMENTED_PENDING_EXTERNAL |
| INFRA-003 | media/storage.ts MediaStorage, typed provider identity, FakeMedia только в тестах; media tests | VERIFIED_LOCAL |
| DATA-001 | SQL migrations + SQLite constraints/CAS/FK/batch tests; отдельный workerd script готов, не исполнен | IMPLEMENTED_PENDING_EXTERNAL |
| API-001 | worker/index.ts/catalog; tests typed HTTP codes/public/admin/filter/revisions/errors | VERIFIED_LOCAL |
| DATA-002 | Исходник не менялся; чистая production migration, отдельный local seed, no imported user/photos/secrets | VERIFIED_LOCAL |
| SEC-001 | security WebCrypto; forged/expired/future/wrong bot/duplicate/admin/origin tests, no prod bypass | VERIFIED_LOCAL |
| SEC-002 | validation/body/rate-limit/error tests, _headers/Env. Built client secret scan/CSP требует Vite build | IMPLEMENTED_PENDING_EXTERNAL |
| MEDIA-001 | shared/image-policy + tests size/MIME/magic/SVG/max8/SOLD preservation | VERIFIED_LOCAL |
| MEDIA-002 | docs/COST_MODEL.md и настройки ImageKit default без R2; реальный аккаунт не активировался | IMPLEMENTED_PENDING_EXTERNAL |
| MEDIA-003 | stable V1 server upload + opt-in V2 JWT; tests protected auth/paths/immutable metadata; real ImageKit pending | IMPLEMENTED_PENDING_EXTERNAL |
| MEDIA-004 | uploads.ts intent ownership/idempotency/byte checks; media/core tests + UI file upload via fake transport | IMPLEMENTED_PENDING_EXTERNAL |
| MEDIA-005 | Signed private thumbnail/detail URL + orig-true; independent HMAC test. Real CDN transformations pending | IMPLEMENTED_PENDING_EXTERNAL |
| MEDIA-006 | MediaStorage interface + docs/MEDIA_STORAGE.md export/replacement boundary, no automatic paid fallback | VERIFIED_LOCAL |
| COST-001 | docs/COST_MODEL.md со ссылками; реальный account/CPU/quota подтверждает владелец перед deploy | IMPLEMENTED_PENDING_EXTERNAL |
| COST-002 | ImageKit default no billing; admin media-usage only local verified bytes, docs explicitly not account bandwidth | IMPLEMENTED_PENDING_EXTERNAL |
| COST-003 | docs/COST_MODEL.md: storage/SOLD/traffic calculation and limits, no unlimited-free claim | VERIFIED_LOCAL |
| QA-001 | 36 tests passed, 11 React QA checks; workerd/Vite/CI authored but not run (dependencies blocked) | PARTIAL_EXTERNAL |
| QA-002 | 60 real component screenshots + 200% + zero exceptions; real Telegram/native smoke pending | PARTIAL_EXTERNAL |

## Текущая редакция REL (16.09.2026)

REL-01–REL-16: приёмка по PRODUCT.md; новые доказательства будут добавлены после проверок. Прежние UI-001 и запреты pastel/mascot/home отменены. Старые PASS не подтверждают эту редакцию.

### Evidence release run 16.09.2026

REL-01/05/06/07/08: `src/client/App.tsx`, `src/client/styles.css`, `public/brand/penguin-original.jpg`, `docs/UI_VERIFICATION.md`, release screenshots — VERIFIED_LOCAL.

REL-09/10/11/12/13: существующие `src/worker`, `src/client/storefront.tsx`, `src/client/admin.tsx`, `src/media`, `src/telegram`; `pnpm test`, `pnpm test:workerd`, release browser flow — VERIFIED_LOCAL для локальной среды, реальные Telegram/ImageKit остаются MANUAL.

REL-15/16: `docs/RELEASE_CHECKLIST.md`, актуальный `docs/QA_REPORT.md`, build и release Playwright — VERIFIED_LOCAL; deploy/DNS/webhook/billing/canary — BLOCKED без отдельного разрешения.


## Dark archive release evidence — 16.09.2026

Последняя редакция REL-09–16 выполнена на отдельной ветке `dark-archive-redesign-2026-09-16` в `C:/Users/nozi/Documents/kirka-store`. `src/client/App.tsx`, `src/client/styles.css`, `src/client/telegram.ts`, `src/client/ui.tsx`, `index.html` и `public/brand/penguin-cutout.png` дают dark archive UI; `public/brand/penguin-original.jpg` сохранён byte-for-byte. `docs/UI_VERIFICATION.md` и `artifacts/release-qa/screenshots/` содержат снимки собранного frontend.

| Dark ID | Evidence | Status |
|---|---|---|
| REL-01/05/09 | Dark tokens, editorial home hero, action cards, shared surfaces and fixed nav in `src/client/styles.css` | VERIFIED_LOCAL |
| REL-06 | Original penguin hash preserved; CSS alpha mask uses derived cutout only to hide white background | VERIFIED_LOCAL |
| REL-07/08 | Home, availability, catalog, detail, reviews/contact, safe areas and 320–430 screenshots | VERIFIED_LOCAL |
| REL-10/11 | 160 ms transitions, press state, reduced motion, fallback no-photo component | VERIFIED_LOCAL |
| REL-12/13 | Existing storefront/admin/API/Worker/D1/auth behavior covered by unit, workerd and release browser flow | VERIFIED_LOCAL |
| REL-15/16 | typecheck, lint, test, check:spec, build, Playwright and release docs | VERIFIED_LOCAL |

Production deploy, DNS, webhook, billing, native Telegram clients and ImageKit CDN remain MANUAL/BLOCKED pending explicit permission and real service access.
