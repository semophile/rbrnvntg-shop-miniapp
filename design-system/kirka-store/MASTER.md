# Kirka Store — дизайн-система

Актуальная редакция REL-09–16 от 16.09.2026. Источник композиции: `codex-clipboard-49bc803a-839b-4a50-8417-59d4c4c4041d.png`; фактический проект: `C:/Users/nozi/Documents/kirka-store`. Предыдущая светлая редакция сохранена в ветке `release-reference-2026-09-16` и не является текущей темой.

## Визуальный язык

Dark archive / vintage editorial: почти чёрный графитовый фон, глубокие поверхности, мягкое rose-свечение, молочный текст, тонкие серо-розовые границы и лёгкая зернистость. Это премиальная тёмная fashion-система без неона, кислотных цветов и имитации Telegram chrome.

Токены клиента объявлены в `src/client/styles.css`: `--bg #0B0A0C`, `--surface #151417`, `--surface-raised #1D1A1E`, `--ink #F7F3F1`, `--muted #A7A2A2`, `--line rgba(247,243,241,.15)`, `--accent #C18F94`, `--soft #211C20`, `--danger #F08B86`. Радиусы 10–18 px, интервалы 8/12/16/24 px, touch targets от 44 px. Accent используется для главного CTA и активной вкладки.

Brand/display — `Georgia, Times New Roman, serif`; UI — `Arial, Helvetica, sans-serif`. Заголовки editorial, основной текст компактный и читаемый. Переходы 160 ms, press scale `0.98`, `prefers-reduced-motion` отключает эффекты.

## Оболочка и экраны

Главная открывается тёмной независимо от системной темы Telegram: wordmark `kirka_store`, hero-пингвин, декоративные архивные подписи, крупный брендовый заголовок, четыре action cards и фиксированная навигация `Главная / Наличие / Каталог / Отзывы`. Профиль и фиктивное избранное отсутствуют. Safe-area, `100dvh`, Telegram BackButton и bottom bar учитываются CSS и bridge.

`public/brand/penguin-original.jpg` — сохранённый без изменений файл заказчика (SHA256 `7b47c89967da3750677ddde7d194e044c9b3d69880cba648abb0473ce10396dc`). Для тёмного hero создан производный `public/brand/penguin-cutout.png` с прозрачным внешним фоном; исходный JPEG остаётся в проекте и используется как источник маски. Форма, одежда и лицо не перерисовывались.

Наличие, каталог, detail, отзывы/связь и admin используют те же токены. Существующие цены, категории, поиск, фильтры, галерея, purchase recheck, SOLD, Telegram auth, API, D1, Worker и ImageKit не изменяются. Фото с ошибкой показывают честный `Фото скоро появится`, а не сломанный alt-текст.

Кредит внизу главной — `Designed & developed by @noziate`, ссылка ведёт на текущий Telegram handle. Внешние deploy, webhook, DNS, billing и реальные Telegram/ImageKit smoke остаются ручными действиями владельца.
