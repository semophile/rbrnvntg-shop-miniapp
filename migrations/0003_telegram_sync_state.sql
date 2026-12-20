ALTER TABLE products ADD COLUMN telegram_sync_state TEXT NOT NULL DEFAULT '{}' CHECK(json_valid(telegram_sync_state));
