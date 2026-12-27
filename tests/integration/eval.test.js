const request = require('supertest');
const env = require('../../src/config/env');
const createApp = require('../../src/config/express');
const database = require('../../src/database/pool');
const redis = require('../../src/database/redis');
const { verifyAccessToken } = require('../../src/utils/jwt');
const { resetTestDatabase } = require('../helpers/db');

const enabledApp = createApp({ ...env, evalEnabled: true, rateLimit: undefined });
const disabledApp = createApp({ ...env, evalEnabled: false, rateLimit: undefined });

beforeEach(async () => {
  await resetTestDatabase(env.mysql);
});

afterAll(async () => {
  await resetTestDatabase(env.mysql);
  await database.close();
  await redis.close();
});

describe('POST /api/eval/actors', () => {
  it('is a consistent 404 when evaluation mode is disabled', async () => {
    const res = await request(disabledApp)
      .post('/api/eval/actors')
      .send({
        riders: 2,
        restaurants: 1,
        customers: 2,
        near: { lat: 19.9975, lng: 73.7898 },
        rider_capacity: 2,
      });

    expect(res.status).toBe(404);
    expect(res.body).toMatchObject({
      success: false,
      error: { code: 'NOT_FOUND' },
    });
  });

  it('creates real riders, restaurants and customers with valid tokens', async () => {
    const res = await request(enabledApp)
      .post('/api/eval/actors')
      .send({
        riders: 3,
        restaurants: 2,
        customers: 4,
        near: { lat: 19.9975, lng: 73.7898 },
        rider_capacity: 2,
      });

    expect(res.status).toBe(200);
    expect(res.body.riders).toHaveLength(3);
    expect(res.body.restaurants).toHaveLength(2);
    expect(res.body.customers).toHaveLength(4);

    for (const rider of res.body.riders) {
      expect(rider).toEqual({
        id: expect.any(Number),
        token: expect.any(String),
        capacity: 2,
      });
      expect(verifyAccessToken(rider.token).subject).toBe(String(rider.id));
      const [profile] = await database.query(
        `SELECT capacity, availability_status, last_location_timestamp
         FROM rider_profiles WHERE user_id = ?`,
        [rider.id]
      );
      expect(profile).toMatchObject({
        capacity: 2,
        availability_status: 'AVAILABLE',
      });
      expect(profile.last_location_timestamp).not.toBeNull();
      expect(await redis.getClient().exists(
        redis.key('riders', 'seen', String(rider.id))
      )).toBe(1);
    }

    expect(((await database.query(
      "SELECT COUNT(*) AS count FROM users WHERE role = 'RESTAURANT'"
    ))[0]).count).toBe(2);
    expect(((await database.query(
      "SELECT COUNT(*) AS count FROM users WHERE role = 'CUSTOMER'"
    ))[0]).count).toBe(4);
  });

  it('validates counts, limits and coordinates', async () => {
    const cases = [
      { riders: 0, restaurants: 1, customers: 1, near: { lat: 20, lng: 73 }, rider_capacity: 2 },
      { riders: 101, restaurants: 1, customers: 1, near: { lat: 20, lng: 73 }, rider_capacity: 2 },
      { riders: 1, restaurants: 21, customers: 1, near: { lat: 20, lng: 73 }, rider_capacity: 2 },
      { riders: 1, restaurants: 1, customers: 101, near: { lat: 20, lng: 73 }, rider_capacity: 2 },
      { riders: 1, restaurants: 1, customers: 1, near: { lat: 91, lng: 73 }, rider_capacity: 2 },
      { riders: 1, restaurants: 1, customers: 1, near: { lat: 20, lng: 181 }, rider_capacity: 2 },
      { riders: 1, restaurants: 1, customers: 1, near: { lat: 20, lng: 73 }, rider_capacity: 101 },
    ];

    for (const body of cases) {
      const res = await request(enabledApp).post('/api/eval/actors').send(body);
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    }
  });
});
