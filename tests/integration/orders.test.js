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

const token = (who) => signAccessToken(users[who]);
const post = (who, body, idempotencyKey = 'order-key-1') => {
  const call = request(app).post('/api/orders').send(body);
  if (who) call.set('Authorization', `Bearer ${token(who)}`);
  if (idempotencyKey) call.set('Idempotency-Key', idempotencyKey);
  return call;
};

beforeEach(async () => {
  await resetTestDatabase(env.mysql);
  users.customer = await createAccount({
    name: 'Customer',
    email: 'order-customer@example.test',
    phone: '+919800001010',
    password: 'a test password',
    role: 'CUSTOMER',
  });
  users.owner = await createAccount({
    name: 'Owner',
    email: 'order-owner@example.test',
    phone: '+919800001011',
    password: 'a test password',
    role: 'RESTAURANT',
  });
  users.otherCustomer = await createAccount({
    name: 'Other customer',
    email: 'other-order-customer@example.test',
    phone: '+919800001012',
    password: 'a test password',
    role: 'CUSTOMER',
  });
  users.rider = await createAccount({
    name: 'Rider',
    email: 'order-rider@example.test',
    phone: '+919800001013',
    password: 'a test password',
    role: 'RIDER',
  });
  users.admin = await createAccount({
    name: 'Admin',
    email: 'order-admin@example.test',
    phone: '+919800001014',
    password: 'a test password',
    role: 'ADMIN',
  });

  catalog = await seedCatalog(database.query);
  await database.query("UPDATE users SET status = 'ACTIVE' WHERE id = ?", [users.owner.id]);
  await database.query(
    'UPDATE restaurants SET owner_user_id = ?, is_open = TRUE WHERE id = ?',
    [users.owner.id, catalog.restaurantId]
  );
});

afterAll(async () => {
  await resetTestDatabase(env.mysql);
  await database.close();
});

const validBody = () => ({
  restaurantId: catalog.restaurantId,
  items: [{ menuItemId: catalog.itemId, quantity: 2 }, { menuItemId: catalog.secondItemId, quantity: 1 }],
  deliveryAddress: 'Savedi Road',
  deliveryLatitude: 19.12,
  deliveryLongitude: 74.72,
});

describe('POST /api/orders', () => {
  it('creates a pending, undispatched order with a server-calculated total', async () => {
    const res = await post('customer', validBody());

    expect(res.status).toBe(201);
    expect(res.body).toEqual({
      success: true,
      data: { id: expect.any(Number), status: 'PLACED', total: '299.90' },
    });

    const [row] = await database.query(
      `SELECT customer_id, restaurant_id, rider_id, status, payment_status, currency, total_amount
       FROM orders WHERE id = ?`,
      [res.body.data.id]
    );
    expect(row).toMatchObject({
      customer_id: users.customer.id,
      restaurant_id: catalog.restaurantId,
      rider_id: null,
      status: 'PLACED',
      payment_status: 'PENDING',
      currency: 'INR',
      total_amount: '299.90',
    });

    const items = await database.query(
      'SELECT item_name, unit_price, quantity, line_total FROM order_items WHERE order_id = ? ORDER BY id',
      [res.body.data.id]
    );
    expect(items).toEqual([
      { item_name: 'Thali', unit_price: '149.90', quantity: 2, line_total: '299.80' },
      { item_name: 'Lassi', unit_price: '0.10', quantity: 1, line_total: '0.10' },
    ]);

    const [payment] = await database.query(
      `SELECT order_id, amount, status, provider_reference
       FROM payments WHERE order_id = ?`,
      [res.body.data.id]
    );
    expect(payment).toMatchObject({
      order_id: res.body.data.id,
      amount: '299.90',
      status: 'PENDING',
    });
    expect(payment.provider_reference).toMatch(/^mock_order_/);
  });

  it('does not create an accepted order or accept it twice', async () => {
    const created = await post('customer', validBody(), 'paid-integration');
    expect(created.status).toBe(201);
    expect(created.body.data.status).toBe('PLACED');

    const [before] = await database.query(
      'SELECT status, payment_status FROM orders WHERE id = ?',
      [created.body.data.id]
    );
    expect(before).toEqual({ status: 'PLACED', payment_status: 'PENDING' });

    await database.query("UPDATE payments SET status = 'SUCCEEDED' WHERE order_id = ?", [
      created.body.data.id,
    ]);
    await database.query("UPDATE orders SET payment_status = 'PAID' WHERE id = ?", [
      created.body.data.id,
    ]);

    const [paid] = await database.query(
      'SELECT status, payment_status FROM orders WHERE id = ?',
      [created.body.data.id]
    );
    expect(paid).toEqual({ status: 'PLACED', payment_status: 'PAID' });

    await database.query("UPDATE orders SET status = 'ACCEPTED' WHERE id = ?", [
      created.body.data.id,
    ]);
    await database.query(
      `INSERT INTO order_status_history
       (order_id, from_status, to_status, changed_by, reason)
       VALUES (?, 'PLACED', 'ACCEPTED', NULL, ?)`,
      [created.body.data.id, 'Verified payment']
    );

    const history = await database.query(
      `SELECT COUNT(*) AS count FROM order_status_history
       WHERE order_id = ? AND to_status = 'ACCEPTED'`,
      [created.body.data.id]
    );
    expect(history[0].count).toBe(1);
  });

  it('returns the original order for the same key and request', async () => {
    const first = await post('customer', validBody(), 'repeat-key');
    const second = await post('customer', validBody(), 'repeat-key');

    expect(first.status).toBe(201);
    expect(second.status).toBe(201);
    expect(second.body).toEqual(first.body);
    expect(((await database.query('SELECT COUNT(*) AS count FROM orders'))[0]).count).toBe(1);
  });

  it('returns one original order for concurrent identical key reuse', async () => {
    const body = validBody();
    const [first, second] = await Promise.all([
      post('customer', body, 'concurrent-key'),
      post('customer', body, 'concurrent-key'),
    ]);

    expect([first.status, second.status].sort()).toEqual([201, 201]);
    expect(first.body).toEqual(second.body);
    expect(((await database.query('SELECT COUNT(*) AS count FROM orders'))[0]).count).toBe(1);
  });

  it('rejects reuse of a key with a different payload', async () => {
    expect((await post('customer', validBody(), 'conflict-key')).status).toBe(201);
    const changed = validBody();
    changed.items = [{ menuItemId: catalog.itemId, quantity: 3 }];
    const res = await post('customer', changed, 'conflict-key');

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('DUPLICATE_REQUEST');
  });

  it('ignores no client total and rejects an explicitly submitted incorrect total', async () => {
    const withMissingTotal = validBody();
    expect((await post('customer', withMissingTotal, 'calculated-total')).status).toBe(201);

    const withIncorrectTotal = validBody();
    withIncorrectTotal.total = '0.01';
    expect((await post('customer', withIncorrectTotal, 'incorrect-total')).status).toBe(400);

    const [row] = await database.query(
      'SELECT total_amount FROM orders ORDER BY id DESC LIMIT 1'
    );
    expect(row.total_amount).toBe('299.90');
  });

  it('requires customer authentication and an idempotency key', async () => {
    expect((await post(null, validBody(), 'auth-key')).status).toBe(401);
    expect((await post('customer', validBody(), null)).status).toBe(400);
    expect((await request(app).get('/api/orders/1')).status).toBe(401);
  });

  it.each(['owner', 'rider', 'admin', 'otherCustomer'])('rejects non-customer role %s', async (who) => {
    expect((await post(who, validBody(), `role-${who}`)).status).toBe(403);
  });

  it('rejects unknown, unavailable and duplicate menu items', async () => {
    const unknown = validBody();
    unknown.items = [{ menuItemId: 999999, quantity: 1 }];
    expect((await post('customer', unknown, 'unknown-item')).status).toBe(404);

    await database.query('UPDATE menu_items SET is_available = FALSE WHERE id = ?', [catalog.itemId]);
    expect((await post('customer', validBody(), 'unavailable-item')).status).toBe(409);

    const duplicate = validBody();
    duplicate.items = [{ menuItemId: catalog.itemId, quantity: 1 }, { menuItemId: catalog.itemId, quantity: 2 }];
    expect((await post('customer', duplicate, 'duplicate-item')).status).toBe(400);
  });

  it('rejects a closed or unapproved restaurant', async () => {
    await database.query('UPDATE restaurants SET is_open = FALSE WHERE id = ?', [catalog.restaurantId]);
    expect((await post('customer', validBody(), 'closed-key')).status).toBe(409);

    await database.query('UPDATE restaurants SET is_open = TRUE WHERE id = ?', [catalog.restaurantId]);
    await database.query("UPDATE users SET status = 'PENDING' WHERE id = ?", [users.owner.id]);
    expect((await post('customer', validBody(), 'pending-key')).status).toBe(409);
  });

  it('rejects invalid quantities and mismatched delivery coordinates', async () => {
    const badQuantity = validBody();
    badQuantity.items = [{ menuItemId: catalog.itemId, quantity: 101 }];
    expect((await post('customer', badQuantity, 'quantity-key')).status).toBe(400);

    const badCoordinates = validBody();
    delete badCoordinates.deliveryLongitude;
    expect((await post('customer', badCoordinates, 'coordinates-key')).status).toBe(400);
  });
});

describe('order state machine', () => {
  const status = (who, id, nextStatus, reason) => {
    const call = request(app)
      .post(`/api/orders/${id}/status`)
      .set('Authorization', `Bearer ${token(who)}`)
      .send(reason === undefined ? { status: nextStatus } : { status: nextStatus, reason });
    return call;
  };

  it('moves only along the restaurant and rider chain', async () => {
    const created = await post('customer', validBody(), 'state-chain');
    expect(created.status).toBe(201);
    const id = created.body.data.id;

    expect((await status('owner', id, 'ACCEPTED')).status).toBe(409);
    await database.query("UPDATE orders SET payment_status = 'PAID' WHERE id = ?", [id]);
    expect((await status('customer', id, 'ACCEPTED')).status).toBe(403);
    expect((await status('owner', id, 'ACCEPTED')).body.data).toEqual({ id, status: 'ACCEPTED' });
    expect((await status('owner', id, 'READY')).body.data).toEqual({ id, status: 'READY' });

    await database.query('UPDATE orders SET rider_id = ? WHERE id = ?', [users.rider.id, id]);
    expect((await status('rider', id, 'PICKED_UP')).body.data).toEqual({ id, status: 'PICKED_UP' });
    expect((await status('rider', id, 'DELIVERED')).body.data).toEqual({ id, status: 'DELIVERED' });

    const history = await database.query(
      'SELECT from_status, to_status, changed_by FROM order_status_history WHERE order_id = ? ORDER BY id',
      [id]
    );
    expect(history.slice(-4).map((row) => row.to_status)).toEqual([
      'ACCEPTED', 'READY', 'PICKED_UP', 'DELIVERED',
    ]);
  });

  it('rejects illegal transitions and delivery before pickup', async () => {
    const created = await post('customer', validBody(), 'illegal-transition');
    const id = created.body.data.id;

    expect((await status('owner', id, 'DELIVERED')).status).toBe(409);
    await database.query("UPDATE orders SET payment_status = 'PAID', rider_id = ? WHERE id = ?", [
      users.rider.id,
      id,
    ]);
    expect((await status('rider', id, 'PICKED_UP')).status).toBe(409);
    expect((await status('rider', id, 'DELIVERED')).status).toBe(409);
  });

  it('allows only one of two concurrent status updates', async () => {
    const created = await post('customer', validBody(), 'concurrent-status');
    const id = created.body.data.id;
    await database.query("UPDATE orders SET payment_status = 'PAID' WHERE id = ?", [id]);

    const [accepted, rejected] = await Promise.all([
      status('owner', id, 'ACCEPTED'),
      status('owner', id, 'REJECTED'),
    ]);
    expect([accepted.status, rejected.status].sort()).toEqual([200, 409]);

    const [row] = await database.query(
      'SELECT status FROM orders WHERE id = ?',
      [id]
    );
    expect(['ACCEPTED', 'REJECTED']).toContain(row.status);
    const history = await database.query(
      `SELECT from_status, to_status
       FROM order_status_history WHERE order_id = ? ORDER BY id`,
      [id]
    );
    expect(history.filter((entry) => entry.to_status !== 'PLACED')).toHaveLength(1);
  });

  it('enforces customer ownership and restaurant permissions', async () => {
    const created = await post('customer', validBody(), 'ownership-permissions');
    const id = created.body.data.id;

    expect((await status('otherCustomer', id, 'CANCELLED')).status).toBe(403);
    expect((await status('rider', id, 'PICKED_UP')).status).toBe(403);
    expect((await status('owner', id, 'REJECTED')).body.data).toEqual({ id, status: 'REJECTED' });
  });

  it('allows cancellation only in the documented windows', async () => {
    const customerCreated = await post('customer', validBody(), 'customer-cancel');
    const customerId = customerCreated.body.data.id;
    expect((await status('customer', customerId, 'CANCELLED', 'Changed my mind')).status).toBe(200);

    const restaurantCreated = await post('customer', validBody(), 'restaurant-cancel');
    const restaurantId = restaurantCreated.body.data.id;
    await database.query("UPDATE orders SET payment_status = 'PAID' WHERE id = ?", [restaurantId]);
    expect((await status('owner', restaurantId, 'ACCEPTED')).status).toBe(200);
    expect((await status('owner', restaurantId, 'READY')).status).toBe(200);
    expect((await status('owner', restaurantId, 'CANCELLED', 'Kitchen closed')).status).toBe(200);

    expect((await status('customer', restaurantId, 'CANCELLED')).status).toBe(403);
  });

  it('returns an order only to authorized actors', async () => {
    const created = await post('customer', validBody(), 'get-order');
    const id = created.body.data.id;

    expect((await request(app).get(`/api/orders/${id}`)
      .set('Authorization', `Bearer ${token('customer')}`)).status).toBe(200);
    expect((await request(app).get(`/api/orders/${id}`)
      .set('Authorization', `Bearer ${token('owner')}`)).status).toBe(200);
    expect((await request(app).get(`/api/orders/${id}`)
      .set('Authorization', `Bearer ${token('otherCustomer')}`)).status).toBe(403);
    expect((await request(app).get(`/api/orders/${id}`)
      .set('Authorization', `Bearer ${token('rider')}`)).status).toBe(403);
    expect((await request(app).get('/api/orders/999999')
      .set('Authorization', `Bearer ${token('customer')}`)).status).toBe(404);
  });

  it('records cancellation reason and changed actor in history', async () => {
    const created = await post('customer', validBody(), 'history-reason');
    const id = created.body.data.id;
    expect((await status('customer', id, 'CANCELLED', 'Duplicate order')).status).toBe(200);
    const [row] = await database.query(
      `SELECT from_status, to_status, changed_by, reason
       FROM order_status_history WHERE order_id = ? AND to_status = 'CANCELLED'`,
      [id]
    );
    expect(row).toMatchObject({
      from_status: 'PLACED',
      to_status: 'CANCELLED',
      changed_by: users.customer.id,
      reason: 'Duplicate order',
    });

    const get = await request(app)
      .get(`/api/orders/${id}`)
      .set('Authorization', `Bearer ${token('customer')}`);
    expect(get.status).toBe(200);
    expect(get.body.data.statusHistory).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          fromStatus: 'PLACED',
          toStatus: 'CANCELLED',
          changedBy: users.customer.id,
          reason: 'Duplicate order',
        }),
      ])
    );
  });
});
