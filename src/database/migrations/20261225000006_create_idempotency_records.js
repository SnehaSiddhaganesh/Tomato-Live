exports.up = (knex) =>
  knex.raw(`
    CREATE TABLE idempotency_records (
      id              BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
      user_id         BIGINT UNSIGNED NOT NULL,
      idempotency_key VARCHAR(128) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
      request_method  VARCHAR(10) CHARACTER SET ascii NOT NULL,
      request_path    VARCHAR(255) NOT NULL,
      request_hash    CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
      status          VARCHAR(20) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'IN_PROGRESS',
      response_status SMALLINT UNSIGNED NULL,
      response_body   JSON NULL,
      order_id        BIGINT UNSIGNED NULL,
      created_at      DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      expires_at      DATETIME(3) NOT NULL,
      PRIMARY KEY (id),
      UNIQUE KEY uq_idempotency_user_key (user_id, idempotency_key),
      KEY idx_idempotency_expires (expires_at),
      KEY idx_idempotency_order (order_id),
      CONSTRAINT fk_idempotency_user FOREIGN KEY (user_id) REFERENCES users (id),
      CONSTRAINT fk_idempotency_order FOREIGN KEY (order_id) REFERENCES orders (id),
      CONSTRAINT chk_idempotency_key CHECK (CHAR_LENGTH(idempotency_key) > 0),
      CONSTRAINT chk_idempotency_status CHECK (status IN ('IN_PROGRESS', 'COMPLETED')),
      CONSTRAINT chk_idempotency_response
        CHECK (status = 'IN_PROGRESS' OR response_status IS NOT NULL)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

exports.down = (knex) => knex.raw('DROP TABLE idempotency_records');
