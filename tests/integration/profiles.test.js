// Restaurant, menu and customer profile APIs through the real application.
const { spawnSync } = require('child_process');
const path = require('path');
const request = require('supertest');
const env = require('../../src/config/env');
const createApp = require('../../src/config/express');
const database = require('../../src/database/pool');
const { createAccount } = require('../../src/modules/auth/auth.service');
const setStatus = require('../../src/modules/users/setStatus');
const { signAccessToken } = require('../../src/utils/jwt');
const { resetTestDatabase } = require('../helpers/db');
const { insertRow } = require('../fixtures/orders');

const app = createApp({ ...env, rateLimit: undefined });
const PEOPLE = {
  customer: 'CUSTOMER', otherCustomer: 'CUSTOMER',
  owner: 'RESTAURANT', otherOwner: 'RESTAURANT',
  rider: 'RIDER', admin: 'ADMIN',
};
const users = {};
const call = (method, url, who, body) => {
  const req = request(app)[method](`/api${url}`);
  if (who) req.set('Authorization', `Bearer ${signAccessToken(users[who])}`);
  return body === undefined ? req : req.send(body);
};
const restaurant = { name: 'Spice Hub', address: 'MG Road', latitude: 19.0948, longitude: 74.7496 };
const item = { name: 'Thali', price: '149.90' };

const newRestaurant = async (who = 'owner') =>
  (await call('post', '/restaurants', who, restaurant)).body.data;
const newItem = async (restaurantId, who = 'owner', body = item) =>
  (await call('post', `/restaurants/${restaurantId}/menu-items`, who, body)).body.data;

beforeEach(async () => {
  await resetTestDatabase(env.mysql);
  let n = 0;
  for (const [key, role] of Object.entries(PEOPLE)) {
    n += 1;
    users[key] = await createAccount({
      name: key, email: `${key}@example.test`, phone: `+9198000000${30 + n}`,
      password: 'a test password', role,
    });
  }
});
afterAll(async () => {
  await resetTestDatabase(env.mysql);
  await database.close();
});

describe('restaurant profiles', () => {
  it('lets a pending owner create one that stays hidden until approval', async () => {
    const res = await call('post', '/restaurants', 'owner', restaurant);

    expect(res.status).toBe(201);
    expect(res.body.data).toEqual({
      id: expect.any(Number), ...restaurant, phone: null, isOpen: false, ownerUserId: users.owner.id,
    });
    expect((await call('get', '/restaurants')).body.data).toEqual([]);
    expect((await call('get', `/restaurants/${res.body.data.id}`)).status).toBe(404);
    expect((await call('get', '/restaurants/mine', 'owner')).body.data).toHaveLength(1);
    expect((await call('patch', `/restaurants/${res.body.data.id}`, 'owner', { isOpen: true })).status).toBe(403);

    await setStatus(users.owner.id, 'ACTIVE');
    expect((await call('patch', `/restaurants/${res.body.data.id}`, 'owner', { isOpen: true })).status).toBe(200);
    const shown = await call('get', `/restaurants/${res.body.data.id}`);
    expect(shown.body.data).toMatchObject({ name: 'Spice Hub', isOpen: true });
    expect(shown.body.data.ownerUserId).toBeUndefined();
  });

  it.each(['customer', 'rider', 'admin'])('does not let a %s create one', async (who) => {
    expect((await call('post', '/restaurants', who, restaurant)).status).toBe(403);
  });

  it('requires a token to create', async () => {
    expect((await call('post', '/restaurants', null, restaurant)).status).toBe(401);
  });

  it.each([
    ['ownerUserId', { ownerUserId: 1 }],
    ['id', { id: 99 }],
    ['latitude', { latitude: 100 }],
    ['name', { name: '  ' }],
    ['phone', { phone: '123' }],
  ])('rejects a bad %s', async (field, overrides) => {
    const res = await call('post', '/restaurants', 'owner', { ...restaurant, ...overrides });
    expect(res.status).toBe(400);
    expect(res.body.error.details.map((d) => d.field)).toContain(field);
  });

  it('allows changes by the owner and an admin only', async () => {
    const { id } = await newRestaurant();
    const patch = (who, name) => call('patch', `/restaurants/${id}`, who, { name });

    expect((await patch('owner', 'Renamed')).body.data.name).toBe('Renamed');
    expect((await patch('admin', 'By admin')).status).toBe(200);
    for (const who of ['otherOwner', 'customer', 'rider']) {
      expect((await patch(who, 'Hijack')).status).toBe(403);
    }
    expect((await patch(null, 'Hijack')).status).toBe(401);
    expect((await call('patch', `/restaurants/${id}`, 'owner', {})).status).toBe(400);
    expect((await call('patch', '/restaurants/999999', 'owner', { name: 'x' })).status).toBe(404);
  });

  it('stops a suspended owner at once and hides the restaurant', async () => {
    const { id } = await newRestaurant();
    await setStatus(users.owner.id, 'SUSPENDED');

    expect((await call('patch', `/restaurants/${id}`, 'owner', { name: 'x' })).status).toBe(403);
    expect((await call('get', `/restaurants/${id}`)).status).toBe(404);
  });

  it('paginates the public list', async () => {
    await setStatus(users.owner.id, 'ACTIVE');
    for (let i = 0; i < 3; i += 1) await newRestaurant();
    const res = await call('get', '/restaurants?page=2&limit=2');

    expect(res.body.data).toHaveLength(1);
    expect(res.body.meta).toEqual({ page: 2, limit: 2 });
  });
});

describe('menu management', () => {
  let id;
  beforeEach(async () => {
    ({ id } = await newRestaurant());
    await setStatus(users.owner.id, 'ACTIVE');
  });
  const items = () => `/restaurants/${id}/menu-items`;

  it('creates, lists, updates and deletes items', async () => {
    const created = await call('post', items(), 'owner', { ...item, price: 149.9 });
    expect(created.status).toBe(201);
    expect(created.body.data).toMatchObject({ price: '149.90', isAvailable: true, description: null });
    const url = `${items()}/${created.body.data.id}`;

    const updated = await call('patch', url, 'owner', { price: '99', isAvailable: false });
    expect(updated.body.data).toMatchObject({ name: 'Thali', price: '99.00', isAvailable: false });
    expect((await call('get', `/restaurants/${id}/menu`)).body.data).toEqual([]);
    expect((await call('get', items(), 'owner')).body.data).toHaveLength(1);

    expect((await call('delete', url, 'owner')).status).toBe(204);
    expect((await call('delete', url, 'owner')).status).toBe(404);
  });

  it.each([-1, '1.234', 'free', '100000000', 0.1 + 0.2, null])('rejects price %p', async (price) => {
    expect((await call('post', items(), 'owner', { ...item, price })).status).toBe(400);
  });

  it('refuses a duplicate name', async () => {
    await newItem(id);
    const res = await call('post', items(), 'owner', { name: 'THALI', price: 1 });
    expect(res.status).toBe(409);
    expect(res.body.error.message).toBe('A menu item with this name already exists');
  });

  it('keeps other owners and roles out', async () => {
    const { id: itemId } = await newItem(id);
    for (const who of ['otherOwner', 'customer', 'rider']) {
      expect((await call('post', items(), who, { name: 'x', price: 1 })).status).toBe(403);
      expect((await call('patch', `${items()}/${itemId}`, who, { price: 1 })).status).toBe(403);
      expect((await call('delete', `${items()}/${itemId}`, who)).status).toBe(403);
    }
    expect((await call('patch', `${items()}/${itemId}`, 'admin', { price: 2 })).status).toBe(200);
  });

  it('cannot reach another restaurant item through an owned restaurant', async () => {
    const theirs = await newRestaurant('otherOwner');
    const victim = await newItem(theirs.id, 'otherOwner');

    expect((await call('patch', `${items()}/${victim.id}`, 'owner', { price: 1 })).status).toBe(404);
    expect((await call('delete', `${items()}/${victim.id}`, 'owner')).status).toBe(404);
    const [row] = await database.query('SELECT price FROM menu_items WHERE id = ?', [victim.id]);
    expect(row.price).toBe('149.90');
  });

  it('keeps an item that is on an order', async () => {
    const { id: itemId } = await newItem(id);
    const run = (sql, params) => database.query(sql, params);
    const orderId = await insertRow(run, 'orders', {
      customer_id: users.customer.id, restaurant_id: id, total_amount: '149.90',
    });
    await insertRow(run, 'order_items', {
      order_id: orderId, restaurant_id: id, menu_item_id: itemId,
      item_name: 'Thali', unit_price: '149.90', quantity: 1,
    });
    const res = await call('delete', `${items()}/${itemId}`, 'owner');

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('CONFLICT');
  });
});

describe('customer profiles', () => {
  const profile = { defaultAddress: 'Savedi Road', latitude: 19.12, longitude: 74.72 };
  const own = () => `/customers/${users.customer.id}`;

  it('is created once, read and updated by its customer', async () => {
    expect((await call('get', '/customers/me', 'customer')).status).toBe(404);
    const created = await call('post', '/customers/me', 'customer', profile);
    expect(created.status).toBe(201);
    expect(created.body.data).toEqual({
      userId: users.customer.id, name: 'customer', email: 'customer@example.test',
      phone: '+919800000031', ...profile,
    });
    expect((await call('post', '/customers/me', 'customer', profile)).status).toBe(409);

    const updated = await call('patch', '/customers/me', 'customer', { name: 'Asha', defaultAddress: 'New' });
    expect(updated.body.data).toMatchObject({ name: 'Asha', defaultAddress: 'New', latitude: 19.12 });
    expect((await call('get', own(), 'customer')).body.data).toEqual(updated.body.data);
  });

  it('is open to its customer and admins only', async () => {
    await call('post', '/customers/me', 'customer', profile);

    expect((await call('get', own(), 'admin')).status).toBe(200);
    expect((await call('patch', own(), 'admin', { defaultAddress: 'Admin' })).status).toBe(200);
    for (const who of ['otherCustomer', 'owner', 'rider']) {
      expect((await call('get', own(), who)).status).toBe(403);
      expect((await call('patch', own(), who, { name: 'x' })).status).toBe(403);
    }
    expect((await call('get', own())).status).toBe(401);
    expect((await call('get', '/customers/999999', 'otherCustomer')).status).toBe(403);
    expect((await call('get', `/customers/${users.owner.id}`, 'admin')).status).toBe(404);
  });

  it.each([
    ['email', { email: 'x@y.test' }],
    ['role', { role: 'ADMIN' }],
    ['latitude', { latitude: 1 }],
  ])('rejects a bad update of %s', async (field, body) => {
    await call('post', '/customers/me', 'customer', profile);
    const res = await call('patch', '/customers/me', 'customer', body);
    expect(res.status).toBe(400);
    expect(res.body.error.details.map((d) => d.field)).toContain(field);
  });
});

describe('account status command', () => {
  it('works from the command line and rejects bad input', () => {
    const cli = (...args) =>
      spawnSync(process.execPath, ['src/modules/users/setStatus.js', ...args], {
        cwd: path.join(__dirname, '../..'), env: process.env, encoding: 'utf8', timeout: 10000,
      });

    expect(cli(String(users.rider.id), 'ACTIVE').stdout).toContain('is now ACTIVE');
    expect(cli('999999', 'ACTIVE').status).toBe(1);
    expect(cli('1', 'ROOT').status).toBe(1);
  });
});
