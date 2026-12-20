PRAGMA foreign_keys = ON;
CREATE TABLE categories (id TEXT PRIMARY KEY, title TEXT NOT NULL CHECK(length(title) BETWEEN 1 AND 80), sort_order INTEGER NOT NULL DEFAULT 0, revision INTEGER NOT NULL DEFAULT 0);
CREATE TABLE products (
 id TEXT PRIMARY KEY, slug TEXT NOT NULL UNIQUE, title TEXT NOT NULL, description TEXT NOT NULL DEFAULT '',
 price_minor INTEGER NOT NULL CHECK(price_minor>=0 AND price_minor<=100000000), category_id TEXT REFERENCES categories(id) ON DELETE SET NULL,
 size TEXT NOT NULL DEFAULT '', size_options TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(size_options)), brand TEXT NOT NULL DEFAULT '', condition TEXT NOT NULL DEFAULT '',
 status TEXT NOT NULL DEFAULT 'IN_STOCK' CHECK(status IN ('IN_STOCK','SOLD')),
 publication TEXT NOT NULL DEFAULT 'DRAFT' CHECK(publication IN ('DRAFT','PUBLISHED','ARCHIVED')),
 sort_order INTEGER NOT NULL DEFAULT 0, search_text TEXT NOT NULL DEFAULT '', revision INTEGER NOT NULL DEFAULT 0,
 mutation_key TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
);
CREATE INDEX products_public_status_sort ON products(publication,status,sort_order,created_at DESC,id);
CREATE INDEX products_public_sort ON products(publication,sort_order,created_at DESC,id);
CREATE INDEX products_category ON products(category_id,publication,status);
CREATE TABLE assets (
 id TEXT PRIMARY KEY, product_id TEXT NOT NULL REFERENCES products(id) ON DELETE RESTRICT,
 provider TEXT NOT NULL, provider_file_id TEXT NOT NULL UNIQUE, file_path TEXT NOT NULL UNIQUE,
 width INTEGER NOT NULL CHECK(width>0),height INTEGER NOT NULL CHECK(height>0),size INTEGER NOT NULL CHECK(size>0 AND size<=8388608),mime TEXT NOT NULL,
 created_at INTEGER NOT NULL
);
CREATE TABLE product_images (
 product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE, asset_id TEXT NOT NULL UNIQUE REFERENCES assets(id) ON DELETE RESTRICT,
 sort_order INTEGER NOT NULL,alt TEXT NOT NULL DEFAULT '',PRIMARY KEY(product_id,asset_id)
);
CREATE INDEX images_product_sort ON product_images(product_id,sort_order);
CREATE TRIGGER image_limit BEFORE INSERT ON product_images WHEN (SELECT count(*) FROM product_images WHERE product_id=NEW.product_id)>=8 BEGIN SELECT RAISE(ABORT,'IMAGE_LIMIT'); END;
CREATE TRIGGER image_ownership BEFORE INSERT ON product_images WHEN NOT EXISTS(SELECT 1 FROM assets WHERE id=NEW.asset_id AND product_id=NEW.product_id) BEGIN SELECT RAISE(ABORT,'ASSET_OWNER'); END;
CREATE TABLE upload_intents (
 id TEXT PRIMARY KEY,product_id TEXT NOT NULL REFERENCES products(id) ON DELETE RESTRICT,admin_id TEXT NOT NULL,
 file_path TEXT NOT NULL UNIQUE,mime TEXT NOT NULL,size INTEGER NOT NULL CHECK(size>0 AND size<=8388608),
 mode TEXT NOT NULL CHECK(mode IN ('server','direct')),state TEXT NOT NULL DEFAULT 'PREPARED' CHECK(state IN ('PREPARED','UPLOADING','UPLOADED','COMPLETE','FAILED','CLEANING')),
 provider_file_id TEXT,asset_id TEXT,mutation_key TEXT,created_at INTEGER NOT NULL,expires_at INTEGER NOT NULL
);
CREATE INDEX uploads_expiry ON upload_intents(state,expires_at);
CREATE TABLE settings(id INTEGER PRIMARY KEY CHECK(id=1), json TEXT NOT NULL CHECK(json_valid(json)),revision INTEGER NOT NULL DEFAULT 0);
CREATE TABLE rate_limits(key TEXT PRIMARY KEY,count INTEGER NOT NULL,expires_at INTEGER NOT NULL);
CREATE INDEX limits_expiry ON rate_limits(expires_at);
CREATE TABLE telegram_updates(update_id INTEGER PRIMARY KEY,state TEXT NOT NULL CHECK(state IN('SENDING','SENT','FAILED','AMBIGUOUS','RETRY')),retry_at INTEGER NOT NULL DEFAULT 0,created_at INTEGER NOT NULL);
CREATE INDEX updates_expiry ON telegram_updates(created_at);
