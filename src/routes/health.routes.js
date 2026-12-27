const { Router } = require('express');
const database = require('../database/pool');
const redis = require('../database/redis');

const router = Router();

// Liveness only: does not check MySQL or Redis.
router.get('/', (req, res) => {
  res.status(200).json({
    status: 'ok',
    service: 'tomato-live-backend',
    uptime: process.uptime(),
    timestamp: new Date().toISOString(),
  });

  router.get('/ready', async (req, res) => {
    const [mysql, cache] = await Promise.all([
      database.checkHealth(),
      redis.checkHealth(),
    ]);
    if (!mysql.ok || !cache.ok) {
      return res.status(503).json({
        status: 'unavailable',
        service: 'tomato-live-backend',
        mysql,
        redis: cache,
        timestamp: new Date().toISOString(),
      });
    }
    return res.status(200).json({
      status: 'ready',
      service: 'tomato-live-backend',
      mysql,
      redis: cache,
      timestamp: new Date().toISOString(),
    });
  });
});

module.exports = router;
