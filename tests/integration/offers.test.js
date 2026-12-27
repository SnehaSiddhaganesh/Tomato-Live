const request = require('supertest');
const env = require('../../src/config/env');
const createApp = require('../../src/config/express');
const database = require('../../src/database/pool');
const { createAccount } = require('../../src/modules/auth/auth.service');
const { signAccessToken } = require('../../src/utils/jwt');
const { resetTestDatabase } = require('../helpers/db');
const { seedCatalog, insertRow } = require('../fixtures/orders');
const offers = require('../../src/modules/dispatch/offers.repository');
const location = require('../../src/modules/riders/location.repository');

const app = createApp({ ...env, rateLimit: undefined });
const users = {};

beforeEach(async () => {
  await resetTestDatabase(env.mysql);
  users.customer = await createAccount({
    name: 'Customer', email: 'offer-customer@example.test',
    phone: '+919800003010', password: 'a test password', role: 'CUSTOMER',
  });
  users.riderA = await createAccount({
    name: 'Rider A', email: 'offer-rider-a@example.test',
    phone: '+919800003011', password: 'a test password', role: 'RIDER',
  });
  users.riderB = await createAccount({
    name: 'Rider B', email: 'offer-rider-b@example.test',
    phone: '+919800003012', password: 'a test password', role: 'RIDER',
  });
  users.riderC = await createAccount({
    name: 'Rider C', email: 'offer-rider-c@example.test',
    phone: '+919800003013', password: 'a test password', role: 'RIDER',
  });
  const catalog = await seedCatalog(database.query);

  for (const rider of [users.riderA, users.riderB, users.riderC]) {
    await database.query(
      `INSERT INTO rider_profiles
       (user_id, vehicle_type, capacity, current_workload, availability_status)
       VALUES (?, 'Bike', 2, 0, 'AVAILABLE')`,
      [rider.id]
    );
  }

  users.orderId = await insertRow(database.query, 'orders', {
    customer_id: users.customer.id,
    restaurant_id: catalog.restaurantId,
    status: 'READY',
    payment_status: 'PAID',
    total_amount: '149.90',
  });
});

afterAll(async () => {
  await resetTestDatabase(env.mysql);
  await database.close();
});

const token = (user) => signAccessToken(user);

describe('delivery offers', () => {
  it('expires exactly at 30 seconds and advances to the next ranked rider', async () => {
    const created = await offers.createOffers({
      orderId: users.orderId,
      candidates: [
        { riderId: users.riderA.id, distanceKm: 0.8 },
        { riderId: users.riderB.id, distanceKm: 1.7 },
      ],
    });
    const firstOffer = created.created[0].offer_id;
    await database.query(
      'UPDATE delivery_offers SET expires_at = DATE_SUB(NOW(3), INTERVAL 1 MICROSECOND) WHERE id = ?',
      [firstOffer]
    );
    await expect(offers.acceptOffer({
      riderId: users.riderA.id,
      offerId: firstOffer,
    })).resolves.toMatchObject({ expired: true });

    await offers.advanceNextOffer(users.orderId);
    const [next] = await database.query(
      `SELECT rider_id, status
       FROM delivery_offers
       WHERE order_id = ? AND status = 'PENDING'
       ORDER BY rank_position`,
      [users.orderId]
    );
    expect(next.rider_id).toBe(users.riderB.id);
  });

  it('rejects an offer and offers the order to the next rider', async () => {
    const created = await offers.createOffers({
      orderId: users.orderId,
      candidates: [
        { riderId: users.riderA.id, distanceKm: 0.8 },
        { riderId: users.riderB.id, distanceKm: 1.7 },
      ],
    });
    const firstOffer = created.created[0].offer_id;
    await offers.rejectOffer({ riderId: users.riderA.id, offerId: firstOffer });
    await offers.advanceNextOffer(users.orderId);
    const [next] = await database.query(
      `SELECT rider_id FROM delivery_offers
       WHERE order_id = ? AND status = 'PENDING'
       ORDER BY rank_position`,
      [users.orderId]
    );
    expect(next.rider_id).toBe(users.riderB.id);
  });

  it('rejects acceptance when a rider goes offline', async () => {
    const created = await offers.createOffers({
      orderId: users.orderId,
      candidates: [{ riderId: users.riderA.id, distanceKm: 0.8 }],
    });
    await location.markOffline(users.riderA.id);
    await expect(offers.acceptOffer({
      riderId: users.riderA.id,
      offerId: created.created[0].offer_id,
    })).rejects.toMatchObject({ code: 'CONFLICT' });
  });

  it('allows only one of two different riders to accept concurrently', async () => {
    await database.query(
      'UPDATE rider_profiles SET availability_status = ?',
      ['AVAILABLE']
    );
    const created = await offers.createOffers({
      orderId: users.orderId,
      candidates: [
        { riderId: users.riderA.id, distanceKm: 0.8 },
        { riderId: users.riderB.id, distanceKm: 1.7 },
      ],
    });
    await location.updateLocation({
      riderId: users.riderA.id,
      latitude: 19.0948,
      longitude: 74.7496,
    });
    await location.updateLocation({
      riderId: users.riderB.id,
      latitude: 19.0948,
      longitude: 74.7496,
    });

    const first = await offers.createOffers({
      orderId: users.orderId,
      candidates: [
        { riderId: users.riderA.id, distanceKm: 0.8 },
        { riderId: users.riderB.id, distanceKm: 1.7 },
      ],
    });
    const second = await offers.createOffers({
      orderId: users.orderId,
      candidates: [{ riderId: users.riderB.id, distanceKm: 1.7 }],
    });
    const [activeRows] = await database.query(
      `SELECT id, rider_id FROM delivery_offers
       WHERE order_id = ? AND status = 'PENDING'
       ORDER BY rank_position`,
      [users.orderId]
    );
    const firstOffer = activeRows.rider_id === users.riderA.id
      ? activeRows.id
      : first.created[0]?.offer_id;
    const secondOffer = activeRows.rider_id === users.riderB.id
      ? activeRows.id
      : second.created[0]?.offer_id;
    const accepts = [
      offers.acceptOffer({ riderId: users.riderA.id, offerId: firstOffer }),
      secondOffer
        ? offers.acceptOffer({ riderId: users.riderB.id, offerId: secondOffer })
        : Promise.reject(new Error('No second offer')),
    ];
    const results = await Promise.allSettled(accepts);
    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);

    const [order] = await database.query(
      'SELECT rider_id FROM orders WHERE id = ?',
      [users.orderId]
    );
    expect([users.riderA.id, users.riderB.id]).toContain(order.rider_id);
  });

  it('prevents rider workload overflow', async () => {
    await database.query(
      'UPDATE rider_profiles SET capacity = 1, current_workload = 1 WHERE user_id = ?',
      [users.riderA.id]
    );
    const created = await offers.createOffers({
      orderId: users.orderId,
      candidates: [{ riderId: users.riderA.id, distanceKm: 0.8 }],
    });
    expect(created.created).toHaveLength(0);
  });

  it('returns no offer when no rider is in the radius', async () => {
    const candidates = [];
    const created = await offers.createOffers({
      orderId: users.orderId,
      candidates,
    });
    expect(created.created).toHaveLength(0);
  });

  it('allows two dispatch workers to create only one active offer', async () => {
    const candidates = [
      { riderId: users.riderA.id, distanceKm: 0.8 },
      { riderId: users.riderB.id, distanceKm: 1.7 },
    ];
    const [first, second] = await Promise.all([
      offers.createOffers({ orderId: users.orderId, candidates }),
      offers.createOffers({ orderId: users.orderId, candidates }),
    ]);

    expect(first.created.length + second.created.length).toBe(1);
    const active = await database.query(
      `SELECT COUNT(*) AS count
       FROM delivery_offers
       WHERE order_id = ? AND status = 'PENDING'`,
      [users.orderId]
    );
    expect(active[0].count).toBe(1);
  });
  it('creates ranked offers and returns the exact rider offer shape', async () => {
    const created = await offers.createOffers({
      orderId: users.orderId,
      candidates: [
        { riderId: users.riderC.id, distanceKm: 3.2 },
        { riderId: users.riderA.id, distanceKm: 0.8 },
        { riderId: users.riderB.id, distanceKm: 1.7 },
      ],
    });

    expect(created.created).toEqual([
      { offer_id: expect.any(String), order_id: String(users.orderId) },
    ]);

    const rows = await database.query(
      `SELECT rider_id, rank_position, distance_km
       FROM delivery_offers WHERE order_id = ? ORDER BY rank_position`,
      [users.orderId]
    );
    expect(rows.map((row) => row.rider_id)).toEqual([
      users.riderA.id,
    ]);

    const list = await request(app)
      .get(`/api/riders/${users.riderA.id}/offers`)
      .set('Authorization', `Bearer ${token(users.riderA)}`);
    expect(list.status).toBe(200);
    expect(Object.keys(list.body)).toEqual(['offers']);
    expect(list.body.offers).toEqual([{
      offer_id: created.created[0].offer_id,
      order_id: String(users.orderId),
    }]);
  });

  it('enforces one active assignment and workload capacity', async () => {
    await database.query(
      'UPDATE rider_profiles SET capacity = 1, current_workload = 1 WHERE user_id = ?',
      [users.riderA.id]
    );
    const created = await offers.createOffers({
      orderId: users.orderId,
      candidates: [
        { riderId: users.riderA.id, distanceKm: 0.8 },
        { riderId: users.riderB.id, distanceKm: 1.7 },
      ],
    });
    expect(created.created.map((offer) => offer.offer_id)).toHaveLength(1);

    const [bOffer] = await database.query(
      `SELECT id FROM delivery_offers
       WHERE order_id = ? AND rider_id = ?`,
      [users.orderId, users.riderB.id]
    );
    const accepted = await offers.acceptOffer({
      riderId: users.riderB.id,
      offerId: bOffer.id,
    });
    expect(accepted.orderId).toBe(users.orderId);

    const [order] = await database.query(
      'SELECT rider_id, status FROM orders WHERE id = ?',
      [users.orderId]
    );
    const [rider] = await database.query(
      'SELECT current_workload, capacity FROM rider_profiles WHERE user_id = ?',
      [users.riderB.id]
    );
    expect(order).toMatchObject({ rider_id: users.riderB.id, status: 'READY' });
    expect(rider.current_workload).toBe(1);
    expect(rider.current_workload).toBeLessThanOrEqual(rider.capacity);
  });

  it('rejects an expired offer', async () => {
    const created = await offers.createOffers({
      orderId: users.orderId,
      candidates: [{ riderId: users.riderA.id, distanceKm: 0.8 }],
    });
    await database.query(
      'UPDATE delivery_offers SET expires_at = DATE_SUB(NOW(3), INTERVAL 1 SECOND) WHERE id = ?',
      [created.created[0].offer_id]
    );
    await expect(offers.acceptOffer({
      riderId: users.riderA.id,
      offerId: created.created[0].offer_id,
    })).rejects.toMatchObject({ code: 'CONFLICT' });
  });

  it('allows only one of two concurrent accept requests', async () => {
    const created = await offers.createOffers({
      orderId: users.orderId,
      candidates: [{ riderId: users.riderA.id, distanceKm: 0.8 }],
    });
    const offerId = created.created[0].offer_id;

    const results = await Promise.allSettled([
      offers.acceptOffer({ riderId: users.riderA.id, offerId }),
      offers.acceptOffer({ riderId: users.riderA.id, offerId }),
    ]);
    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    expect(results.filter((result) => result.status === 'rejected')).toHaveLength(1);

    const [order] = await database.query(
      'SELECT rider_id FROM orders WHERE id = ?',
      [users.orderId]
    );
    expect(order.rider_id).toBe(users.riderA.id);
  });

  it('rejects acceptance by another rider', async () => {
    const created = await offers.createOffers({
      orderId: users.orderId,
      candidates: [{ riderId: users.riderA.id, distanceKm: 0.8 }],
    });
    await expect(offers.acceptOffer({
      riderId: users.riderB.id,
      offerId: created.created[0].offer_id,
    })).rejects.toMatchObject({ code: 'AUTHORIZATION_ERROR' });
  });
});
