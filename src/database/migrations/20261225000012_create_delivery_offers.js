exports.up = (knex) =>
  knex.raw(`
    CREATE TABLE delivery_offers (
      id            CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
      order_id      BIGINT UNSIGNED NOT NULL,
      rider_id      BIGINT UNSIGNED NOT NULL,
      status        VARCHAR(20) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'PENDING',
      rank_position SMALLINT UNSIGNED NOT NULL,
      distance_km   DECIMAL(8,3) NOT NULL,
      expires_at    DATETIME(3) NOT NULL,
      responded_at  DATETIME(3) NULL,
      created_at    DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      PRIMARY KEY (id),
      UNIQUE KEY uq_delivery_offers_order_rank (order_id, rank_position),
      KEY idx_delivery_offers_rider_status (rider_id, status, expires_at),
      KEY idx_delivery_offers_order_status (order_id, status, expires_at),
      CONSTRAINT fk_delivery_offers_order FOREIGN KEY (order_id) REFERENCES orders (id),
      CONSTRAINT fk_delivery_offers_rider FOREIGN KEY (rider_id) REFERENCES users (id),
      CONSTRAINT chk_delivery_offers_status
        CHECK (status IN ('PENDING', 'ACCEPTED', 'REJECTED', 'EXPIRED')),
      CONSTRAINT chk_delivery_offers_distance CHECK (distance_km >= 0)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

exports.down = (knex) => knex.raw('DROP TABLE delivery_offers');
