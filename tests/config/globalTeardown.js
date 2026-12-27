const { applyIntegrationEnv } = require('./env');

// Removes only what the tests own. Set KEEP_TEST_DB=true to inspect the database afterwards.
module.exports = async () => {
  applyIntegrationEnv();
  const env = require('../../src/config/env');
  const { dropTestDatabase } = require('../helpers/db');
  const { createTestRedis, deleteByPrefix } = require('../helpers/redis');

  const redis = createTestRedis(env.redis);
  try {
    await redis.connect();
    await deleteByPrefix(redis, `tomato-test:${process.env.TEST_RUN_ID}:`);
  } finally {
    redis.disconnect();
    if (process.env.KEEP_TEST_DB !== 'true') await dropTestDatabase(env.mysql);
  }
};
