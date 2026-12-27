const request = require('supertest');
const env = require('../../src/config/env');
const createApp = require('../../src/config/express');
const database = require('../../src/database/pool');
const { createAccount } = require('../../src/modules/auth/auth.service');
const { signAccessToken } = require('../../src/utils/jwt');
const { resetTestDatabase } = require('../helpers/db');
const { insertRow, seedCatalog } = require('../fixtures/orders');

const app = createApp({ ...env, rateLimit: undefined });
let users;

beforeEach(async () => {
  await resetTestDatabase(env.mysql);
  users = {};
  users.customer = await createAccount({
    name: 'Support Customer',
    email: 'support-customer@example.test',
    phone: '+919800005010',
    password: 'a test password',
    role: 'CUSTOMER',
  });
  users.other = await createAccount({
    name: 'Other Customer',
    email: 'support-other@example.test',
    phone: '+919800005011',
    password: 'a test password',
    role: 'CUSTOMER',
  });
  users.rider = await createAccount({
    name: 'Support Rider',
    email: 'support-rider@example.test',
    phone: '+919800005012',
    password: 'a test password',
    role: 'RIDER',
  });
  const catalog = await seedCatalog(database.query);
  await database.query(
    'UPDATE restaurants SET owner_user_id = ? WHERE id = ?',
    [users.rider.id, catalog.restaurantId]
  );
  users.orderId = await insertRow(database.query, 'orders', {
    customer_id: users.customer.id,
    restaurant_id: catalog.restaurantId,
    rider_id: users.rider.id,
    status: 'PICKED_UP',
    payment_status: 'PAID',
    total_amount: '149.90',
  });
});

afterAll(async () => {
  await resetTestDatabase(env.mysql);
  await database.close();
});

const ask = (who, body) =>
  request(app)
    .post('/api/support/ask')
    .set('Authorization', `Bearer ${signAccessToken(users[who])}`)
    .send(body);

describe('POST /api/support/ask', () => {
  it('uses the customer actual latest order and grounded tools', async () => {
    const res = await ask('customer', { question: 'Where is my order?' });
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.orderId).toBe(String(users.orderId));
    expect(res.body.data.toolCalls).toEqual(
      expect.arrayContaining([
        'findCustomerOrder',
        'getOrderStatus',
        'getPaymentStatus',
        'getRiderAssignment',
        'getLatestRiderLocation',
      ])
    );
    expect(res.body.data.answer).toContain('PICKED_UP');
    expect(res.body.data.answer).toContain('PAID');
  });

  it('answers a lateness question without inventing unavailable facts', async () => {
    const res = await ask('customer', { question: 'Why is it late?', orderId: users.orderId });
    expect(res.status).toBe(200);
    expect(res.body.data.answer).toContain('PICKED_UP');
    expect(res.body.data.answer).toContain('unavailable');
  });

  it('requires customer authentication', async () => {
    const res = await request(app)
      .post('/api/support/ask')
      .send({ question: 'Where is my order?' });
    expect(res.status).toBe(401);
  });

  it('refuses another customer order', async () => {
    const res = await ask('other', {
      question: 'Where is my order?',
      orderId: users.orderId,
    });
    expect(res.status).toBe(403);
  });

  it('says no order is available when the customer has none', async () => {
    await database.query('DELETE FROM orders WHERE customer_id = ?', [users.customer.id]);
    const res = await ask('customer', { question: 'Where is my order?' });
    expect(res.status).toBe(200);
    expect(res.body.data.answer).toContain('could not find an order');
  });
});
