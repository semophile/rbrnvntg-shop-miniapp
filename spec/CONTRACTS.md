# Контракты и решения реализации

Нормативные ID DATA/API/SEC/MEDIA/INFRA: `REQUIREMENTS.txt`.

## Данные

D1: `products`, `categories`, `assets`, `product_images`, `upload_intents`, `settings`, `rate_limits`, `telegram_updates`. Деньги — целые копейки; время — Unix milliseconds; ID — UUID; slug уникальный и стабильный.

Изменение товара требует `revision`. SQL compare-and-swap и уникальный маркер операции ограничивают все связанные записи одного атомарного D1 batch. Изменение на уже установленный статус идемпотентно. SQL-триггер ограничивает восемь прикреплённых изображений и проверяет принадлежность. Просроченная редакторская правка возвращает 409. По запросу владельца 30.09.2026 админский DELETE удаляет товар любого статуса/публикации вместе с фотографиями и связанными записями. Требуется актуальная revision. Перед удалением файлов товар скрывается через ARCHIVED и маркер удаления; при сбое хранилища остаётся доступным для повторного удаления с сохранённой revision. Незавершённые загрузки блокируют удаление. Telegram receipts сохраняются как tombstones, чтобы повтор старой пересылки не создавал товар заново.

## HTTP

GET `/api/store`; GET `/api/products`; GET `/api/products/:slug`.
GET `/api/admin/me`; GET/POST `/api/admin/products`; GET/PUT/DELETE `/api/admin/products/:id`; PUT `/api/admin/products/:id/status`.
GET/POST/PUT/DELETE `/api/admin/categories[/id]`; PUT `/api/admin/settings`.
POST `/api/admin/uploads/prepare`; PUT `/api/admin/uploads/:intentId/body`; POST `/api/admin/uploads/complete`; POST `/api/admin/uploads/cleanup`; GET `/api/admin/media-usage`.
POST `/api/telegram/webhook`.

Запросы и ответы типизированы в `src/shared/model.ts`; валидация — `src/shared/validation.ts`. Ошибки: `{ error: { code, message, fields? } }`; 401/403/404/409/413/429/503 различаются. Пагинация ограничена; публичные API никогда не возвращают скрытые товары или HTML вместо JSON.

## Безопасность

Заголовок `Authorization: tma <raw initData>`. HMAC проверяется Web Crypto; возраст, время из будущего, повтор параметров и server-side admin ID валидируются. Production-обхода авторизации нет. Offline-тесты создают действительные подписи тестовым ключом, не добавляют секретный вход в приложение. Проверяются origin, длины и схема, upload rate limits.

## Медиа

ImageKit V2 в официальной документации остаётся beta. По умолчанию выбран разрешённый ТЗ безопасный путь stable V1 server upload: ограничить тело, проверить MIME/сигнатуру, затем загрузить с private key. Это требует реального измерения CPU на Workers Free перед deploy. V2 direct upload реализован как opt-in, без утверждения о проверенной внешней совместимости.

Файлы приватные, пути случайные и неизменяемые; complete сверяет принадлежность intent, метаданные и исходные байты. CDN выдаёт подписанные ссылки сроком один час, изображения не проходят через Worker при просмотре. Публичный интерфейс использует нейтральные ID и metadata MediaStorage; провайдер не становится базой каталога. Ограничения, неизвестный результат загрузки и очистка описаны в `../docs/MEDIA_STORAGE.md`.

Создание реальных ресурсов, billing и deploy выполняются только по отдельной явной команде владельца.

