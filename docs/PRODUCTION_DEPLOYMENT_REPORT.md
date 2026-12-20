# Production deployment — 30.09.2026

1. Магазин доступен: https://vntgshop.vercel.app. Новый Vercel project `vntgshop`; deployment `dpl_Dw5kETDE3inbJKAwFv8Cj5DqC2qt` завершён READY. Обновление универсального парсера и UI также опубликовано в этом deployment.
2. Использован существующий общий Supabase project `kitty-sells` (`pttikflyfnurpmzujzhk`), с отдельной схемой `rbrnvntg`, ролью `rbrnvntg_app` и приватным bucket `rbrnvntg-product-images`.
3. Миграция `supabase/migrations/20260930000000_rbrnvntg.sql` применена SQL-транзакцией. Созданы 13 таблиц, RLS, ограничения и триггеры. Это применение SQL через Management API; регистрация Supabase CLI migration history не выполнялась.
4. У прикладной роли нет SELECT/INSERT/UPDATE/DELETE на таблицы `public`, `meowshop`, `trueyplug`. Последняя проверка выполнена через PostgreSQL catalog OID текущей прикладной роли. Другие магазины не изменялись.
5. Runtime secrets сохранены в encrypted Vercel environment Production/Preview; локальные файлы `.env.*` исключены из Git/deployment. Значения секретов в отчёт не включены.
6. Бот https://t.me/rbrnvntgbot настроен: команды start/catalog/help/admin, меню магазина, webhook `/api/telegram/webhook`, message/callback_query updates. Main Mini App включён владельцем и подтверждён Bot API. Финальная проверка: pending updates 0, delivery error отсутствует.
7. Production API smoke PASS: публичные store/catalog, отказ anonymous admin, создание/редактирование, revision conflict 409, реальные signed uploads в Supabase, фото/порядок, фильтры, SOLD/IN_STOCK. Подробности: `artifacts/production/api-smoke.json`.
8. Production browser smoke PASS: ширины 320/375/390/430, каталог, отзывы, покупка, повторная проверка изменённой цены/SOLD, прямой upload из admin editor. Админская проверка использовала корректно HMAC-подписанный тестовый initData и synthetic Telegram bridge; реальная native Mini App admin session этим тестом не подтверждена. Подробности: `artifacts/production/browser-smoke.json`, screenshots рядом.
9. Telegram smoke PASS: команды доставлены SENT, повторные update подавлены, неправильный webhook secret возвращает 401. Настоящий native Telegram update `533365431` сохранён со статусом SENT.
10. Import smoke PASS: Telegram Bot API загрузил настоящий альбом из двух фотографий; тест отправил synthetic forwarded envelopes с настоящими Telegram file IDs в production webhook. Получен один DRAFT с двумя фото; повторный импорт сохранил ручные title/SOLD и не добавил дубликаты. Это проверка production транспорта/обработки media, а не самостоятельное подтверждение native forward владельцем. Подробности: `artifacts/production/telegram-smoke.json`.
11. Удалены исключительно два тестовых товара, пять связанных объектов собственного bucket, тестовая категория и десять synthetic update receipts. Три существующих DRAFT `george gina & lucy bag` сохранены. Приватные IDs использованы из `.env.smoke-product.json` / `.env.smoke-import.json`; native update сохранён. `artifacts/production/cleanup.json` отражает финальную повторную проверку: счётчики удаления товаров/объектов в ней равны 0, поскольку удаление прошло в первом запуске. Management API credential позднее ответил 401; runtime DB/storage/bot продолжают работать.

Локальные проверки зафиксированы в `docs/LOCAL_DEPLOYMENT_CHECKS.md`: typecheck/core, unit 84, spec 42, build, Node/workerd smoke, E2E 14, release 1, proof 10 — PASS; lint 0 errors и четыре прежних warnings.


Обновление парсера и UI: docs/TELEGRAM_PARSER_UPDATE.md. Дополнительные проверки: unit/import 87/87, core typecheck, build, E2E 14/14; production UI smoke подтвердил удаление блока, работу модального фильтра, отсутствие overflow 320/390/768 и reduced-motion. Результат: artifacts/production/ui-update-smoke.json.


Быстрые действия админки опубликованы; unit96/96, mobile/desktop targetedE2E2/2, actualproductiondelete+storagecleanupPASS. Подробности: docs/ADMIN_QUICK_ACTIONS.md.
