const http = require('http');

let env;
try {
  env = require('./src/config/env');
} catch (err) {
  if (err.name !== 'EnvValidationError') throw err;
  console.error(err.message);
  process.exit(1);
}

const app = require('./app');
const database = require('./src/database/pool');
const redis = require('./src/database/redis');
const logger = require('./src/utils/logger');
const createShutdown = require('./src/utils/gracefulShutdown');
const { attachRealtimeGateway } = require('./src/modules/realtime/socket.gateway');

// Limits on how long a client may take to send a request (slow-request protection).
const server = http.createServer(
  {
    requestTimeout: env.requestTimeoutMs,
    headersTimeout: Math.min(env.requestTimeoutMs, 15000),
    connectionsCheckingInterval: 1000,
  },
  app
);

server.on('error', (err) => {
  console.error('Server error:', err.message);
  process.exit(1);
});

let realtime = null;

const shutdown = createShutdown({
  server,
  timeoutMs: env.shutdownTimeoutMs,
  // BullMQ workers added later must finish closing before redis.close runs.
  cleanup: [
    async () => {
      if (realtime) await realtime.close();
      await database.close();
      await redis.close();
    },
  ],
});

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('uncaughtException', (err) => {
  logger.error(logger.describeError(err));
  shutdown('uncaughtException', 1);
});
process.on('unhandledRejection', (reason) => {
  logger.error(logger.describeError(reason));
  shutdown('unhandledRejection', 1);
});

server.listen(env.port, () => {
  realtime = attachRealtimeGateway(server);
  dispatchWorker = createDispatchWorker();
  console.log(`Tomato Live API listening on port ${env.port}`);
  // Report only: the server keeps running and the pool reconnects when MySQL returns.
  database.checkHealth().then((health) => {
    if (health.ok) console.log('MySQL connection OK');
    else console.warn(`MySQL unavailable: ${health.code} ${health.message}`);
  });
  redis.checkHealth().then((health) => {
    if (health.ok) console.log('Redis health check OK');
    else console.warn(`Redis unavailable: ${health.code} ${health.message}`);
  });
});
