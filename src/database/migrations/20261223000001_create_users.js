// Never edit a migration that has been applied anywhere. Add a new one instead.
exports.up = (knex) =>
  knex.raw(`
    CREATE TABLE users (
      id            BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
      name          VARCHAR(100) NOT NULL,
      email         VARCHAR(254) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
      phone         VARCHAR(16) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
      password_hash CHAR(60) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
      -- VARCHAR with CHECK, not ENUM: a NOT NULL ENUM silently defaults to its first value.
      role          VARCHAR(20) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
      status        VARCHAR(20) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'ACTIVE',
      created_at    DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      updated_at    DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
      PRIMARY KEY (id),
      UNIQUE KEY uq_users_email (email),
      UNIQUE KEY uq_users_phone (phone),
      KEY idx_users_role_status (role, status),
      CONSTRAINT chk_users_role CHECK (role IN ('CUSTOMER', 'RESTAURANT', 'RIDER', 'ADMIN')),
      CONSTRAINT chk_users_status
        CHECK (status IN ('PENDING', 'ACTIVE', 'SUSPENDED', 'DEACTIVATED')),
      CONSTRAINT chk_users_name CHECK (CHAR_LENGTH(TRIM(name)) > 0),
      CONSTRAINT chk_users_email CHECK (email LIKE '_%@_%'),
      CONSTRAINT chk_users_phone CHECK (phone REGEXP '^[+][1-9][0-9]{7,14}$'),
      CONSTRAINT chk_users_password_hash
        CHECK (password_hash REGEXP '^[$]2[aby][$][0-9]{2}[$][./A-Za-z0-9]{53}$')
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

exports.down = (knex) => knex.raw('DROP TABLE users');
