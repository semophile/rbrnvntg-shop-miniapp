# Как создать независимый магазин

База переиспользует данные и поведение. Витрина — самостоятельный React UI, а не тема общего сайта. Каждый клиент получает отдельные исходники, БД, uploads, бот и deployment. Оригинальный Kirka Store не нужен и не используется.

## 1. Копирование и настройка

Скопируйте `src`, `public`, `migrations`, `scripts`, `spec`, `tests`, `e2e`, конфигурации TypeScript/Vite/Playwright, `index.html`, `package.json`, `pnpm-lock.yaml`, `.env.example` и эти инструкции. Для чистой истории создайте новый Git-репозиторий.

Не переносите `.env`, `.dev.vars`, `.git`, `.wrangler`, `.workerd-test`, `data`, `*.sqlite*`, `d1-export.sql`, `node_modules`, `dist`, `.build`, дампы и артефакты предыдущего клиента. `deploy/`, wrangler-конфигурация и прежние deployment-документы требуют отдельной настройки нового окружения; это не готовые адреса нового клиента.

Node 24+, pnpm версии из package.json. Выполните `pnpm install --frozen-lockfile`. Создайте собственный `.env` из `.env.example`:

- `APP_URL`: адрес нового магазина; локально `http://127.0.0.1:3000`.
- `HOST`, `PORT`, `DATABASE_PATH`, `UPLOADS_PATH`: собственные пути/порт. Локально `./data/store.sqlite`, `./data/uploads`.
- `BOT_TOKEN`, `BOT_USERNAME`, `TELEGRAM_WEBHOOK_SECRET`, `ADMIN_TELEGRAM_IDS`: значения нового клиента, только на сервере.
- `SOURCE_CHANNEL_ID`: оставьте пустым, если импорт из канала не нужен. Ручные пересылки администратора сохраняются.
- Для Node используется persistent local media; ImageKit-переменные нужны только для соответствующего адаптера. `RICH_MESSAGES` сохраняет прежний контракт Telegram transport.

Запуск новой локальной БД: `pnpm db:migrate`, затем `pnpm build`, `pnpm start`. Эти команды не настраивают webhook и не публикуют сайт. Не используйте старые production credentials.

## 2. Общие данные и branding

`src/shared/store.config.ts` содержит только публичные defaults: название, описание, контакты. Это **не** layout/theme config. `BOT_USERNAME` поступает с сервера в `/api/store`. Уже сохранённые настройки БД имеют приоритет над defaults: изменяйте их через админку → Настройки. Замените placeholder контакта поддержки до запуска; purchase controller блокирует покупку с этим placeholder.

Изображения бренда — `public/brand/**`; title/description первоначального HTML — `index.html`. Текущая Kirka-композиция и её подписи изолированы в `src/client/storefront/**`: при новом дизайне замените их целиком. Новый ProductCard не обязан иметь ни один класс или DOM-элемент старого.

## 3. Новый UI

Свободно переписывайте `src/client/storefront/App.tsx`, `screens.tsx`, `gallery.tsx`, `ui.tsx`, `styles.css`; при необходимости создавайте `pages/` и `components/`. Корневой `src/client/App.tsx` оставьте: он выбирает admin/storefront и подключает Telegram bridge, но не рисует магазин.

Контроллеры:

```tsx
const catalog = useCatalogController({
  view: 'available', // API dataset, а не название страницы или вкладки
  params: url.searchParams,
  onParamsChange: next => navigate('/sale?' + next, true),
});
// products, loading, error, query, setQuery, filters, setFilter,
// pagination, hasMore, loadMore, retry, reset
const detail = useProductController({ slug, store });
// product, selectedSize/selectSize, sold, canBuy, buy, share, copy,
// busy/revalidating, purchaseState, draft, chatUrl, dismissDraft, retry
```

`useStore()` загружает настройки/категории и возвращает `store/error/loading/reload`. Controllers не рисуют grid, карточки, кнопки, галерею или меню. Ошибки можно показать любым JSX. Для черновика покупки используйте `draft/chatUrl`, ручное копирование и явную ссылку на продавца. Покупка ничего не резервирует. Не заменяйте `buy()` прямым переходом в Telegram: потеряется revalidation.

Каталог принимает `category/size/sort/status/q`; фильтрация и cursor остаются серверными. Не добавляйте SOLD в available клиентской фильтрацией. Опциональный `restoration` адаптер сохраняет число страниц и восстанавливает scroll — пример в текущем `screens.tsx`.

`core/navigation.tsx` — необязательные `navigate/useLocation/Link`, без списка страниц. `core/telegram.ts` — bridge, safe areas, haptics, links и необязательный `setTelegramColors()`. Палитру выбирает storefront. Стили витрины ограничены `[data-ui="storefront"]`, админки — `[data-ui="admin"]`: сохраните изоляцию при смене дизайна. Общие reset/accessibility не содержат оформления магазина.

## 4. Страницы отдельно от меню

В текущем примере `storefront/routes.ts` разрешает страницы, `storefront/navigation.ts` хранит пункты меню. Меню не создаёт и не удаляет route.

- **Добавить страницу «О нас»:** создайте компонент `pages/About.tsx`, добавьте `/about` → `kind: 'about'` в `resolvePage`, отрисуйте его в `App.tsx`. Меню менять необязательно.
- **Добавить вкладку:** добавьте `{ href: '/about', label: 'О нас', icon: 'message' }` в `navigationItems`. Иконки — собственный UI, можно заменить весь набор.
- **Удалить вкладку:** удалите только её запись из `navigationItems`; прямая ссылка на страницу продолжит работать.
- **Удалить страницу:** удалите branch из `routes.ts`, её JSX/import и ссылки на неё в меню/главной. Backend/admin не меняются.
- **Порядок, подпись, route или icon:** измените соответствующее поле/положение записи меню. При изменении адреса самой страницы обновите resolver. Публичные товарные ссылки `/product/:slug` и `startapp=p_<slug>` сохраните как совместимые входы, даже если основной интерфейс открывает товар иначе.
- **Убрать «Каталог»:** удалите item меню и home shortcut. Если страница тоже не нужна — удалите соответствующую ветку resolver и ссылку в view-tabs. API `view=catalog` может продолжать обслуживать другую страницу или архив.
- **Заменить bottom nav на burger/header/sidebar:** перепишите navigation JSX в `App.tsx` или вынесите в свой `Navigation.tsx`; удалите bottom-nav CSS и нижний отступ. Никаких обязательных общих NavigationBar нет.
- **Вообще без меню / одна scroll-page:** удалите navigation JSX и соберите секции на главной. Controllers можно использовать прямо в секциях. Сохраните обработку товарных deep links и доступ к `/admin`.

Home shortcuts и локальные view-tabs — тоже часть конкретной витрины; это обычный JSX, а не глобальный список обязательных разделов.

## 5. Границы дизайн-агента

**DESIGN AGENT MAY MODIFY:** `src/client/storefront/**`, `public/brand/**`, новые store-specific assets, публичные metadata в `index.html`, публичные defaults в `src/shared/store.config.ts` по данным клиента. Credentials в эти файлы не помещать.

**DESIGN AGENT SHOULD NOT MODIFY** для задачи только на дизайн: `src/client/core/**`, `src/client/admin/**`, `src/client/App.tsx`, `src/server/**`, `src/worker/**`, `src/telegram/**`, `src/media/**`, shared models/validation/links/image-policy, `migrations/**`, auth/purchase/media contracts, deployment и security tests. Изменение функциональности — отдельная согласованная задача с тестами.

Админский preview показывает текущие несохранённые данные и порядок фото нейтральным UI. Он не обещает точную клиентскую композицию и не импортирует storefront. Чтобы изменить preview, нужна задача на админку, а не правка клиентского CSS.

## 6. Архитектурный пример и проверки

`e2e/proof-storefront/` — сохраняемый тестовый пример: светлая scroll-home, верхнее меню, страница вне меню, горизонтальные карточки, одноколоночный список, detail с текстом слева и фото справа. Он импортирует те же controllers, но ни один компонент текущего storefront. Это не второй tenant: `vite --mode proof` выбирает **одну** другую реализацию на этапе сборки. Обычная сборка не включает proof.

`pnpm build:proof` собирает его в `dist-proof`. `pnpm test:e2e:proof` поднимает только локальные тестовые серверы/БД и проверяет controllers и admin. Временный пример можно удалить вместе с proof config/tests после разработки собственной витрины, но сохранять его полезно как проверку границ.

Проверки базы: `pnpm typecheck`, `pnpm typecheck:core`, `pnpm lint`, `pnpm test`, `pnpm check:spec`, `pnpm build`, `pnpm test:workerd`, `pnpm test:node`, `pnpm test:e2e`, `pnpm test:e2e:release`, `pnpm test:e2e:proof`, `pnpm build:proof`. E2E-команды запускать последовательно: harness использует локальный порт 8807. Перед E2E нужна актуальная обычная сборка.

## Сохраняемые технические контракты

Модель остаётся магазином одежды с RUB/русскими стандартными сообщениями. `view=available/catalog` — API datasets, не обязательные вкладки. Telegram bot command links и `/product/:slug` — совместимые входы; новый storefront может перенаправлять их в свою структуру. Исторический `/kirka/` в media storage — namespace сохранённых filePath и проверок безопасности, а не зависимость от UI/оригинального проекта; его смена требует отдельной миграции media. Никакая из этих связей не мешает заменить JSX/CSS/navigation.
