# Telegram

Нормативные TG/RICH/BUY/LINK находятся в `REQUIREMENTS.txt`. Контракты сверены с официальным Bot API 10.3 на 14 сентября 2026; ссылки — `SOURCES.md`.

Четыре шаблона команд: `/start`, `/catalog`, `/help`, `/admin`. Rich Messages используют типизированные heading/paragraph/buttons, не заменяют каталог. Private chat получает `web_app`; другие контексты — обычный URL. Admin-команда требует разрешённого sender ID и не попадает в общие command scopes.

Транспорт различает явный отказ rich-формата, 401/403, 429 и неоднозначный обрыв связи. Fallback HTML/InlineKeyboard отправляется только после определённого отказа формата. После неизвестного результата повторная версия вслепую не отправляется.

D1 фиксирует `update_id` до отправки. Результаты: SENDING/SENT/FAILED/AMBIGUOUS/RETRY. 429 хранит retryAt и возвращает retryable status; очередей и рассылок нет. Это не обещание exactly-once доставки, а политика защиты от повторного сообщения после неоднозначного результата.

Кнопка покупки формирует `https://t.me/<seller>?text=<UTF-8 draft>`. Личное сообщение отправляет человек. Sharing — отдельный сценарий через Web Share или копирование стабильной ссылки.

Проверены mock-транспорт, payload и ошибки. Отображение Rich Messages, Telegram safe area, Main Mini App и draft в личном чате на реальных iOS/Android/Desktop: MANUAL_PENDING. Реальный бот не вызывался.
