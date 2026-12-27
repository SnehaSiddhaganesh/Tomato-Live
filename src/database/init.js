const mysql = require('mysql2/promise');
const env = require('../config/env');
const { connectionOptions } = require('../config/database');

// Creates the database if missing. Creates no tables.
const initializeDatabase = async (config = env.mysql) => {
  // Identifiers cannot be bound as parameters, so validate and escape the name.
  if (!/^[A-Za-z0-9_]{1,64}$/.test(config.database)) {
    throw new Error('DATABASE_NAME may contain only letters, digits and underscores (max 64)');
  }
  const connection = await mysql.createConnection(connectionOptions(config));
  try {
    await connection.query(
      `CREATE DATABASE IF NOT EXISTS ${mysql.escapeId(config.database)}
       CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`
    );
  } finally {
    await connection.end();
  }
  return config.database;
};

module.exports = initializeDatabase;

if (require.main === module) {
  initializeDatabase()
    .then((name) => console.log(`Database "${name}" is ready`))
    .catch((err) => {
      console.error(`Database initialization failed: ${err.code || ''} ${err.message}`);
      process.exitCode = 1;
    });
}
