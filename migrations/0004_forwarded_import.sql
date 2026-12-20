CREATE TABLE forwarded_posts (
 receipt_key TEXT PRIMARY KEY,
 source_key TEXT NOT NULL,
 group_key TEXT NOT NULL,
 message_id INTEGER NOT NULL,
 caption TEXT NOT NULL,
 file_id TEXT NOT NULL,
 photo_key TEXT NOT NULL,
 product_id TEXT REFERENCES products(id) ON DELETE SET NULL,
 imported INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX forwarded_source ON forwarded_posts(source_key);
CREATE INDEX forwarded_group ON forwarded_posts(group_key);
CREATE TABLE forwarded_photos (
 product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
 photo_key TEXT NOT NULL,
 asset_id TEXT NOT NULL REFERENCES assets(id) ON DELETE CASCADE,
 PRIMARY KEY(product_id,photo_key)
);
CREATE TABLE forwarded_notifications (
 product_id TEXT PRIMARY KEY REFERENCES products(id) ON DELETE CASCADE,
 state TEXT NOT NULL DEFAULT 'READY' CHECK(state IN ('READY','SENDING'))
);
-- Manual uploads retain their eight-slot limit; forwarded Telegram albums can have ten.
DROP TRIGGER image_limit;
CREATE TRIGGER image_limit BEFORE INSERT ON product_images
WHEN (SELECT count(*) FROM product_images WHERE product_id=NEW.product_id)>=
 CASE WHEN EXISTS(SELECT 1 FROM forwarded_posts WHERE product_id=NEW.product_id) THEN 10 ELSE 8 END
BEGIN SELECT RAISE(ABORT,'IMAGE_LIMIT'); END;
