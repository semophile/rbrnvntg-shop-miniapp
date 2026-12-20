# Отчёт rbrnvntg — 30.09.2026

Создан независимый проект в vntgshop из актуального рабочего дерева shop-base. Оригинальная папка не изменялась. Не переносились .git, .vercel, .env*, .dev.vars, базы/SQL dumps, uploads, старые public assets, deployment artifacts. Локальный Git инициализирован. Исторические spec и тестовые internal identifiers сохранены как контракты базы, а не как production config.

## Аудит и изменения

Фактический production path: React19/TypeScript/Vite -> Vercel api/index.mjs -> worker HTTP handler -> PostgresDatabase/SupabaseMediaStorage. Node24/SQLite и Worker/D1/ImageKit остаются альтернативными локальными/legacy адаптерами. Storefront, core controllers, admin и server разнесены; preview админки независим от storefront.

Найдены trueyplug schema/bucket, старые контакты и branding, meowshop bucket guard в admin upload, Kirka production domain/IDs в Wrangler. Runtime namespace и bucket централизованы в src/shared/deployment.ts. PostgreSQL использует rbrnvntg.rbrnvntg_*; DATABASE_URL допускает только dedicated rbrnvntg_app role. Admin direct upload и сервер проверяют один bucket rbrnvntg-product-images. Исторический /kirka/ — internal формат media filePath в core/local adapters; оставлен ради сохранения контрактов, не подключает чужое хранилище. Тестовые kirka.example адреса не являются production контактами.

Подготовлена единственная Supabase migration 20260930000000_rbrnvntg.sql: explicit transaction, preflight schema/role/bucket conflicts, отдельная schema/role, FK/index/unique constraints, RLS, image ownership/limit trigger, private bucket. Удалённые объекты НЕ создавались. Роль NOLOGIN; её password/LOGIN/grants проверяются в новом окружении. Проверка реальной изоляции от public grants обязательна перед запуском. Service key действует на Supabase project; приложение жёстко ограничивает bucket/path, отдельный project обеспечивает независимость credentials.

Storefront: black/icy-blue, оригинальный hero без обрезки и CTA Наличие; логотип слева; поиск и категории из API; server sort/manual/newest/oldest/price; видимый диапазон цены; двухколоночные карточки, detail/gallery/size/purchase flow. Отзывы -> Менеджер -> Канал с точными приложенными изображениями. Ссылки пользователя встроены в public defaults, редактируются в admin settings. /product/:slug, /admin, launch/startapp совместимы. Публичных реальных товаров не копировалось. Изолированный локальный предпросмотр имеет пустой каталог.

Core изменения ограничены необходимым: private post URL /c/id/post разрешён только reviewsUrl; manager/channel validation остаётся строгой. Purchase template использует существующий механизм. Для production forwarded import добавлен PostgreSQL advisory transaction lock между экземплярами Vercel; отдельное соединение координации сохраняет durable receipts при transport failure. DRAFT, revision, admin initData/HMAC, origin/rate limits, webhook secret/idempotency, photo ownership, SOLD revalidation сохранены.

## Проверки

PASS: pnpm install --frozen-lockfile (esbuild/workerd build scripts явно разрешены через pnpm-workspace.yaml); typecheck; typecheck:core; lint (0 ошибок, 4 прежних предупреждения); test 84/84; check:spec 42 IDs; build; build:proof; Workerd/D1; Node smoke.

PASS: test:e2e 14/14; test:e2e:release 1/1; test:e2e:proof 10/10. Финальный storefront сценарий дополнительно проверен после правки SVG icons. Release проверяет admin create/edit/upload/publish, SOLD/restore и purchase. Proof покрывает цену/размер/SOLD при покупке, retries, pagination, auth и preview. Один промежуточный proof run был нарушен пересборкой во время dev watcher; повторный чистый запуск 10/10. Итоговые результаты выше относятся к успешным повторным запускам.

Production adapters проверены локально: SQL namespace/role и advisory lifecycle; настоящий Supabase SDK с mocked HTTP: signed authorize -> anon direct upload -> inspect PNG MIME/size/dimensions -> verify -> private signed delivery -> delete. Service key не попадает в authorization response. Это не заменяет connected smoke на реальном Supabase.

Реальные Vercel/Supabase migrations/grants/RLS/Storage/upload и Telegram-клиент/webhook/альбом между экземплярами не проверены: новое окружение и credentials не предоставлены. Production-ready статус НЕ заявляется. Старый smoke-production.mjs помечен LEGACY SQLite/VPS.

## Визуальная проверка

Playwright screenshots: artifacts/rbrnvntg, artifacts/release-qa/screenshots. Проверены 320/360/375/390/430/768 px; overflow отсутствует, CTA выше bottom nav, reduced-motion выключает анимации. Hero исходник 1254x1254 показан целиком через contain; native desktop 1254px не использован, поскольку целевой интерфейс mobile-first. Референс каталога 1179x698 адаптирован в responsive controls.

Через view_image сравнены public/brand/hero.png, catalog-reference.png и итоговые home/catalog/reviews screenshot. Через IAB проверены переход Главная -> Наличие -> Отзывы и фактические destinations всех 3 ссылок. Предпросмотр: http://127.0.0.1:5173/ .

| Точка сравнения | Результат |
| --- | --- |
| Hero и палитра | Оригинальное изображение, чистый black, без цветной накладки и обрезки |
| CTA/copy | Только Наличие + заданная навигация; маркетинговый текст убран |
| Логотип | Приложенный PNG с сохранением пропорций, слева в каталоге |
| Search/category/price | Rounded dark inputs, subtle border, видимый min/max, иконки sliders/sort |
| Контакты | Точный порядок и изображения; белые названия на нижней подложке |
| Responsive/touch | Нет overflow, targets >=44px, safe-area padding, CTA не перекрывается |

Намеренные отличия: читаемый серый placeholder вместо низкоконтрастного референса; явная кнопка применения диапазона; нижняя навигация и компактный заголовок Наличие. Контактные карточки имеют затемнение только под текстом. Визуальный результат проверен по данным референсам; исправленных материальных расхождений не осталось в проверенных состояниях.

## Для production

Нужно заполнить только собственные значения из .env.example: APP_URL, DATABASE_URL (rbrnvntg_app), SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY, BOT_TOKEN, BOT_USERNAME, ADMIN_TELEGRAM_IDS, TELEGRAM_WEBHOOK_SECRET; SOURCE_CHANNEL_ID по необходимости. Создать/выбрать отдельный Vercel project и Supabase project, применить migration после inventory, настроить bot и выполнить connected regression. Контакты уже заполнены. Инструкция: supabase/README.md.
