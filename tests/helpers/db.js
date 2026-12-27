const mysql = require('mysql2/promise');
const { connectionOptions } = require('../../src/config/database');
const initializeDatabase = require('../../src/database/init');

// Every destructive helper calls this first.
const assertTestDatabase = (name) => {
  if (!/^[A-Za-z0-9_]+_test$/.test(name || '')) {
    throw new Error(`Refusing to modify "${name}": test database names must end with _test`);
  }
};

const withConnection = async (config, work) => {
  const connection = await mysql.createConnection(connectionOptions(config));
  try {
    return await work(connection);
  } finally {
    await connection.end();
  }
};

const createTestDatabase = async (config) => {
  assertTestDatabase(config.database);
  await initializeDatabase(config);
};

// Empties every table (except migration bookkeeping) but keeps the schema. Use in beforeEach once tables exist.
const resetTestDatabase = async (config) => {
  assertTestDatabase(config.database);
  await withConnection(config, async (connection) => {
    const [tables] = await connection.query(
      "SELECT TABLE_NAME AS name FROM information_schema.TABLES WHERE TABLE_SCHEMA = ? AND TABLE_TYPE = 'BASE TABLE' AND TABLE_NAME NOT LIKE 'knex\\_%'",
      [config.database]
    );
    await connection.query('SET FOREIGN_KEY_CHECKS = 0');
    for (const { name } of tables) {
      await connection.query('TRUNCATE TABLE ??.??', [config.database, name]);
    }
    await connection.query('SET FOREIGN_KEY_CHECKS = 1');
  });
};

const dropTestDatabase = async (config) => {
  assertTestDatabase(config.database);
  await withConnection(config, (connection) =>
    connection.query('DROP DATABASE IF EXISTS ??', [config.database])
  );
};

module.exports = { assertTestDatabase, createTestDatabase, resetTestDatabase, dropTestDatabase };
