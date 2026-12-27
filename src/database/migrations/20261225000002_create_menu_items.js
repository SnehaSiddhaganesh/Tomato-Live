exports.up = (knex) =>
  knex.raw(`
    CREATE TABLE menu_items (
      id            BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
      restaurant_id BIGINT UNSIGNED NOT NULL,
      name          VARCHAR(150) NOT NULL,
      description   VARCHAR(500) NULL,
      price         DECIMAL(10,2) NOT NULL,
      is_available  BOOLEAN NOT NULL DEFAULT TRUE,
      created_at    DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      updated_at    DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
      PRIMARY KEY (id),
      UNIQUE KEY uq_menu_items_name (restaurant_id, name),
      -- Target of the composite foreign key in order_items.
      UNIQUE KEY uq_menu_items_id_restaurant (id, restaurant_id),
      CONSTRAINT fk_menu_items_restaurant FOREIGN KEY (restaurant_id) REFERENCES restaurants (id),
      CONSTRAINT chk_menu_items_name CHECK (CHAR_LENGTH(TRIM(name)) > 0),
      CONSTRAINT chk_menu_items_price CHECK (price >= 0)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

exports.down = (knex) => knex.raw('DROP TABLE menu_items');
