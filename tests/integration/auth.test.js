// Full HTTP flows against the real test database.
const request = require('supertest');
const env = require('../../src/config/env');
const createApp = require('../../src/config/express');
const database = require('../../src/database/pool');
const createAdmin = require('../../src/modules/users/createAdmin');
const { verifyAccessToken } = require('../../src/utils/jwt');
const { verifyPassword } = require('../../src/utils/password');
const { resetTestDatabase } = require('../helpers/db');
const authenticate = require('../../src/middleware/authenticate');
const { buildTestApp } = require('../helpers/app');

const limits = (auth) => ({ ...env.rateLimit, auth: { max: auth, windowMs: 60000 } });
const app = createApp({ ...env, rateLimit: limits(1000) });
const account = {
  name: 'Asha',
  email: 'asha@example.test',
  phone: '+919800000001',
  password: 'a good password',
  role: 'CUSTOMER',
};
const other = { email: 'b@example.test', phone: '+919800000002' };
const register = (overrides = {}, target = app) =>
  request(target).post('/api/auth/register').send({ ...account, ...overrides });
const login = (body) => request(app).post('/api/auth/login').send(body);
const credentials = { email: account.email, password: account.password };
const count = async () => Number((await database.query('SELECT COUNT(*) AS n FROM users'))[0].n);
const publicFields = ['id', 'name', 'email', 'phone', 'role', 'status', 'createdAt'];

beforeEach(() => resetTestDatabase(env.mysql));
afterAll(() => database.close());

describe('POST /api/auth/register', () => {
  it.each([
    ['CUSTOMER', 'ACTIVE'],
    ['RESTAURANT', 'PENDING'],
    ['RIDER', 'PENDING'],
  ])('creates a %s as %s and returns a safe user with a token', async (role, status) => {
    const res = await register({ role, email: '  Asha@Example.TEST ' });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    const { user, accessToken, tokenType, expiresIn } = res.body.data;
    expect(Object.keys(user)).toEqual(publicFields);
    expect(user).toMatchObject({ email: account.email, role, status });
    expect({ tokenType, expiresIn }).toEqual({ tokenType: 'Bearer', expiresIn: 3600 });
    expect(verifyAccessToken(accessToken)).toMatchObject({ sub: String(user.id), role });
    expect(res.text).not.toMatch(/password|\$2b\$/i);

    const [row] = await database.query('SELECT password_hash FROM users WHERE id = ?', [user.id]);
    expect(await verifyPassword(account.password, row.password_hash)).toBe(true);
  });

  it('cannot create an admin', async () => {
    expect((await register({ role: 'ADMIN' })).status).toBe(400);
    expect(await count()).toBe(0);
  });

  it.each([
    ['email', { phone: other.phone }],
    ['email in another case', { phone: other.phone, email: 'ASHA@EXAMPLE.TEST' }],
    ['phone', { email: other.email }],
  ])('rejects a duplicate %s', async (_label, overrides) => {
    await register();
    const res = await register(overrides);

    expect(res.status).toBe(409);
    expect(res.body).toEqual({
      success: false,
      error: { code: 'DUPLICATE_REQUEST', message: 'An account with this email or phone already exists' },
    });
    expect(await count()).toBe(1);
  });

  it('creates one account from simultaneous identical requests', async () => {
    const results = await Promise.all(Array.from({ length: 5 }, () => register()));

    expect(results.map((r) => r.status).sort()).toEqual([201, 409, 409, 409, 409]);
    expect(await count()).toBe(1);
  });

  it('stores SQL-like input as text', async () => {
    const name = "Robert'); DROP TABLE users;--";
    const res = await register({ name });
    expect(res.body.data.user.name).toBe(name);
    expect(await count()).toBe(1);
  });
});

describe('POST /api/auth/login', () => {
  beforeEach(() => register());

  it.each([
    ['email', credentials],
    ['email in another case', { ...credentials, email: ' ASHA@example.test' }],
    ['phone', { phone: account.phone, password: account.password }],
  ])('logs in with %s', async (_label, body) => {
    const res = await login(body);

    expect(res.status).toBe(200);
    expect(Object.keys(res.body.data.user)).toEqual(publicFields);
    expect(verifyAccessToken(res.body.data.accessToken).role).toBe('CUSTOMER');
    expect(res.text).not.toMatch(/password|\$2b\$/i);
  });

  it('gives the same answer for a wrong password and an unknown account', async () => {
    const wrong = await login({ ...credentials, password: 'wrong password' });
    const unknown = await login({ ...credentials, email: 'nobody@example.test' });
    const tooLong = await login({ ...credentials, password: 'x'.repeat(100) });

    for (const res of [wrong, unknown, tooLong]) {
      expect(res.status).toBe(401);
      expect(res.body).toEqual({
        success: false,
        error: { code: 'AUTHENTICATION_ERROR', message: 'Invalid credentials' },
      });
    }
  });

  it.each(['SUSPENDED', 'DEACTIVATED'])('refuses a %s account', async (status) => {
    await database.query('UPDATE users SET status = ?', [status]);

    expect((await login(credentials)).status).toBe(403);
    expect((await login({ ...credentials, password: 'wrong password' })).status).toBe(401);
  });
});

it('accepts tokens issued by register and login', async () => {
  const probe = buildTestApp({
    configure: (routes) => routes.get('/private', authenticate, (req, res) => res.json(req.user)),
  });
  const registered = await register();
  const loggedIn = await login(credentials);

  for (const res of [registered, loggedIn]) {
    const result = await request(probe)
      .get('/api/private')
      .set('Authorization', `Bearer ${res.body.data.accessToken}`);
    expect(result.body).toEqual({ id: registered.body.data.user.id, role: 'CUSTOMER' });
  }
});

describe('admin and rate limit', () => {
  it('creates an admin from settings, who can log in', async () => {
    await createAdmin({
      ADMIN_NAME: 'Root', ADMIN_EMAIL: 'admin@example.test',
      ADMIN_PHONE: '+919800000009', ADMIN_PASSWORD: 'an admin password',
    });
    const res = await login({ email: 'admin@example.test', password: 'an admin password' });
    expect(res.body.data.user).toMatchObject({ role: 'ADMIN', status: 'ACTIVE' });
  });

  it('limits repeated login attempts', async () => {
    const limited = createApp({ ...env, rateLimit: limits(3) });
    const statuses = [];
    for (let i = 0; i < 4; i += 1) {
      statuses.push((await request(limited).post('/api/auth/login').send(credentials)).status);
    }
    expect(statuses).toEqual([401, 401, 401, 429]);
  });
});
