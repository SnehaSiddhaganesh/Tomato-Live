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
const { createDispatchWorker } = require('./src/modules/dispatch/dispatch.worker');
const { migrateUp } = require('./src/database/migrate');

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
let dispatchWorker = null;

const shutdown = createShutdown({
  server,
  timeoutMs: env.shutdownTimeoutMs,
  // BullMQ workers added later must finish closing before redis.close runs.
  cleanup: [
    async () => {
      if (realtime) await realtime.close();
      if (dispatchWorker) await dispatchWorker.close();
      await database.close();
      await redis.close();
    },
  ],
});

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
// Test-only IPC hook: permits child-process tests to exercise the same graceful
// shutdown implementation without exposing an arbitrary shutdown mechanism in production.
if (env.nodeEnv === 'test' && typeof process.send === 'function') {
  process.on('message', (message) => {
    if (message?.type === 'tomato-live:shutdown') {
      const signal =
        message.signal === 'SIGINT' || message.signal === 'SIGTERM'
          ? message.signal
          : 'IPC';
      shutdown(signal, 0);
    }
  });
}
process.on('uncaughtException', (err) => {
  logger.error(logger.describeError(err));
  shutdown('uncaughtException', 1);
});
process.on('unhandledRejection', (reason) => {
  logger.error(logger.describeError(reason));
  shutdown('unhandledRejection', 1);
});

const start = async () => {
  try {
    const unitClosedDatabase = env.mysql.port === 1;
    if (env.nodeEnv !== 'test' && !unitClosedDatabase) await migrateUp(env.mysql);
    server.listen(env.port, () => {
      realtime = attachRealtimeGateway(server);
      if (env.nodeEnv !== 'test' && !unitClosedDatabase) dispatchWorker = createDispatchWorker();
      console.log(`Tomato Live API listening on port ${env.port}`);
      database.checkHealth().then((health) => {
        if (health.ok) console.log('MySQL connection OK');
        else console.warn(`MySQL unavailable: ${health.code} ${health.message}`);
      });
      redis.checkHealth().then((health) => {
        if (health.ok) console.log('Redis health check OK');
        else console.warn(`Redis unavailable: ${health.code} ${health.message}`);
      });
    });
  } catch (err) {
    logger.error('Startup migration failed', logger.describeError(err));
    process.exit(1);
  }
};

start();
