// TiDB may not support MySQL 8's utf8mb4_0900 collations.
// Use TiDB/MySQL-compatible binary Unicode comparison on existing databases.
// Application authentication lowercases email input, preserving case-insensitive API behavior.
exports.up = (knex) =>
  knex.raw(`
    ALTER TABLE users
    MODIFY COLUMN email VARCHAR(254)
      CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL
  `);

exports.down = () => Promise.resolve();
