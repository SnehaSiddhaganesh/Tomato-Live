exports.up = (knex) =>
  knex.raw(`
    CREATE TABLE webhook_events (
      id                  BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
      provider_event_id   VARCHAR(128) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
      payment_id          BIGINT UNSIGNED NULL,
      order_id            BIGINT UNSIGNED NOT NULL,
      event_type          VARCHAR(30) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
      amount              DECIMAL(12,2) NOT NULL,
      provider_timestamp  DATETIME(3) NOT NULL,
      expires_at          DATETIME(3) NOT NULL,
      payload_hash        CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
      status              VARCHAR(20) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'PROCESSED',
      processed_at        DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      PRIMARY KEY (id),
      UNIQUE KEY uq_webhook_events_provider_event (provider_event_id),
      KEY idx_webhook_events_order (order_id),
      KEY idx_webhook_events_expires (expires_at),
      CONSTRAINT fk_webhook_events_payment FOREIGN KEY (payment_id) REFERENCES payments (id),
      CONSTRAINT fk_webhook_events_order FOREIGN KEY (order_id) REFERENCES orders (id),
      CONSTRAINT chk_webhook_events_amount CHECK (amount >= 0),
      CONSTRAINT chk_webhook_events_type
        CHECK (event_type IN ('payment.succeeded', 'payment.failed')),
      CONSTRAINT chk_webhook_events_status CHECK (status IN ('PROCESSED')),
      CONSTRAINT chk_webhook_events_payload_hash
        CHECK (CHAR_LENGTH(payload_hash) = 64)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

exports.down = (knex) => knex.raw('DROP TABLE webhook_events');
