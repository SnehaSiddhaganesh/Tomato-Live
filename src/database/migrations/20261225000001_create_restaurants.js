exports.up = (knex) =>
  knex.raw(`
    CREATE TABLE restaurants (
      id            BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
      owner_user_id BIGINT UNSIGNED NOT NULL,
      name          VARCHAR(150) NOT NULL,
      phone         VARCHAR(16) CHARACTER SET ascii COLLATE ascii_bin NULL,
      address       VARCHAR(500) NOT NULL,
      latitude      DECIMAL(9,6) NOT NULL,
      longitude     DECIMAL(9,6) NOT NULL,
      is_open       BOOLEAN NOT NULL DEFAULT FALSE,
      created_at    DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      updated_at    DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
      PRIMARY KEY (id),
      KEY idx_restaurants_owner (owner_user_id),
      CONSTRAINT fk_restaurants_owner FOREIGN KEY (owner_user_id) REFERENCES users (id),
      CONSTRAINT chk_restaurants_name CHECK (CHAR_LENGTH(TRIM(name)) > 0),
      CONSTRAINT chk_restaurants_latitude CHECK (latitude BETWEEN -90 AND 90),
      CONSTRAINT chk_restaurants_longitude CHECK (longitude BETWEEN -180 AND 180)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

exports.down = (knex) => knex.raw('DROP TABLE restaurants');
