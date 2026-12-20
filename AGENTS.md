# Independent clothing store base

Читай spec/STATUS.md, затем spec/REUSABLE_BASE.md и нужный раздел spec. Функциональные требования: spec/REQUIREMENTS.txt; прежние обязательные Kirka UI требования заменены spec/REUSABLE_BASE.md.

Для нового дизайна читай HOW_TO_CREATE_NEW_STORE.md. Свободно меняй src/client/storefront/** и public/brand/**. Не навязывай общие customer-facing компоненты. Core/admin/server независимы от конкретной витрины. Страница и пункт меню — разные понятия. Не меняй core/admin/auth/purchase/media/server/migrations ради одного дизайна.

Работай только с этой копией. Не ищи, не меняй и не синхронизируй оригинальный Kirka Store.

Spec -> implementation -> test. Не меняй production, webhook и billing без разрешения. Не коммить секреты.
