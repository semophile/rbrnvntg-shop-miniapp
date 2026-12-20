-- RBRNVNTG lives in its own schema. No existing public table is changed.
BEGIN;
-- Additive, isolated migration. Check schema/role/bucket absence before applying.
DO $$ BEGIN
 IF EXISTS (SELECT 1 FROM pg_namespace WHERE nspname='rbrnvntg') THEN
  RAISE EXCEPTION 'rbrnvntg schema already exists; inspect ownership before migrating';
 END IF;
 IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='rbrnvntg_app') THEN
  RAISE EXCEPTION 'rbrnvntg_app role already exists; inspect grants before migrating';
 END IF;
 IF EXISTS (SELECT 1 FROM storage.buckets WHERE id='rbrnvntg-product-images' OR name='rbrnvntg-product-images') THEN
  RAISE EXCEPTION 'rbrnvntg-product-images bucket already exists; inspect ownership before migrating';
 END IF;
END; $$;
CREATE SCHEMA rbrnvntg;
-- Login is enabled separately with a generated password kept out of Git.
CREATE ROLE rbrnvntg_app NOLOGIN NOINHERIT;
ALTER ROLE rbrnvntg_app SET search_path = rbrnvntg, pg_catalog;
GRANT USAGE ON SCHEMA rbrnvntg TO rbrnvntg_app;

CREATE TABLE rbrnvntg.rbrnvntg_categories (
 id text PRIMARY KEY, title text NOT NULL CHECK(length(title) BETWEEN 1 AND 80),
 sort_order integer NOT NULL DEFAULT 0, revision integer NOT NULL DEFAULT 0
);
CREATE TABLE rbrnvntg.rbrnvntg_products (
 id text PRIMARY KEY, slug text NOT NULL UNIQUE, title text NOT NULL,
 description text NOT NULL DEFAULT '', price_minor integer NOT NULL CHECK(price_minor BETWEEN 0 AND 100000000),
 category_id text REFERENCES rbrnvntg.rbrnvntg_categories(id) ON DELETE SET NULL,
 size text NOT NULL DEFAULT '', size_options text NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(size_options::jsonb) = 'array'),
 brand text NOT NULL DEFAULT '', condition text NOT NULL DEFAULT '',
 status text NOT NULL DEFAULT 'IN_STOCK' CHECK(status IN ('IN_STOCK','SOLD')),
 publication text NOT NULL DEFAULT 'DRAFT' CHECK(publication IN ('DRAFT','PUBLISHED','ARCHIVED')),
 sort_order integer NOT NULL DEFAULT 0, search_text text NOT NULL DEFAULT '',
 revision integer NOT NULL DEFAULT 0, mutation_key text NOT NULL DEFAULT '',
 created_at bigint NOT NULL, updated_at bigint NOT NULL,
 import_source text NOT NULL DEFAULT 'manual', telegram_channel_id text,
 telegram_message_id bigint, telegram_media_group_id text, telegram_post_date bigint,
 telegram_raw_caption text, telegram_hashtags text NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(telegram_hashtags::jsonb) = 'array'),
 telegram_sync_state text NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(telegram_sync_state::jsonb) = 'object')
);
CREATE INDEX rbrnvntg_products_public_status_sort ON rbrnvntg.rbrnvntg_products(publication,status,sort_order,created_at DESC,id);
CREATE INDEX rbrnvntg_products_public_sort ON rbrnvntg.rbrnvntg_products(publication,sort_order,created_at DESC,id);
CREATE INDEX rbrnvntg_products_category ON rbrnvntg.rbrnvntg_products(category_id,publication,status);
CREATE UNIQUE INDEX rbrnvntg_products_telegram_message_unique ON rbrnvntg.rbrnvntg_products(telegram_channel_id,telegram_message_id)
 WHERE telegram_channel_id IS NOT NULL AND telegram_message_id IS NOT NULL;

CREATE TABLE rbrnvntg.rbrnvntg_assets (
 id text PRIMARY KEY, product_id text NOT NULL REFERENCES rbrnvntg.rbrnvntg_products(id) ON DELETE RESTRICT,
 provider text NOT NULL, provider_file_id text NOT NULL UNIQUE, file_path text NOT NULL UNIQUE,
 width integer NOT NULL CHECK(width>0), height integer NOT NULL CHECK(height>0),
 size integer NOT NULL CHECK(size BETWEEN 1 AND 8388608), mime text NOT NULL,
 created_at bigint NOT NULL, telegram_file_id text
);
CREATE UNIQUE INDEX rbrnvntg_assets_telegram_file_unique ON rbrnvntg.rbrnvntg_assets(telegram_file_id) WHERE telegram_file_id IS NOT NULL;
CREATE TABLE rbrnvntg.rbrnvntg_product_images (
 product_id text NOT NULL REFERENCES rbrnvntg.rbrnvntg_products(id) ON DELETE CASCADE,
 asset_id text NOT NULL UNIQUE REFERENCES rbrnvntg.rbrnvntg_assets(id) ON DELETE RESTRICT,
 sort_order integer NOT NULL, alt text NOT NULL DEFAULT '', PRIMARY KEY(product_id,asset_id)
);
CREATE INDEX rbrnvntg_images_product_sort ON rbrnvntg.rbrnvntg_product_images(product_id,sort_order);

CREATE TABLE rbrnvntg.rbrnvntg_upload_intents (
 id text PRIMARY KEY, product_id text NOT NULL REFERENCES rbrnvntg.rbrnvntg_products(id) ON DELETE RESTRICT,
 admin_id text NOT NULL, file_path text NOT NULL UNIQUE, mime text NOT NULL,
 size integer NOT NULL CHECK(size BETWEEN 1 AND 8388608),
 mode text NOT NULL CHECK(mode IN ('server','direct')),
 state text NOT NULL DEFAULT 'PREPARED' CHECK(state IN ('PREPARED','UPLOADING','UPLOADED','COMPLETE','FAILED','CLEANING')),
 provider_file_id text, asset_id text, mutation_key text, created_at bigint NOT NULL, expires_at bigint NOT NULL
);
CREATE INDEX rbrnvntg_uploads_expiry ON rbrnvntg.rbrnvntg_upload_intents(state,expires_at);
CREATE TABLE rbrnvntg.rbrnvntg_settings (
 id integer PRIMARY KEY CHECK(id=1), json text NOT NULL CHECK(jsonb_typeof(json::jsonb) = 'object'),
 revision integer NOT NULL DEFAULT 0
);
CREATE TABLE rbrnvntg.rbrnvntg_rate_limits (key text PRIMARY KEY, count integer NOT NULL, expires_at bigint NOT NULL);
CREATE INDEX rbrnvntg_limits_expiry ON rbrnvntg.rbrnvntg_rate_limits(expires_at);
CREATE TABLE rbrnvntg.rbrnvntg_telegram_updates (
 update_id bigint PRIMARY KEY, state text NOT NULL CHECK(state IN('SENDING','SENT','FAILED','AMBIGUOUS','RETRY')),
 retry_at bigint NOT NULL DEFAULT 0, created_at bigint NOT NULL
);
CREATE INDEX rbrnvntg_updates_expiry ON rbrnvntg.rbrnvntg_telegram_updates(created_at);
CREATE TABLE rbrnvntg.rbrnvntg_telegram_posts (
 channel_id text NOT NULL, message_id bigint NOT NULL, media_group_id text, post_date bigint NOT NULL,
 raw_caption text NOT NULL DEFAULT '', hashtags text NOT NULL DEFAULT '[]' CHECK(jsonb_typeof(hashtags::jsonb) = 'array'),
 photo_file_ids text NOT NULL DEFAULT '[]' CHECK(jsonb_typeof(photo_file_ids::jsonb) = 'array'),
 product_id text REFERENCES rbrnvntg.rbrnvntg_products(id) ON DELETE SET NULL, updated_at bigint NOT NULL,
 PRIMARY KEY(channel_id,message_id)
);
CREATE INDEX rbrnvntg_telegram_posts_group ON rbrnvntg.rbrnvntg_telegram_posts(channel_id,media_group_id);
CREATE INDEX rbrnvntg_telegram_posts_product ON rbrnvntg.rbrnvntg_telegram_posts(product_id);
CREATE TABLE rbrnvntg.rbrnvntg_telegram_album_groups (
 channel_id text NOT NULL, media_group_id text NOT NULL,
 product_id text NOT NULL UNIQUE REFERENCES rbrnvntg.rbrnvntg_products(id) ON DELETE CASCADE,
 PRIMARY KEY(channel_id,media_group_id)
);
CREATE TABLE rbrnvntg.rbrnvntg_forwarded_posts (
 receipt_key text PRIMARY KEY, source_key text NOT NULL, group_key text NOT NULL,
 message_id bigint NOT NULL, caption text NOT NULL, file_id text NOT NULL, photo_key text NOT NULL,
 product_id text REFERENCES rbrnvntg.rbrnvntg_products(id) ON DELETE SET NULL,
 imported integer NOT NULL DEFAULT 0
);
CREATE INDEX rbrnvntg_forwarded_source ON rbrnvntg.rbrnvntg_forwarded_posts(source_key);
CREATE INDEX rbrnvntg_forwarded_group ON rbrnvntg.rbrnvntg_forwarded_posts(group_key);
CREATE TABLE rbrnvntg.rbrnvntg_forwarded_photos (
 product_id text NOT NULL REFERENCES rbrnvntg.rbrnvntg_products(id) ON DELETE CASCADE,
 photo_key text NOT NULL, asset_id text NOT NULL REFERENCES rbrnvntg.rbrnvntg_assets(id) ON DELETE CASCADE,
 PRIMARY KEY(product_id,photo_key)
);
CREATE TABLE rbrnvntg.rbrnvntg_forwarded_notifications (
 product_id text PRIMARY KEY REFERENCES rbrnvntg.rbrnvntg_products(id) ON DELETE CASCADE,
 state text NOT NULL DEFAULT 'READY' CHECK(state IN ('READY','SENDING'))
);

CREATE FUNCTION rbrnvntg.rbrnvntg_validate_image() RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM rbrnvntg.rbrnvntg_assets WHERE id=NEW.asset_id AND product_id=NEW.product_id) THEN
  RAISE EXCEPTION 'ASSET_OWNER';
 END IF;
 IF (SELECT count(*) FROM rbrnvntg.rbrnvntg_product_images WHERE product_id=NEW.product_id) >=
    (CASE WHEN EXISTS(SELECT 1 FROM rbrnvntg.rbrnvntg_forwarded_posts WHERE product_id=NEW.product_id) THEN 10 ELSE 8 END) THEN
  RAISE EXCEPTION 'IMAGE_LIMIT';
 END IF;
 RETURN NEW;
END; $$;
CREATE TRIGGER rbrnvntg_image_guard BEFORE INSERT ON rbrnvntg.rbrnvntg_product_images
 FOR EACH ROW EXECUTE FUNCTION rbrnvntg.rbrnvntg_validate_image();

INSERT INTO rbrnvntg.rbrnvntg_categories(id,title,sort_order) VALUES('uncategorized','Без категории',1000000);
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA rbrnvntg TO rbrnvntg_app;
DO $$ DECLARE tab record; BEGIN
 FOR tab IN SELECT tablename FROM pg_tables WHERE schemaname='rbrnvntg' LOOP
  EXECUTE format('ALTER TABLE rbrnvntg.%I ENABLE ROW LEVEL SECURITY', tab.tablename);
  EXECUTE format('CREATE POLICY rbrnvntg_app_access ON rbrnvntg.%I FOR ALL TO rbrnvntg_app USING (true) WITH CHECK (true)', tab.tablename);
 END LOOP;
END; $$;

INSERT INTO storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
 VALUES('rbrnvntg-product-images','rbrnvntg-product-images',false,8388608,ARRAY['image/jpeg','image/png','image/webp','image/avif']);
-- A service key bypasses storage RLS; bucket/path checks must remain enforced by
-- the server adapter. This policy is deliberately not presented as isolation.
COMMIT;
