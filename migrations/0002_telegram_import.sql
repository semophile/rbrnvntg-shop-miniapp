ALTER TABLE products ADD COLUMN import_source TEXT NOT NULL DEFAULT 'manual';
ALTER TABLE products ADD COLUMN telegram_channel_id TEXT;
ALTER TABLE products ADD COLUMN telegram_message_id INTEGER;
ALTER TABLE products ADD COLUMN telegram_media_group_id TEXT;
ALTER TABLE products ADD COLUMN telegram_post_date INTEGER;
ALTER TABLE products ADD COLUMN telegram_raw_caption TEXT;
ALTER TABLE products ADD COLUMN telegram_hashtags TEXT NOT NULL DEFAULT '[]';
ALTER TABLE assets ADD COLUMN telegram_file_id TEXT;

CREATE UNIQUE INDEX products_telegram_message_unique
  ON products(telegram_channel_id, telegram_message_id)
  WHERE telegram_channel_id IS NOT NULL AND telegram_message_id IS NOT NULL;
CREATE UNIQUE INDEX assets_telegram_file_unique
  ON assets(telegram_file_id)
  WHERE telegram_file_id IS NOT NULL;

CREATE TABLE telegram_posts (
  channel_id TEXT NOT NULL,
  message_id INTEGER NOT NULL,
  media_group_id TEXT,
  post_date INTEGER NOT NULL,
  raw_caption TEXT NOT NULL DEFAULT '',
  hashtags TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(hashtags)),
  photo_file_ids TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(photo_file_ids)),
  product_id TEXT REFERENCES products(id) ON DELETE SET NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY(channel_id, message_id)
);
CREATE INDEX telegram_posts_group ON telegram_posts(channel_id, media_group_id);
CREATE INDEX telegram_posts_product ON telegram_posts(product_id);

CREATE TABLE telegram_album_groups (
  channel_id TEXT NOT NULL,
  media_group_id TEXT NOT NULL,
  product_id TEXT NOT NULL UNIQUE REFERENCES products(id) ON DELETE CASCADE,
  PRIMARY KEY(channel_id, media_group_id)
);

INSERT OR IGNORE INTO categories(id,title,sort_order) VALUES('uncategorized','Без категории',1000000);

