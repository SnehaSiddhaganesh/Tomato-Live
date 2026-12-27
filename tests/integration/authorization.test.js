// Real users, tokens and MySQL rows. The order and offer tables here exist only for this test:
// the application has no such tables yet.
const request = require('supertest');
const env = require('../../src/config/env');
const database = require('../../src/database/pool');
const authenticate = require('../../src/middleware/authenticate');
const { requireRole, requireOwnership } = require('../../src/middleware/authorize');
const { ORDER_POLICY, OFFER_POLICY } = require('../../src/utils/policies');
const { createAccount } = require('../../src/modules/auth/auth.service');
const { signAccessToken } = require('../../src/utils/jwt');
const { resetTestDatabase } = require('../helpers/db');
const { buildTestApp } = require('../helpers/app');

const loader = (table, columns) => async (req) => {
  const rows = await database.query(`SELECT ${columns} FROM ${table} WHERE id = ?`, [req.params.id]);
  return rows[0] || null;
};
const loadOrder = loader(
  'probe_orders',
  'id, customer_id AS customerUserId, restaurant_id AS restaurantUserId, rider_id AS riderUserId'
);
const loadOffer = loader('probe_offers', 'id, rider_id AS riderUserId');
const ok = (req, res) => res.json({ id: req.resource?.id });

const app = buildTestApp({
  configure: (routes) => {
    routes.get('/orders/:id', authenticate, requireOwnership({ load: loadOrder, policy: ORDER_POLICY }), ok);
    routes.get('/offers/:id', authenticate, requireOwnership({ load: loadOffer, policy: OFFER_POLICY }), ok);
    routes.get('/admin', authenticate, requireRole('ADMIN'), ok);
  },
});

const PEOPLE = {
  customerA: 'CUSTOMER', customerB: 'CUSTOMER',
  restaurantA: 'RESTAURANT', restaurantB: 'RESTAURANT',
  riderA: 'RIDER', riderB: 'RIDER',
  admin: 'ADMIN',
};
const users = {};
const get = (who, path) =>
  request(app).get(`/api${path}`).set('Authorization', `Bearer ${signAccessToken(users[who])}`);

beforeAll(async () => {
  await resetTestDatabase(env.mysql);
  let n = 0;
  for (const [key, role] of Object.entries(PEOPLE)) {
    n += 1;
    users[key] = await createAccount({
      name: key, email: `${key}@example.test`, phone: `+9198000000${n + 10}`,
      password: 'a test password', role,
    });
  }
  await database.query(
    'CREATE TABLE probe_orders (id INT PRIMARY KEY, customer_id BIGINT, restaurant_id BIGINT, rider_id BIGINT)'
  );
  await database.query('CREATE TABLE probe_offers (id INT PRIMARY KEY, rider_id BIGINT)');
  const id = (key) => users[key].id;
  const order = (...values) => database.query('INSERT INTO probe_orders VALUES (?, ?, ?, ?)', values);
  await order(1, id('customerA'), id('restaurantA'), id('riderA'));
  await order(2, id('customerB'), id('restaurantB'), id('riderB'));
  await order(3, id('customerA'), id('restaurantB'), null); // no rider yet
  await database.query('INSERT INTO probe_offers VALUES (?, ?), (?, ?)', [1, id('riderA'), 2, id('riderB')]);
});

afterAll(async () => {
  await database.query('DROP TABLE IF EXISTS probe_orders');
  await database.query('DROP TABLE IF EXISTS probe_offers');
  await resetTestDatabase(env.mysql);
  await database.close();
});

// Orders (or offers) each person may read. Everything else must be forbidden.
const ORDER_ACCESS = {
  customerA: [1, 3], customerB: [2],
  restaurantA: [1], restaurantB: [2, 3],
  riderA: [1], riderB: [2],
  admin: [1, 2, 3],
};
const OFFER_ACCESS = {
  customerA: [], customerB: [], restaurantA: [], restaurantB: [],
  riderA: [1], riderB: [2], admin: [1, 2],
};
const matrix = (access, ids) =>
  Object.entries(access).flatMap(([who, allowed]) =>
    ids.map((id) => [who, id, allowed.includes(id) ? 200 : 403])
  );

describe('order ownership', () => {
  it.each(matrix(ORDER_ACCESS, [1, 2, 3]))('%s reading order %i gets %i', async (who, id, status) => {
    expect((await get(who, `/orders/${id}`)).status).toBe(status);
  });

  it('answers 404 for an order that does not exist', async () => {
    expect((await get('customerA', '/orders/999')).status).toBe(404);
  });

  it('follows reassignment immediately', async () => {
    await database.query('UPDATE probe_orders SET rider_id = ? WHERE id = 3', [users.riderB.id]);
    expect((await get('riderB', '/orders/3')).status).toBe(200);
    expect((await get('riderA', '/orders/3')).status).toBe(403);
    await database.query('UPDATE probe_orders SET rider_id = NULL WHERE id = 3');
    expect((await get('riderB', '/orders/3')).status).toBe(403);
  });
});

describe('offer ownership', () => {
  it.each(matrix(OFFER_ACCESS, [1, 2]))('%s reading offer %i gets %i', async (who, id, status) => {
    expect((await get(who, `/offers/${id}`)).status).toBe(status);
  });
});

describe('admin routes', () => {
  it.each(Object.keys(PEOPLE))('as %s', async (who) => {
    expect((await get(who, '/admin')).status).toBe(who === 'admin' ? 200 : 403);
  });

  it('refuses a request without a token', async () => {
    expect((await request(app).get('/api/admin')).status).toBe(401);
  });
});
