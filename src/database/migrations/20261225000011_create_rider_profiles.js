exports.up = (knex) =>
  knex.raw(`
    CREATE TABLE rider_profiles (
      user_id                 BIGINT UNSIGNED NOT NULL,
      vehicle_type            VARCHAR(50) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL,
      capacity                SMALLINT UNSIGNED NOT NULL,
      current_workload        SMALLINT UNSIGNED NOT NULL DEFAULT 0,
      availability_status     VARCHAR(20) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'UNAVAILABLE',
      last_location_timestamp DATETIME(3) NULL,
      created_at              DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      updated_at              DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
      PRIMARY KEY (user_id),
      KEY idx_rider_profiles_availability (availability_status, current_workload),
      CONSTRAINT fk_rider_profiles_user FOREIGN KEY (user_id) REFERENCES users (id),
      CONSTRAINT chk_rider_profiles_vehicle CHECK (CHAR_LENGTH(TRIM(vehicle_type)) > 0),
      CONSTRAINT chk_rider_profiles_capacity CHECK (capacity BETWEEN 1 AND 100),
      CONSTRAINT chk_rider_profiles_workload CHECK (current_workload <= 100),
      CONSTRAINT chk_rider_profiles_availability
        CHECK (availability_status IN ('AVAILABLE', 'UNAVAILABLE'))
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

exports.down = (knex) => knex.raw('DROP TABLE rider_profiles');
