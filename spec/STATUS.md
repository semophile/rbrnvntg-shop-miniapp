# MeowSHOP — витрина 26.09.2026

Текущий storefront заменён на MeowSHOP: фон #322C2B, оригинальное фото кошек, минимальная главная, три пункта меню, внутренние вкладки Отзывы/Менеджер/Канал. Core/admin/backend не менялись. Контакты настраиваются через админку, реальные отзывы — storefront/content.ts; инструкция: ../docs/MEOWSHOP.md.

Проверки: typecheck/build/spec PASS; unit/integration 72/72; lint без ошибок (4 прежних warnings); release E2E 1/1; catalog + MeowSHOP E2E 12/12. Проверены ширины 320/390/768, нет горизонтального overflow и перекрытия CTA меню. Исправлен сброс query при разборе launch URL. Deploy не выполнялся.

# Shop base — текущая копия

Рефактор 25.09.2026: требования и dependency map — REUSABLE_BASE.md; workflow — ../HOW_TO_CREATE_NEW_STORE.md. История ниже относится к прежнему продукту и не является разрешением на production-операции или обращение к оригиналу. Текущая работа выполняется только в shop-base.

## Результат рефактора 25–26.09.2026

Core/admin/storefront разделены. Страницы и navigation items независимы; admin preview не импортирует витрину. Технический CSS минимален, остальные стили scoped. Добавлен отдельный proof storefront с новым JSX/CSS и теми же controllers. Инструкция: ../HOW_TO_CREATE_NEW_STORE.md; полный отчёт: ../docs/BASE_REFACTOR_REPORT.md.

Проверки: typecheck/typecheck:core/build/build:proof/spec PASS; unit/integration 72/72; Workerd/D1 и Node smoke PASS; lint 0 errors/4 прежних warnings; catalog E2E 8/8 плюс history restoration 2/2; release E2E 1/1; proof E2E 10/10, дополнительная проверка admin save 2/2. Внешние production/native Telegram проверки не выполнялись.

# Состояние Kirka Store

## Ручной forwarded import — 19.09.2026

Production обновлён через SSH: private forwarded messages только от ADMIN_TELEGRAM_IDS создают IN_STOCK/PUBLISHED товары с persistent local photos. channel_post/edited_channel_post всегда игнорируются. Служебные строки исключены; размер/size и рублёвые форматы распознаются. Альбом до 10 фото создаёт один товар, включая доставку не по порядку и повтор после рестарта. Миграция 0004 хранит receipts, исходные идентификаторы, photo identity и claim уведомления. Дубли не сбрасывают ручной SOLD/поля/публикацию. Контракт: FORWARDED_IMPORT.md.

Проверки: targeted forwarded tests 11/11; полный suite 68/68; typecheck/build/check:spec/Node smoke PASS; lint без ошибок (4 warnings). На VPS изолированные тесты с production-базой кода и мокнутым Telegram transport: 23/23 PASS. Реальная пользовательская пересылка из клиента Telegram не выполнялась.

Production: миграция 0004 applied, сервис active; публичные страницы/каталоги 200, admin auth 200/401, webhook secret и игнорирование channel/non-admin PASS. getWebhookInfo: только message, pending=0, delivery errors отсутствуют. Main Mini App/menu/webhook конфигурация не менялась. Контрольные суммы подтвердили неизменность всех прежних строк БД (82 товара), uploads, frontend, deep links, env, Caddy/systemd; SQLite integrity/foreign keys OK. Backup кода и SQLite: /opt/kirka-forwarded-backup.Y0LXop. Из production кода обновлены только bot/importer/forwarded/validation и соответствующие исходники; frontend и shared/links не перезаливались.

## Production deployment — 18.09.2026

Production развернут на https://62-60-230-199.sslip.io: Caddy → Node 24 на 127.0.0.1:3000 → SQLite /opt/kirka-store/data/kirka.sqlite. systemd и Caddy active/enabled, сервис работает от kirka, restart=always. Worker/D1 и kirkastore.ru в production runtime не участвуют и сохранены как внешний rollback.

ImageKit заменён для Node runtime на persistent local media storage /opt/kirka-store/data/uploads: прежний authenticated server upload flow сохранён, файлы проверяются по size/MIME/dimensions и раздаются через /media/*. Автоматический channel import выключен пустым SOURCE_CHANNEL_ID. Telegram menu button и webhook переведены на sslip.io; allowed_updates содержит только message, pending updates и delivery errors отсутствуют.

Локально и в VPS staging: typecheck PASS, lint PASS с тремя прежними warnings, tests 56/56 PASS, build PASS, check:spec PASS, Node runtime smoke PASS. Production smoke подтвердил frontend, hero assets, admin initData auth, create/delete draft, upload local image, edit, SOLD/IN_STOCK, availability и catalog; временные rows/files удалены, SQLite integrity/foreign keys чисты, products/assets/upload_intents снова 0. Публичные /, /admin, assets и catalog API дают ожидаемые 200; anonymous admin даёт 401; после deploy 5xx в журнале нет.

На VPS сохранены rollback backup кода, SQLite и env. Реальный вход владельца через Telegram следует проверить визуально; Main Mini App URL из BotFather не читается через Bot API, но доступный через Bot API menu button уже указывает на production URL.

## Актуально — VPS integration, 18.09.2026

Продолжена работа в текущем дереве без отката прежних изменений. Основной runtime теперь Node 24/SQLite за Caddy; исторические Worker/D1-файлы сохранены для rollback. Сохранены Node entrypoint, SQLite adapter, migration runner, Telegram importer с защитой admin-правок/sticky SOLD/заменой фото, webhook allowed_updates и deploy-файлы предыдущего агента. 0001/0002 не менялись в этом продолжении; 0003_telegram_sync_state.sql добавляет baseline Telegram-полей.

Доделано: API root не получает SPA HTML, обработка URL находится внутри error boundary; все SQL-тесты используют production adapter; добавлены HTTP-интеграция admin CRUD/auth (два admin IDs), frontend/SPA, фильтрация и webhook; smoke запускает отдельный Node-процесс с HOST/PORT/DATABASE_PATH и собранным frontend. Offline D1 import отказывается терять неизвестные колонки, принимает CLI-разделитель `--`, проверяет пустоту всех прикладных таблиц. DEPLOY_VPS.md уточнён для Node 24/corepack, WAL-safe backup и ручного переключения записей.

Проверки на Node v24.18.1: typecheck PASS; lint PASS (3 прежних warnings); tests 55/55 PASS; build PASS; check:spec PASS. Чистые SQLite migrations: 3 applied; повтор: 0 applied/3 already present. WAL/foreign_keys/busy_timeout, checksum mismatch и offline D1 import/rollback проверены тестами. Node process smoke PASS; HTTP-тест повторно прошёл после уточнения тестового helper.

Блокеров локальной VPS-интеграции не найдено. Реальный D1 export/import, Linux systemd/Caddy/TLS, Telegram-клиенты и ImageKit credentials/CDN требуют ручной проверки по DEPLOY_VPS.md. SSH, deploy, DNS, production webhook, реальные secrets и remote migrations не выполнялись. Ниже сохранена история прежних этапов; её инфраструктурные ограничения не описывают текущий runtime.

Редакция: 14 сентября 2026. Ветка `kirka-store`. Реализация подготовлена, но production-готовность НЕ подтверждена до полного connected CI и внешнего smoke test.

## Исходник и переиспользование

SHA-256 архива: `6515858770f8fe4c4e1fdc6f9c30d1f7468a2266fb20d8295cc0208aaf539298`. Исходный архив не изменялся. Его состояние: Next.js/React/PostgreSQL, не готовый Cloudflare-форк. В Git сохранён отдельный исходный commit.

| Модуль | Решение | Причина |
|---|---|---|
| image-policy | KEEP/ADAPT | Сохранили формат/размер/magic-byte проверки |
| Telegram bridge | SIMPLIFY | Нужные safe area/theme/BackButton/links |
| ProductGallery | ADAPT | Самостоятельная галерея вместо связи с большим storefront |
| Telegram auth/API | ADAPT | Web Crypto, Env, классификация rich fallback |
| SOLD | PORT | Те же инварианты, серверная фильтрация в D1 |
| Товары/админка | SIMPLIFY | Плоская модель, revision, D1 вместо ecommerce |
| cart/order/cargo/promo/broadcast | REMOVE | Исключены из клиентского продукта |
| auth/upload/links тесты | PORT | Новые контракты без ослабления проверок |

## Выполнено

Спецификации, модель и SQL-миграция; API/admin/security; ImageKit adapter; Telegram Rich Messages/webhook; React-каталог/админка; нейтральные CSS-токены; документы запуска и скрипты защищённых внешних операций.

36 backend/shared тестов прошли в Node + настоящей SQLite; 11 browser-компонентных проверок прошли с реальным React и SQLite. Получены 60 снимков состояний/ширин/тем и отдельная проверка 200% текста. Никаких browser exceptions. Полный отчёт: `../docs/QA_REPORT.md`.

## Ограничения и следующий шаг

В окружении запрещено скачивание npm-пакетов. Не получен lockfile, не выполнены полноценные Vite build, frontend typecheck, Oxlint, workerd и Playwright через Vite. Готовые команды явно завершаются ошибкой при отсутствии инструментов, не выдают SKIP за PASS.

Следующему разработчику: в подключённом окружении выполнить npm install, зафиксировать реальный lockfile, пройти команды README/CI. Затем на отдельном тестовом боте и аккаунте ImageKit проверить upload/CDN/private-mode/quota, реальные Telegram-клиенты и CPU 8-МБ upload на Worker Free. Подтвердить `@kirkaStr`, `@kirka_stor`, реальные фотографии и настройки.

UI UX Pro Max SKILL.md изучен по официальному репозиторию, но локальный search.py не запускался: пакет недоступен. Дизайн-система подготовлена вручную по соответствующим правилам и ограничениям ТЗ; запуск генератора остаётся отдельной непроведённой проверкой.

Доступ к реальным ресурсам, их создание, деплой, webhook и billing не выполнялись. Не перезапускать разработку с нуля: продолжить с перечисленных проверок.

## Продолжение 16.09.2026 — актуальная папка подтверждена владельцем

Работа только C:/Users/nozi/Documents/kirka-store. Незавершённая outputs/kirka-store остановлена; переносов из неё нет. Здесь есть рабочие Worker/API/admin/media/Telegram и dist. Git отсутствовал; создана ветка release-reference-2026-09-16 в новом локальном репозитории. Снимок 81 исходного файла и hashes сохранён в work/current-baseline-2026-09-16 рабочей папки задачи; секретные значения не копировались. Реальные настройки .dev.vars, wrangler/D1 сохранены; их содержимое в отчёты не выводим.

Готово: текущая функционирующая архитектура, server upload ImageKit, настройки и lockfile. Изменить: только новый дизайн/UX, главная/связь, навигация, лёгкая загрузка оболочки, точечные UI-дефекты. Проверить заново: существующие unit/workerd и реальную сборку/browser; старый QA не принимается автоматически. Backend/БД/миграции не переписывать.

Текущие требования REL-01–REL-16 закреплены в PRODUCT.md. Изображения из Temp проверены по SHA256SUMS: penguin-original.jpg → public/brand/penguin-original.jpg; reference-layout.jpg → docs/references/reference-layout.jpg. Оригинал пингвина неизменён. UI UX Pro Max установлен, SKILL и pro-rules прочитаны; токены выбираются по утверждённому макету вручную без генерации альтернатив.

Внешние действия не разрешены. Сетевые/реальные Telegram проверки, ImageKit smoke и Netlify canary отдельно MANUAL/BLOCKED. Следующий шаг: локальные изменения UI, затем build/test и снимки.

## Фактический release run — 16.09.2026

UI/UX редакция завершена в актуальной папке. Исправлена маршрутизация неизвестного `view`, чтобы только `available` и `catalog` открывали каталог; утверждённые токены cream/blush вынесены в базовые CSS-переменные. Собранный интерфейс проверен браузером в локальном release harness: главная с точным пингвином, оба списка, detail/SOLD, отзывы/связь, draft продавцу и admin list/editor; ширины 320/360/375/390/430. Подробности и снимки: `docs/UI_VERIFICATION.md` и `docs/RELEASE_CHECKLIST.md`.

Итоговые команды: frozen install, typecheck, lint, unit, check:spec, workerd/D1, build и release Playwright — PASS; lint оставил три предупреждения без ошибок. Внешние сервисы и production не запускались.

## Продолжение — dark archive UI, 16.09.2026

Последняя явная задача владельца supersedes светлую редакцию: текущая ветка `dark-archive-redesign-2026-09-16` содержит только клиентский redesign и безопасный fallback для ошибочного media URL. Worker, D1, Telegram auth, API, admin, ImageKit adapter, модель и настройки не изменялись.

Изменены `src/client/App.tsx`, `src/client/styles.css`, `src/client/telegram.ts`, `src/client/ui.tsx`, `index.html`; добавлен производный `public/brand/penguin-cutout.png`. Оригинал `public/brand/penguin-original.jpg` сохранён byte-for-byte. Главная получила editorial hero, radial glow/grain, action cards, developer credit и dark bottom nav; наличие, каталог, detail, отзывы/связь и admin переведены на общие токены. Сломанные изображения показывают no-photo placeholder.

Локальные проверки после изменений: `pnpm typecheck` PASS; `pnpm lint` PASS с тремя прежними предупреждениями; `pnpm test` 42/42 PASS; `pnpm check:spec` PASS; `pnpm test:workerd` PASS; `pnpm build` PASS; release Playwright 1/1 PASS. Новые dark screenshots записаны в `artifacts/release-qa/screenshots/`. Production, DNS, webhook, billing, Telegram native и ImageKit smoke не выполнялись.
