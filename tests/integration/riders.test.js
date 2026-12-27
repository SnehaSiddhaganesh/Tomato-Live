const request = require('supertest');
const env = require('../../src/config/env');
const createApp = require('../../src/config/express');
const database = require('../../src/database/pool');
const { createAccount } = require('../../src/modules/auth/auth.service');
const { signAccessToken } = require('../../src/utils/jwt');
const { resetTestDatabase } = require('../helpers/db');
const redis = require('../../src/database/redis');
const location = require('../../src/modules/riders/location.repository');

const app = createApp({ ...env, rateLimit: undefined });
const users = {};

const call = (method, path, who, body) => {
  const req = request(app)[method](`/api/riders${path}`)
    .set('Authorization', `Bearer ${signAccessToken(users[who])}`);
  return body === undefined ? req : req.send(body);
};

beforeEach(async () => {
  await resetTestDatabase(env.mysql);
  users.rider = await createAccount({
    name: 'Rider',
    email: 'rider-profile@example.test',
    phone: '+919800002010',
    password: 'a test password',
    role: 'RIDER',
  });
  users.otherRider = await createAccount({
    name: 'Other Rider',
    email: 'other-rider-profile@example.test',
    phone: '+919800002011',
    password: 'a test password',
    role: 'RIDER',
  });
  users.customer = await createAccount({
    name: 'Customer',
    email: 'rider-customer@example.test',
    phone: '+919800002012',
    password: 'a test password',
    role: 'CUSTOMER',
  });
});

afterAll(async () => {
  await resetTestDatabase(env.mysql);
  await redis.close();
  await database.close();
});

describe('rider profile APIs', () => {
  it('creates and retrieves a rider profile', async () => {
    const created = await call('post', '/me', 'rider', {
      vehicleType: 'Motorcycle',
      capacity: 3,
    });
    expect(created.status).toBe(201);
    expect(created.body.data).toEqual({
      riderId: users.rider.id,
      vehicleType: 'Motorcycle',
      capacity: 3,
      currentWorkload: 0,
      availabilityStatus: 'UNAVAILABLE',
      lastLocationTimestamp: null,
    });

    expect((await call('get', '/me', 'rider')).body.data).toEqual(created.body.data);
  });

  it('does not allow profile creation twice or creation by another role', async () => {
    expect((await call('post', '/me', 'rider', {
      vehicleType: 'Bike',
      capacity: 1,
    })).status).toBe(201);
    expect((await call('post', '/me', 'rider', {
      vehicleType: 'Bike',
      capacity: 2,
    })).status).toBe(409);
    expect((await call('post', '/me', 'customer', {
      vehicleType: 'Bike',
      capacity: 2,
    })).status).toBe(403);
  });

  it('updates availability and rejects availability at full capacity', async () => {
    await call('post', '/me', 'rider', { vehicleType: 'Scooter', capacity: 1 });
    expect((await call('patch', '/me/availability', 'rider', {
      availabilityStatus: 'AVAILABLE',
    })).status).toBe(200);

    await database.query(
      'UPDATE rider_profiles SET current_workload = 1 WHERE user_id = ?',
      [users.rider.id]
    );
    expect((await call('patch', '/me/availability', 'rider', {
      availabilityStatus: 'AVAILABLE',
    })).status).toBe(409);

    expect((await call('patch', '/me/availability', 'rider', {
      isAvailable: false,
    })).body.data.availabilityStatus).toBe('UNAVAILABLE');
  });

  it('enforces capacity against current workload', async () => {
    await call('post', '/me', 'rider', { vehicleType: 'Bike', capacity: 3 });
    await database.query(
      'UPDATE rider_profiles SET current_workload = 3 WHERE user_id = ?',
      [users.rider.id]
    );

    expect((await call('patch', '/me', 'rider', { capacity: 2 })).status).toBe(409);
    expect((await call('patch', '/me', 'rider', { vehicleType: 'Scooter' })).status).toBe(200);
  });

  it('requires rider authentication and returns missing profile appropriately', async () => {
    expect((await request(app).get('/api/riders/me')).status).toBe(401);
    expect((await call('get', '/me', 'rider')).status).toBe(404);
  });

  it('updates a rider location in Redis and MySQL', async () => {
    await call('post', '/me', 'rider', { vehicleType: 'Bike', capacity: 2 });
    const ping = await call('post', `/${users.rider.id}/location`, 'rider', {
      latitude: 19.0948,
      longitude: 74.7496,
    });

    expect(ping.status).toBe(200);
    expect(ping.body.data).toMatchObject({
      riderId: users.rider.id,
      latitude: 19.0948,
      longitude: 74.7496,
    });
    expect(ping.body.data.lastSeenAt).toEqual(expect.any(String));

    const [row] = await database.query(
      'SELECT last_location_timestamp FROM rider_profiles WHERE user_id = ?',
      [users.rider.id]
    );
    expect(row.last_location_timestamp).toBeInstanceOf(Date);
  });

  it('rejects invalid coordinates and another rider identity', async () => {
    await call('post', '/me', 'rider', { vehicleType: 'Bike', capacity: 2 });

    expect((await call('post', `/${users.rider.id}/location`, 'rider', {
      latitude: 91,
      longitude: 74,
    })).status).toBe(400);
    expect((await call('post', `/${users.otherRider.id}/location`, 'rider', {
      latitude: 19,
      longitude: 74,
    })).status).toBe(403);
  });

  it('returns nearest available riders within the configured radius', async () => {
    await call('post', '/me', 'rider', { vehicleType: 'Bike', capacity: 2 });
    await call('patch', '/me/availability', 'rider', { isAvailable: true });
    await call('post', `/${users.rider.id}/location`, 'rider', {
      latitude: 19.0948,
      longitude: 74.7496,
    });

    const nearby = await request(app).get(
      '/api/riders/nearby?latitude=19.0948&longitude=74.7496&radiusKm=5&limit=10'
    );
    expect(nearby.status).toBe(200);
    expect(nearby.body.data).toEqual([
      expect.objectContaining({
        riderId: users.rider.id,
        latitude: expect.any(Number),
        longitude: expect.any(Number),
        distanceKm: expect.any(Number),
        lastSeenAt: expect.any(String),
      }),
    ]);
  });

  it('excludes stale riders and recovers dispatch eligibility after fresh pings', async () => {
    await call('post', '/me', 'rider', { vehicleType: 'Bike', capacity: 2 });
    await call('patch', '/me/availability', 'rider', { isAvailable: true });
    await call('post', `/${users.rider.id}/location`, 'rider', {
      latitude: 19.0948,
      longitude: 74.7496,
    });

    expect(await location.isDispatchable(users.rider.id)).toBe(true);
    await redis.getClient().del(location.seenKey(users.rider.id));
    expect(await location.isDispatchable(users.rider.id)).toBe(false);

    await call('post', `/${users.rider.id}/location`, 'rider', {
      latitude: 19.0948,
      longitude: 74.7496,
    });
    expect(await location.isDispatchable(users.rider.id)).toBe(true);
  });
});
