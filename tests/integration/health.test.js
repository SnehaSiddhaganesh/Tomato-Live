const request = require('supertest');
const env = require('../../src/config/env');
const database = require('../../src/database/pool');
const redis = require('../../src/database/redis');
const app = require('../../app');
const responses = require('../fixtures/responses');

afterAll(() => Promise.all([database.close(), redis.close()]));

it('serves health with the test database and Redis connected', async () => {
  expect(await database.checkHealth()).toMatchObject({ ok: true });
  expect(await redis.checkHealth()).toMatchObject({ ok: true });
  expect(env.mysql.database).toMatch(/_test$/);

  const res = await request(app).get('/api/health');
  expect(res.status).toBe(200);
  expect(res.body).toEqual(responses.health);
});
