// Rate limit counters in a real Redis, shared by two app instances.
const request = require('supertest');
const env = require('../../src/config/env');
const createApp = require('../../src/config/express');
const { createRedisManager } = require('../../src/database/redis');

const redis = createRedisManager(
  { ...env.redis, keyPrefix: `${env.redis.keyPrefix}:sec` },
  { logger: { log() {}, warn() {}, error() {} } }
);
const config = {
  ...env,
  nodeEnv: 'test',
  rateLimit: { store: 'redis', api: { max: 50, windowMs: 60000 }, auth: { max: 3, windowMs: 1000 } },
};
const first = createApp(config, { redis });
const second = createApp(config, { redis });

beforeAll(async () => {
  expect(await redis.checkHealth()).toMatchObject({ ok: true });
});
afterAll(async () => {
  const keys = await redis.getClient().keys(`${env.redis.keyPrefix}:sec:*`);
  if (keys.length) await redis.getClient().del(...keys);
  await redis.close();
});

it('shares limits across instances, sets an expiry and resets', async () => {
  const hit = (app) => request(app).post('/api/auth/anything');

  const statuses = [];
  for (const app of [first, second, first, second]) statuses.push((await hit(app)).status);
  expect(statuses).toEqual([404, 404, 404, 429]);

  const [key] = await redis.getClient().keys(`${env.redis.keyPrefix}:sec:ratelimit:auth:*`);
  expect(await redis.getClient().pttl(key)).toBeGreaterThan(0);

  await new Promise((resolve) => setTimeout(resolve, 1100));
  expect((await hit(second)).status).toBe(404);
});

it('counts concurrent requests exactly', async () => {
  await new Promise((resolve) => setTimeout(resolve, 1100));
  const results = await Promise.all(
    Array.from({ length: 10 }, () => request(first).post('/api/auth/anything'))
  );
  expect(results.filter((res) => res.status === 429)).toHaveLength(7);
});
