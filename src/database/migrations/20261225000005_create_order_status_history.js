exports.up = (knex) =>
  knex.raw(`
    CREATE TABLE order_status_history (
      id          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
      order_id    BIGINT UNSIGNED NOT NULL,
      from_status VARCHAR(20) CHARACTER SET ascii COLLATE ascii_bin NULL,
      to_status   VARCHAR(20) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
      changed_by  BIGINT UNSIGNED NULL,
      reason      VARCHAR(255) NULL,
      created_at  DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      PRIMARY KEY (id),
      KEY idx_history_order (order_id, id),
      KEY idx_history_changed_by (changed_by),
      CONSTRAINT fk_history_order FOREIGN KEY (order_id) REFERENCES orders (id),
      CONSTRAINT fk_history_changed_by FOREIGN KEY (changed_by) REFERENCES users (id),
      CONSTRAINT chk_history_from CHECK (from_status IN ('PLACED', 'ACCEPTED', 'REJECTED', 'PREPARING',
        'READY_FOR_PICKUP', 'PICKED_UP', 'DELIVERED', 'CANCELLED')),
      CONSTRAINT chk_history_to CHECK (to_status IN ('PLACED', 'ACCEPTED', 'REJECTED', 'PREPARING',
        'READY_FOR_PICKUP', 'PICKED_UP', 'DELIVERED', 'CANCELLED'))
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

exports.down = (knex) => knex.raw('DROP TABLE order_status_history');
