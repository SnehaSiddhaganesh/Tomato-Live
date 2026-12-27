exports.up = (knex) =>
  knex.raw(`
    CREATE TABLE payments (
      id                BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
      order_id          BIGINT UNSIGNED NOT NULL,
      amount            DECIMAL(12,2) NOT NULL,
      currency          CHAR(3) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'INR',
      status            VARCHAR(20) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'PENDING',
      provider_reference VARCHAR(128) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
      created_at        DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      updated_at        DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
      completed_at      DATETIME(3) NULL,
      PRIMARY KEY (id),
      UNIQUE KEY uq_payments_order (order_id),
      UNIQUE KEY uq_payments_provider_reference (provider_reference),
      KEY idx_payments_status_created (status, created_at),
      CONSTRAINT fk_payments_order FOREIGN KEY (order_id) REFERENCES orders (id),
      CONSTRAINT chk_payments_amount CHECK (amount >= 0),
      CONSTRAINT chk_payments_currency CHECK (currency REGEXP '^[A-Z]{3}$'),
      CONSTRAINT chk_payments_status CHECK (status IN ('PENDING', 'SUCCEEDED', 'FAILED')),
      CONSTRAINT chk_payments_provider_reference CHECK (CHAR_LENGTH(provider_reference) > 0)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

exports.down = (knex) => knex.raw('DROP TABLE payments');
