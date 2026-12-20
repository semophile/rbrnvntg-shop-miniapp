# Каталог, карточки контактов и заставка — 07.10.2026

Главная удалена из навигации и маршрута: / открывает Наличие. Меню содержит Наличие и Отзывы. Deep links товаров и админки сохранены.

Отзывы и менеджер используют два новых PNG пользователя (reviews-forest.png, manager-forest.png). object-position 50% 50% центрирует встроенные надписи; дублирующие поверхностные названия визуально скрыты, доступные названия ссылок сохранены. Канал не изменён.

Заставка отображается при загрузке клиентского bundle, store и первого ответа каталога: логотип, мягкое свечение и движущаяся линия. Искусственной задержки нет. При ошибке отображается штатный retry. Reduced-motion отключает движение. Последующая фильтрация использует обычный компактный loading.

Проверки: build/typecheck PASS, lint0errors4existingwarnings; routing/architecture4PASS; UI/admin4E2EPASS, controlledloading/error2E2EPASS, release1PASS. Скриншоты artifacts/rbrnvntg/reviews.png и launch-loading.png просмотрены.

Production обновлён после входа владельца: deployment dpl_6MLdLm9RTjdCtfAEFLycfjHHBCD7 READY, alias https://vntgshop.vercel.app. Проверка сайта PASS: старт в Наличие, два пункта меню, загрузочная заставка до ответа каталога, новые изображения с object-position50%50%, без ошибок JS. artifacts/production/catalog-launch-smoke.json. Старые nth-child правила кадрирования перекрыты более точным селектором.

