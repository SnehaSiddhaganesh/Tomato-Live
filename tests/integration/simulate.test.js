const http = require('http');
const env = require('../../src/config/env');
const createApp = require('../../src/config/express');
const database = require('../../src/database/pool');
const redis = require('../../src/database/redis');
const { resetTestDatabase } = require('../helpers/db');
const { createDispatchWorker } = require('../../src/modules/dispatch/dispatch.worker');
const { runSimulation } = require('../../scripts/simulate');

let server;
let worker;
let baseUrl;

beforeAll(async () => {
  await resetTestDatabase(env.mysql);
  const app = createApp({
    ...env,
    evalEnabled: true,
    rateLimit: undefined,
  });
  server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  baseUrl = `http://127.0.0.1:${address.port}`;
  worker = createDispatchWorker();
});

beforeEach(async () => {
  await resetTestDatabase(env.mysql);
});

afterAll(async () => {
  if (worker) await worker.close();
  if (server) await new Promise((resolve) => server.close(resolve));
  await resetTestDatabase(env.mysql);
  await database.close();
  await redis.close();
});

describe('real load simulator integration', () => {
  it('creates actors and real orders through the HTTP API', async () => {
    if (!env.webhookSecret) throw new Error('WEBHOOK_SECRET is required');

    const result = await runSimulation({
      baseUrl,
      riders: 2,
      restaurants: 1,
      customers: 2,
      orders: 2,
      concurrency: 2,
      durationMs: 5000,
      gpsIntervalMs: 5000,
      nearLat: 19.9975,
      nearLng: 73.7898,
      riderCapacity: 2,
      webhookSecret: env.webhookSecret,
    });

    expect(result.createdOrders).toBe(2);
    expect(((await database.query(
      "SELECT COUNT(*) AS count FROM users WHERE role IN ('RIDER', 'RESTAURANT', 'CUSTOMER')"
    ))[0]).count).toBe(5);
    expect(((await database.query(
      'SELECT COUNT(*) AS count FROM orders'
    ))[0]).count).toBe(2);
  }, 30000);
});
