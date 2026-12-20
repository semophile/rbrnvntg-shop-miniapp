# Универсальная база — действующие требования 25.09.2026

Запрос владельца на рефактор копии supersedes прежние требования к обязательным Kirka-вкладкам, цветам, композиции и брендингу. Функциональные и security-контракты REQUIREMENTS.txt/CONTRACTS.md сохраняются. Один проект — один магазин, без multi-tenant runtime.

## Карта зависимостей до изменений

- Node HTTP (`src/server`) → Worker handler → Catalog/Uploads → SQLite adapter и migrations 0001–0004. Worker/D1 — альтернативный runtime того же handler.
- API: полный перечень методов в CONTRACTS.md, включая public store/list/detail, admin me/products/status/categories/settings/uploads/media-usage и Telegram webhook. Их контракты не меняются.
- `client/App` → API store, Telegram initialization/launch, routing, Kirka shell/navigation, storefront и lazy admin.
- `client/storefront` → API list/detail, cursor pagination, query/filter debounce, history/scroll, visibility refresh, purchase revalidation, shared links/size validation; всё смешано с JSX.
- `client/admin` → authentication, CRUD/revision conflict, media prepare/body/complete/order и **storefront.ProductScreen** для unsaved preview.
- `client/styles.css` → глобальные технические, admin и customer стили; `telegram.ts` принудительно задаёт тёмные цвета.
- Shared model/validation/links/image-policy используются сервером, Telegram и клиентом. Сервер не импортирует клиентские компоненты.

## Сохраняемые контракты

Публичны только PUBLISHED; available исключает SOLD на сервере. SOLD сохраняет detail/фото. DRAFT/PUBLISHED/ARCHIVED независимы от availability. Cursor/search/category/size/sort/status остаются серверными. При покупке повторно читаются статус, цена и размеры; сообщение ничего не резервирует. Revision/409, atomic media changes, upload ownership, HMAC initData, admin allowlist и origin checks сохраняются.

## Целевые границы

`core` → shared, никогда storefront/admin/CSS. `admin` → core/shared/свои компоненты и стили. `storefront` → core/shared/свои компоненты и стили. Корневой composition root выбирает admin или storefront. Страницы и navigation items определяются отдельно внутри storefront. Общими не являются сетка, карточки, product page, меню, типографика.

Headless catalog принимает API параметры и callback изменения параметров, не знает URL страницы. Headless product отвечает за загрузку, размеры, purchase/revalidation/share, без JSX. Telegram bridge принимает цвета от владельца UI, без обязательной темы.

## Baseline перед рефактором

Node 24.18.1; typecheck PASS; lint 0 errors/4 warnings; unit/integration 68/68; build PASS; spec 42 IDs PASS; local workerd/D1 PASS; Node process smoke PASS. Release E2E не стартует: старый harness ожидает dist/client/index.html, актуальный Vite пишет dist/index.html. Исправить локальный harness, не production.

## Приёмка

Независимый светлый proof storefront с собственным JSX/CSS: top menu, about вне меню, горизонтальные карточки, одна колонка, другая detail-композиция. Проверить общие search/filter/pagination, размер, SOLD, purchase revalidation, Telegram, независимость admin preview и CSS. Запустить все локальные suites. Внешние production/Telegram проверки не выполнять.
