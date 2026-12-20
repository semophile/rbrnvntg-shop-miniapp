# rbrnvntg — Telegram Mini App

Магазин rbrnvntg на базе telegram-shop-base: витрина, админка, собственная база Supabase PostgreSQL и приватное хранилище фото.

- **Открыть в Telegram:** [@rbrnvntgbot](https://t.me/rbrnvntgbot?startapp)
- **Стек:** React 19, TypeScript, Tailwind CSS, Vite, Vercel, Supabase PostgreSQL

> Код опубликован для портфолио. Токены ботов, `.env`, базы данных, служебные файлы деплоя и сборки в репозиторий не входят.

---

# rbrnvntg

Независимая копия актуального shop-base в C:/Users/nozi/Documents/vntgshop. Исходный shop-base не изменялся. Секреты, .vercel, чужие данные и изображения не переносились.

React 19 + TypeScript + Vite. Production: Vercel api/index.mjs -> общий backend handler -> Supabase PostgreSQL + private Supabase Storage. SQLite/D1/ImageKit сохранены для локальных/legacy сценариев. Админка загружается отдельно; storefront CSS scoped.

Главная: приложенный hero и «Наличие». Каталог: PNG-логотип слева, поиск, категории из API, сортировки, диапазон цены, страницы товаров. Отзывы: лилии / менеджер / сумки. Контакты и шаблон покупки редактируются в админке. /product/:slug, /admin и Telegram launch links сохранены.

## Запуск и проверки

pnpm install --frozen-lockfile
pnpm build
pnpm test
pnpm test:e2e
pnpm test:e2e:release
pnpm test:e2e:proof

Для локальной технической приёмки E2E самостоятельно создаёт временную БД и тестовые товары. Тестовые товары не являются содержимым магазина.

Инструкция production: supabase/README.md. Настройки: .env.example. Отчёт: docs/IMPLEMENTATION_REPORT.md.

Production пока не подключён: нужно новое окружение Supabase/Vercel и новый Telegram bot. Миграция подготовлена, не применена удалённо. Реальная проверка PostgreSQL grants/RLS, bucket и Telegram обязательна перед запуском.
