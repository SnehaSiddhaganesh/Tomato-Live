exports.up = (knex) =>
  knex.raw(`
    CREATE TABLE orders (
      id                 BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
      customer_id        BIGINT UNSIGNED NOT NULL,
      restaurant_id      BIGINT UNSIGNED NOT NULL,
      rider_id           BIGINT UNSIGNED NULL,
      status             VARCHAR(20) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'PLACED',
      payment_status     VARCHAR(20) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'PENDING',
      currency           CHAR(3) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'INR',
      total_amount       DECIMAL(12,2) NOT NULL,
      delivery_address   VARCHAR(500) NULL,
      delivery_latitude  DECIMAL(9,6) NULL,
      delivery_longitude DECIMAL(9,6) NULL,
      created_at         DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      updated_at         DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
      PRIMARY KEY (id),
      UNIQUE KEY uq_orders_id_restaurant (id, restaurant_id),
      KEY idx_orders_customer_created (customer_id, created_at),
      KEY idx_orders_restaurant_status (restaurant_id, status, created_at),
      KEY idx_orders_rider_status (rider_id, status),
      KEY idx_orders_status_created (status, created_at),
      CONSTRAINT fk_orders_customer FOREIGN KEY (customer_id) REFERENCES users (id),
      CONSTRAINT fk_orders_restaurant FOREIGN KEY (restaurant_id) REFERENCES restaurants (id),
      CONSTRAINT fk_orders_rider FOREIGN KEY (rider_id) REFERENCES users (id),
      CONSTRAINT chk_orders_status CHECK (status IN ('PLACED', 'ACCEPTED', 'REJECTED', 'PREPARING',
        'READY_FOR_PICKUP', 'PICKED_UP', 'DELIVERED', 'CANCELLED')),
      CONSTRAINT chk_orders_payment_status
        CHECK (payment_status IN ('PENDING', 'PAID', 'FAILED', 'REFUNDED')),
      CONSTRAINT chk_orders_currency CHECK (currency REGEXP '^[A-Z]{3}$'),
      CONSTRAINT chk_orders_total CHECK (total_amount >= 0),
      CONSTRAINT chk_orders_latitude CHECK (delivery_latitude BETWEEN -90 AND 90),
      CONSTRAINT chk_orders_longitude CHECK (delivery_longitude BETWEEN -180 AND 180)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

exports.down = (knex) => knex.raw('DROP TABLE orders');
