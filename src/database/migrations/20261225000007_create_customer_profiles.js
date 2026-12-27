exports.up = (knex) =>
  knex.raw(`
    CREATE TABLE customer_profiles (
      user_id         BIGINT UNSIGNED NOT NULL,
      default_address VARCHAR(500) NOT NULL,
      latitude        DECIMAL(9,6) NULL,
      longitude       DECIMAL(9,6) NULL,
      created_at      DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      updated_at      DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
      PRIMARY KEY (user_id),
      CONSTRAINT fk_customer_profiles_user FOREIGN KEY (user_id) REFERENCES users (id),
      CONSTRAINT chk_customer_profiles_address CHECK (CHAR_LENGTH(TRIM(default_address)) > 0),
      CONSTRAINT chk_customer_profiles_latitude CHECK (latitude BETWEEN -90 AND 90),
      CONSTRAINT chk_customer_profiles_longitude CHECK (longitude BETWEEN -180 AND 180)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

exports.down = (knex) => knex.raw('DROP TABLE customer_profiles');
