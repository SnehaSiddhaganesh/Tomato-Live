const { Router } = require('express');

const router = Router();

// Liveness only: does not check MySQL or Redis.
router.get('/', (req, res) => {
  res.status(200).json({
    status: 'ok',
    service: 'tomato-live-backend',
    uptime: process.uptime(),
    timestamp: new Date().toISOString(),
  });
});

module.exports = router;
