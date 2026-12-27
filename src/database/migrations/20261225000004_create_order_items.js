exports.up = (knex) =>
  knex.raw(`
    CREATE TABLE order_items (
      id            BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
      order_id      BIGINT UNSIGNED NOT NULL,
      restaurant_id BIGINT UNSIGNED NOT NULL,
      menu_item_id  BIGINT UNSIGNED NOT NULL,
      -- Name and price are copied, so later menu changes do not rewrite past orders.
      item_name     VARCHAR(150) NOT NULL,
      unit_price    DECIMAL(10,2) NOT NULL,
      quantity      SMALLINT UNSIGNED NOT NULL,
      line_total    DECIMAL(12,2) AS (unit_price * quantity) STORED NOT NULL,
      created_at    DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      PRIMARY KEY (id),
      UNIQUE KEY uq_order_items_order_menu (order_id, menu_item_id),
      KEY idx_order_items_menu (menu_item_id, restaurant_id),
      -- Sharing restaurant_id means an order can only contain its own restaurant's items.
      CONSTRAINT fk_order_items_order
        FOREIGN KEY (order_id, restaurant_id) REFERENCES orders (id, restaurant_id),
      CONSTRAINT fk_order_items_menu_item
        FOREIGN KEY (menu_item_id, restaurant_id) REFERENCES menu_items (id, restaurant_id),
      CONSTRAINT chk_order_items_price CHECK (unit_price >= 0),
      CONSTRAINT chk_order_items_quantity CHECK (quantity BETWEEN 1 AND 100)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

exports.down = (knex) => knex.raw('DROP TABLE order_items');
