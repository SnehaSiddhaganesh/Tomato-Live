const env = require('../config/env');
const { createRedisManager } = require('./redis');

(async () => {
  const redis = createRedisManager(env.redis, {
    logger: { log() {}, warn() {}, error() {} },
  });
  const health = await redis.checkHealth();
  if (health.ok) {
    console.log(`Redis connection OK (${health.latencyMs} ms)`);
  } else {
    console.error(`Redis unavailable: ${health.code} ${health.message}`);
    process.exitCode = 1;
  }
  await redis.close();
})();
