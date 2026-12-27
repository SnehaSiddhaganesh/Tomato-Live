const env = require('../config/env');
const database = require('../database/pool');
const redis = require('../database/redis');
const { createDispatchWorker } = require('../modules/dispatch/dispatch.worker');
const logger = require('../utils/logger');

const worker = createDispatchWorker();

const shutdown = async (signal) => {
  logger.log(`Dispatch worker received ${signal}`);
  await worker.close();
  await database.close();
  await redis.close();
  process.exit(0);
};

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('uncaughtException', async (err) => {
  logger.error(logger.describeError(err));
  await worker.close();
  await database.close();
  await redis.close();
  process.exit(1);
});

