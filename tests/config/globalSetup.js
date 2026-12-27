const { applyIntegrationEnv } = require('./env');

// Creates the test database once, and fails early with a clear message.
module.exports = async () => {
  applyIntegrationEnv();
  const env = require('../../src/config/env');
  const { createTestDatabase } = require('../helpers/db');
  const { createTestRedis } = require('../helpers/redis');

  try {
    await createTestDatabase(env.mysql);
    await require('../../src/database/migrate').migrateUp(env.mysql);
  } catch (err) {
    throw new Error(
      `Cannot prepare the test database "${env.mysql.database}" (${err.code}). ` +
        'Check that MySQL is running and the user has privileges on it (see README, Testing).'
    );
  }
  const redis = createTestRedis(env.redis);
  try {
    await redis.connect();
    await redis.ping();
  } catch (err) {
    throw new Error(`Cannot reach the test Redis (${err.code || err.name}). Is it running?`);
  } finally {
    redis.disconnect();
  }
};
