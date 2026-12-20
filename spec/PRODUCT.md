# Kirka Store — текущая спецификация продукта

## Runtime VPS — 18.09.2026 (приоритет над прежними инфраструктурными требованиями)

Основной runtime: Caddy → Node 24 (`HOST`/`PORT`, по умолчанию `127.0.0.1:3000`) → SQLite (`DATABASE_PATH`, foreign keys, WAL, busy timeout). Frontend и SPA `/admin` обслуживаются Node; API сохраняет Telegram initData и несколько admin IDs. Worker/D1 остаются только для rollback.

Production-фото загружаются через существующий server-mode admin flow в persistent `UPLOADS_PATH` (по умолчанию рядом с SQLite в `data/uploads`) и раздаются Node через `/media/*`. ImageKit не требуется. Файлы проверяются по размеру, MIME magic bytes и dimensions. Автоматический импорт Telegram-канала выключен пустым `SOURCE_CHANNEL_ID`; webhook получает только `message` и сохраняется для команд бота/Mini App.

Актуализация 19.09.2026: миграции 0001–0003 неизменны; 0004 добавляет защиту от повторного forwarded import. Импорт разрешён только при ручной пересылке в private chat от ADMIN_TELEGRAM_IDS. channel_post и edited_channel_post игнорируются независимо от SOURCE_CHANNEL_ID. Новый товар всегда IN_STOCK, SOLD меняет только администратор. Альбом до 10 фото создаёт один товар; повтор не меняет ручные поля. Подробности: FORWARDED_IMPORT.md.

Критерии: тесты работают на production SQLite adapter; HTTP smoke проверяет frontend/SPA/API/admin/webhook; чистые и повторные миграции проходят; offline D1 import сохраняет все прикладные таблицы и колонки либо атомарно отказывается от импорта. Внешние deployment/SSH/DNS/webhook/remote migrations не выполняются.

## Production regressions — 18.09.2026

- Текст перехода к продавцу передаётся как percent-encoded UTF-8: пробелы и переносы строк не превращаются в видимые `+`, кириллица, кавычки и знак рубля сохраняются.
- Покупательский сценарий только перечитывает актуальные цену и статус, формирует сообщение и открывает контакт продавца. Он не меняет статус товара; переходы `IN_STOCK`/`SOLD` доступны только через защищённый admin API.

Редакция 16.09.2026: последняя явная задача `REDESIGN KIRKA STORE — DARK ARCHIVE / VINTAGE UI`. Работа ведётся только в `C:/Users/nozi/Documents/kirka-store` на ветке `dark-archive-redesign-2026-09-16`. Старый `REQUIREMENTS.txt` остаётся историческим источником функциональных инвариантов; отменённые светлые UI-требования текущей редакции не применяются.

## UI и UX

- REL-01/05/09: Mini App открывается в тёмной теме независимо от `Telegram.WebApp.colorScheme`. Фон `#0B0A0C`, surface `#151417`, молочный текст, muted rose accent, editorial serif + clean sans. Нет phone frame, Telegram chrome, неона, профиля и fake favorites.
- REL-06: hero использует точный `public/brand/penguin-original.jpg`; прозрачный производный `public/brand/penguin-cutout.png` скрывает только внешний белый фон через CSS mask. Оригинал не изменён.
- REL-07: главная содержит крупный hero, `kirka_store`, подпись «ВИНТАЖНЫЕ И РЕДКИЕ ВЕЩИ», действия «Актуальное наличие», «Каталог», «Отзывы», «Связь», developer credit и bottom navigation из четырёх пунктов.
- REL-08/10/11: карточки имеют единые токены, крупные touch targets, safe-area inset, `100dvh`, спокойные 160 ms press/hover transitions и поддержку `prefers-reduced-motion`.
- REL-09: наличие, каталог, detail, отзывы/связь и admin визуально используют ту же dark archive систему. Отзывы остаются реальными ссылками из настроек, без выдуманного контента.

## Сохраняемые функциональные границы

REL-02/03/04/12/13/15/16: Worker, D1, API, Telegram auth, ImageKit adapter, admin, категории, поиск, фильтры, pagination, галерея, draft покупки, price/status recheck, SOLD retention, revision CAS, upload policy, Rich Messages и текущие настройки не переписываются. Корзина, checkout, платежи и профиль не добавляются. Ошибочные media URL корректно переходят в существующий no-photo placeholder.

## Проверка и ограничения

Подтверждён локальный цикл install → typecheck → lint → unit → check:spec → workerd/D1 → build → release Playwright. Браузерные снимки собранного приложения лежат в `artifacts/release-qa/screenshots/`; отчёты — `docs/UI_VERIFICATION.md`, `docs/QA_REPORT.md`, `docs/RELEASE_CHECKLIST.md`. Production deploy, DNS, webhook, billing, реальные Telegram-клиенты и ImageKit CDN не запускались без отдельного разрешения.
