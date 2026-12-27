const crypto = require('crypto');
const request = require('supertest');
const env = require('../../src/config/env');
const createApp = require('../../src/config/express');
const database = require('../../src/database/pool');
const { createAccount } = require('../../src/modules/auth/auth.service');
const { resetTestDatabase } = require('../helpers/db');
const { insertRow, seedCatalog } = require('../fixtures/orders');
const { signAccessToken } = require('../../src/utils/jwt');

const app = createApp({ ...env, rateLimit: undefined });

let ids;
let orderId;
let paymentId;

const signBody = (body, timestamp) => {
  const raw = Buffer.isBuffer(body) ? body : Buffer.from(body);
  const signed = Buffer.concat([Buffer.from(`${timestamp}.`, 'utf8'), raw]);
  return crypto.createHmac('sha256', env.webhookSecret).update(signed).digest('hex');
};

beforeEach(async () => {
  await resetTestDatabase(env.mysql);
  ids = await seedCatalog(database.query);
  orderId = await insertRow(database.query, 'orders', {
    customer_id: ids.customerId,
    restaurant_id: ids.restaurantId,
    status: 'PLACED',
    payment_status: 'PENDING',
    total_amount: '149.90',
  });
  paymentId = await insertRow(database.query, 'payments', {
    order_id: orderId,
    amount: '149.90',
    currency: 'INR',
    status: 'PENDING',
    provider_reference: 'mock-provider-ref-1',
  });
});

afterAll(async () => {
  await resetTestDatabase(env.mysql);
  await database.close();
});

const webhook = (eventId, amount = 149.9, type = 'payment.succeeded', timestamp = Math.floor(Date.now() / 1000)) => {
  const body = JSON.stringify({
    id: eventId,
    type,
    data: { order_id: String(orderId), amount },
  });
  const signature = signBody(body, timestamp);
  return request(app)
    .post('/api/payments/webhook')
    .set('Content-Type', 'application/json')
    .set('X-Signature', `t=${timestamp},v1=${signature}`)
    .send(body);
};

const sendRawWebhook = ({ eventId, orderId: targetOrderId = orderId, amount = 149.9, type = 'payment.succeeded', timestamp = Math.floor(Date.now() / 1000), signature }) => {
  const body = JSON.stringify({
    id: eventId,
    type,
    data: { order_id: String(targetOrderId), amount },
  });
  const call = request(app)
    .post('/api/payments/webhook')
    .set('Content-Type', 'application/json');
  if (signature !== undefined) {
    if (signature !== null) call.set('X-Signature', `t=${timestamp},v1=${signature}`);
  } else {
    const validSignature = signBody(body, timestamp);
    call.set('X-Signature', `t=${timestamp},v1=${validSignature}`);
  }
  return call.send(body);
};

describe('secure persisted webhook events', () => {
  it('rejects a missing signature', async () => {
    const timestamp = Math.floor(Date.now() / 1000);
    const body = JSON.stringify({
      id: 'evt-missing-signature',
      type: 'payment.succeeded',
      data: { order_id: String(orderId), amount: 149.9 },
    });
    const res = await request(app)
      .post('/api/payments/webhook')
      .set('Content-Type', 'application/json')
      .send(body);
    expect(res.status).toBe(401);
  });

  it('rejects an invalid HMAC signature', async () => {
    const timestamp = Math.floor(Date.now() / 1000);
    const body = JSON.stringify({
      id: 'evt-invalid-signature',
      type: 'payment.succeeded',
      data: { order_id: String(orderId), amount: 149.9 },
    });
    const res = await request(app)
      .post('/api/payments/webhook')
      .set('Content-Type', 'application/json')
      .set('X-Signature', `t=${timestamp},v1=${'0'.repeat(64)}`)
      .send(body);
    expect(res.status).toBe(401);
  });

  it('rejects a malformed signature header', async () => {
    const res = await sendRawWebhook({
      eventId: 'evt-malformed-signature',
      signature: null,
    });
    expect(res.status).toBe(401);
  });
  it('processes a successful payment once and accepts a PLACED order', async () => {
    const eventId = 'evt-success-1';
    const first = await webhook(eventId);

    expect(first.status).toBe(200);
    expect(first.body).toEqual({
      success: true,
      data: { id: eventId, status: 'SUCCEEDED' },
    });

    const [order] = await database.query(
      'SELECT status, payment_status FROM orders WHERE id = ?',
      [orderId]
    );
    expect(order).toEqual({ status: 'ACCEPTED', payment_status: 'PAID' });

    const [payment] = await database.query(
      'SELECT status FROM payments WHERE id = ?',
      [paymentId]
    );
    expect(payment.status).toBe('SUCCEEDED');

    expect((await webhook(eventId)).status).toBe(409);
    expect((await database.query(
      'SELECT COUNT(*) AS count FROM webhook_events WHERE provider_event_id = ?',
      [eventId]
    ))[0].count).toBe(1);

    const [acceptance] = await database.query(
      `SELECT COUNT(*) AS count FROM order_status_history
       WHERE order_id = ? AND from_status = 'PLACED' AND to_status = 'ACCEPTED'`,
      [orderId]
    );
    expect(acceptance.count).toBe(1);
  });

  it('allows only one concurrent duplicate event to commit', async () => {
    const eventId = 'evt-concurrent-1';
    const results = await Promise.all([
      webhook(eventId),
      webhook(eventId),
    ]);

    expect(results.map((result) => result.status).sort()).toEqual([200, 409]);
    expect((await database.query(
      'SELECT COUNT(*) AS count FROM webhook_events WHERE provider_event_id = ?',
      [eventId]
    ))[0].count).toBe(1);
  });

  it('rejects an expired event timestamp', async () =>
    expect((await webhook('evt-expired', 149.9, 'payment.succeeded', Math.floor(Date.now() / 1000) - 301)).status)
      .toBe(401));

  it('rejects an unknown order', async () =>
    expect((await sendRawWebhook({
      eventId: 'evt-unknown-order',
      orderId: 999999,
    })).status).toBe(404));

  it('rejects an amount that differs from the order and payment total', async () =>
    expect((await webhook('evt-wrong-total', 149.91)).status).toBe(409));

  it('rejects reuse of an event ID with conflicting data', async () => {
    expect((await webhook('evt-conflicting', 149.9)).status).toBe(200);
    expect((await webhook('evt-conflicting', 149.91)).status).toBe(409);
    expect((await database.query(
      'SELECT COUNT(*) AS count FROM webhook_events WHERE provider_event_id = ?',
      ['evt-conflicting']
    ))[0].count).toBe(1);
  });

  it('rejects invalid payment states', async () => {
    const timestamp = Math.floor(Date.now() / 1000);
    const body = JSON.stringify({
      id: 'evt-invalid-state',
      type: 'payment.unknown',
      data: { order_id: String(orderId), amount: 149.9 },
    });
    const signature = signBody(body, timestamp);
    const res = await request(app)
      .post('/api/payments/webhook')
      .set('Content-Type', 'application/json')
      .set('X-Signature', `t=${timestamp},v1=${signature}`)
      .send(body);
    expect(res.status).toBe(400);
  });

  it('records failed payment without accepting or changing order lifecycle status', async () => {
    expect((await webhook('evt-failed', 149.9, 'payment.failed')).status).toBe(200);
    const [order] = await database.query(
      'SELECT status, payment_status FROM orders WHERE id = ?',
      [orderId]
    );
    expect(order).toEqual({ status: 'PLACED', payment_status: 'FAILED' });

    const history = await database.query(
      'SELECT COUNT(*) AS count FROM order_status_history WHERE order_id = ?',
      [orderId]
    );
    expect(history[0].count).toBe(0);
  });

  it('rejects contradictory payment states after success or failure', async () => {
    expect((await webhook('evt-paid-state', 149.9, 'payment.succeeded')).status).toBe(200);
    expect((await webhook('evt-after-paid', 149.9, 'payment.failed')).status).toBe(409);

    const [afterSuccess] = await database.query(
      'SELECT status, payment_status FROM orders WHERE id = ?',
      [orderId]
    );
    expect(afterSuccess).toEqual({ status: 'ACCEPTED', payment_status: 'PAID' });

    await resetTestDatabase(env.mysql);
    ids = await seedCatalog(database.query);
    orderId = await insertRow(database.query, 'orders', {
      customer_id: ids.customerId,
      restaurant_id: ids.restaurantId,
      status: 'PLACED',
      payment_status: 'PENDING',
      total_amount: '149.90',
    });
    paymentId = await insertRow(database.query, 'payments', {
      order_id: orderId,
      amount: '149.90',
      currency: 'INR',
      status: 'PENDING',
      provider_reference: 'mock-provider-ref-2',
    });

    expect((await webhook('evt-failed-state', 149.9, 'payment.failed')).status).toBe(200);
    expect((await webhook('evt-after-failed', 149.9, 'payment.succeeded')).status).toBe(409);
  });

  it('does not accept an order for an unverified or forged webhook', async () => {
    const timestamp = Math.floor(Date.now() / 1000);
    const body = JSON.stringify({
      id: 'evt-forged',
      type: 'payment.succeeded',
      data: { order_id: String(orderId), amount: 149.9 },
    });
    const res = await request(app)
      .post('/api/payments/webhook')
      .set('Content-Type', 'application/json')
      .set('X-Signature', `t=${timestamp},v1=${'0'.repeat(64)}`)
      .send(body);
    expect(res.status).toBe(401);
    const [order] = await database.query(
      'SELECT status, payment_status FROM orders WHERE id = ?',
      [orderId]
    );
    expect(order).toEqual({ status: 'PLACED', payment_status: 'PENDING' });
  });

  it('retrieves payment status for authorized customer and owner', async () => {
    const [owner] = await database.query(
      'SELECT owner_user_id FROM restaurants WHERE id = ?',
      [ids.restaurantId]
    );
    for (const user of [
      { id: ids.customerId, role: 'CUSTOMER' },
      { id: owner.owner_user_id, role: 'RESTAURANT' },
    ]) {
      const res = await request(app)
        .get(`/api/payments/order/${orderId}`)
        .set('Authorization', `Bearer ${signAccessToken(user)}`);
      expect(res.status).toBe(200);
      expect(res.body.data).toMatchObject({
        orderId,
        amount: '149.90',
        status: 'PENDING',
        orderStatus: 'PLACED',
        orderPaymentStatus: 'PENDING',
      });
    }

    const unauthorized = await request(app)
      .get(`/api/payments/order/${orderId}`)
      .set('Authorization', `Bearer ${signAccessToken({
        id: ids.customerId + 1000,
        role: 'CUSTOMER',
      })}`);
    expect(unauthorized.status).toBe(403);
  });
});
