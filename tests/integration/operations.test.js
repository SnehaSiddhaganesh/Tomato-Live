const request = require('supertest');
const env = require('../../src/config/env');
const createApp = require('../../src/config/express');
const database = require('../../src/database/pool');
const { createAccount } = require('../../src/modules/auth/auth.service');
const { signAccessToken } = require('../../src/utils/jwt');
const { resetTestDatabase } = require('../helpers/db');
const { seedCatalog } = require('../fixtures/orders');

const app = createApp({ ...env, rateLimit: undefined });
const users = {};
let catalog;

afterAll(async () => {
  await resetTestDatabase(env.mysql);
  await database.close();
});

const token = (who) => signAccessToken(users[who]);
const getClassification = (who, orderId) => {
  const call = request(app).get(
    `/api/operations/orders/${orderId}/delay-classification`
  );
  if (who) call.set('Authorization', `Bearer ${token(who)}`);
  return call;
};

describe('GET /api/operations/orders/:orderId/delay-classification', () => {
  let orderId;

  beforeEach(async () => {
    await resetTestDatabase(env.mysql);
    users.admin = await createAccount({
      name: 'Admin',
      email: 'operations-admin@example.test',
      phone: '+919800002010',
      password: 'a test password',
      role: 'ADMIN',
    });
    users.customer = await createAccount({
      name: 'Customer',
      email: 'operations-customer@example.test',
      phone: '+919800002011',
      password: 'a test password',
      role: 'CUSTOMER',
    });
    catalog = await seedCatalog(database.query);

    const [order] = await database.query(
      `INSERT INTO orders
       (customer_id, restaurant_id, status, payment_status, currency, total_amount,
        delivery_latitude, delivery_longitude)
       VALUES (?, ?, 'READY', 'PAID', 'INR', 299.90, 19.12, 74.72)`,
      [users.customer.id, catalog.restaurantId]
    );
    orderId = order.insertId;
  });

  it('requires authentication and ADMIN authorization', async () => {
    expect((await getClassification(null, orderId)).status).toBe(401);
    expect((await getClassification('customer', orderId)).status).toBe(403);
  });

  it('returns rider assignment classification and database evidence', async () => {
    await database.query(
      `INSERT INTO order_status_history
       (order_id, from_status, to_status, changed_by, reason)
       VALUES (?, 'ACCEPTED', 'READY', ?, 'Prepared')`,
      [orderId, users.admin.id]
    );

    const res = await getClassification('admin', orderId);
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data).toMatchObject({
      category: 'RIDER_ASSIGNMENT_DELAY',
      confidence: expect.stringMatching(/high|medium|unknown/),
      explanation: expect.any(String),
      evidence: {
        orderStatus: 'READY',
        riderId: null,
      },
    });
  });

  it('returns 404 for an unknown order', async () => {
    expect((await getClassification('admin', 999999)).status).toBe(404);
  });
});
