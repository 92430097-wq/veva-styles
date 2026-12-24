-- =============================================================
--  Migration 002: archive instead of delete, and data-loss guards
--
--  1. archived_at on products, categories, users and orders.
--     NULL = active. A date = archived (hidden, but kept and restorable).
--  2. Foreign keys switch from CASCADE / SET NULL to RESTRICT, so removing
--     a customer or a product can never silently remove orders.
--  3. A trigger refuses DELETE on these tables. Archiving is the normal way
--     to remove something. A deliberate, confirmed clean-up script can still
--     delete inside one transaction with:  SET LOCAL veva.allow_delete = 'on';
--  4. orders.client_request_id: one id per checkout attempt, so a double
--     click or a retry after a timeout cannot create a second order.
-- =============================================================

-- ---------- 1. Archive columns ----------
ALTER TABLE products   ADD COLUMN IF NOT EXISTS archived_at TIMESTAMPTZ;
ALTER TABLE categories ADD COLUMN IF NOT EXISTS archived_at TIMESTAMPTZ;
ALTER TABLE users      ADD COLUMN IF NOT EXISTS archived_at TIMESTAMPTZ;
ALTER TABLE orders     ADD COLUMN IF NOT EXISTS archived_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_products_active   ON products(category_id) WHERE archived_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_orders_created_at ON orders(created_at DESC);

-- ---------- 2. Foreign keys: never cascade deletes into orders ----------
ALTER TABLE orders DROP CONSTRAINT IF EXISTS orders_user_id_fkey;
ALTER TABLE orders ADD CONSTRAINT orders_user_id_fkey
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE RESTRICT;

ALTER TABLE order_items DROP CONSTRAINT IF EXISTS order_items_order_id_fkey;
ALTER TABLE order_items ADD CONSTRAINT order_items_order_id_fkey
  FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE RESTRICT;

ALTER TABLE order_items DROP CONSTRAINT IF EXISTS order_items_product_id_fkey;
ALTER TABLE order_items ADD CONSTRAINT order_items_product_id_fkey
  FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE RESTRICT;

ALTER TABLE products DROP CONSTRAINT IF EXISTS products_category_id_fkey;
ALTER TABLE products ADD CONSTRAINT products_category_id_fkey
  FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE RESTRICT;

-- ---------- 3. Refuse accidental DELETEs ----------
CREATE OR REPLACE FUNCTION veva_prevent_delete() RETURNS trigger AS $$
BEGIN
  IF current_setting('veva.allow_delete', true) IS DISTINCT FROM 'on' THEN
    RAISE EXCEPTION 'Deleting from % is blocked: archive the record instead.', TG_TABLE_NAME
      USING ERRCODE = 'P0001', HINT = 'veva_delete_blocked';
  END IF;
  RETURN OLD;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS no_delete_users       ON users;
DROP TRIGGER IF EXISTS no_delete_categories  ON categories;
DROP TRIGGER IF EXISTS no_delete_products    ON products;
DROP TRIGGER IF EXISTS no_delete_orders      ON orders;
DROP TRIGGER IF EXISTS no_delete_order_items ON order_items;

CREATE TRIGGER no_delete_users       BEFORE DELETE ON users       FOR EACH ROW EXECUTE FUNCTION veva_prevent_delete();
CREATE TRIGGER no_delete_categories  BEFORE DELETE ON categories  FOR EACH ROW EXECUTE FUNCTION veva_prevent_delete();
CREATE TRIGGER no_delete_products    BEFORE DELETE ON products    FOR EACH ROW EXECUTE FUNCTION veva_prevent_delete();
CREATE TRIGGER no_delete_orders      BEFORE DELETE ON orders      FOR EACH ROW EXECUTE FUNCTION veva_prevent_delete();
CREATE TRIGGER no_delete_order_items BEFORE DELETE ON order_items FOR EACH ROW EXECUTE FUNCTION veva_prevent_delete();

-- TRUNCATE skips row triggers, so block it separately (statement level).
CREATE OR REPLACE FUNCTION veva_prevent_truncate() RETURNS trigger AS $$
BEGIN
  IF current_setting('veva.allow_delete', true) IS DISTINCT FROM 'on' THEN
    RAISE EXCEPTION 'Truncating % is blocked.', TG_TABLE_NAME USING ERRCODE = 'P0001';
  END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS no_truncate_users       ON users;
DROP TRIGGER IF EXISTS no_truncate_categories  ON categories;
DROP TRIGGER IF EXISTS no_truncate_products    ON products;
DROP TRIGGER IF EXISTS no_truncate_orders      ON orders;
DROP TRIGGER IF EXISTS no_truncate_order_items ON order_items;

CREATE TRIGGER no_truncate_users       BEFORE TRUNCATE ON users       FOR EACH STATEMENT EXECUTE FUNCTION veva_prevent_truncate();
CREATE TRIGGER no_truncate_categories  BEFORE TRUNCATE ON categories  FOR EACH STATEMENT EXECUTE FUNCTION veva_prevent_truncate();
CREATE TRIGGER no_truncate_products    BEFORE TRUNCATE ON products    FOR EACH STATEMENT EXECUTE FUNCTION veva_prevent_truncate();
CREATE TRIGGER no_truncate_orders      BEFORE TRUNCATE ON orders      FOR EACH STATEMENT EXECUTE FUNCTION veva_prevent_truncate();
CREATE TRIGGER no_truncate_order_items BEFORE TRUNCATE ON order_items FOR EACH STATEMENT EXECUTE FUNCTION veva_prevent_truncate();

-- ---------- 4. One order per checkout attempt ----------
ALTER TABLE orders ADD COLUMN IF NOT EXISTS client_request_id UUID;
CREATE UNIQUE INDEX IF NOT EXISTS uq_orders_user_request
  ON orders(user_id, client_request_id) WHERE client_request_id IS NOT NULL;
