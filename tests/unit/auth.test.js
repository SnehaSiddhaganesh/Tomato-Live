// No MySQL needed: validation, tokens, the public user shape and database outage.
const request = require('supertest');
const jwt = require('jsonwebtoken');
const env = require('../../src/config/env');
const createApp = require('../../src/config/express');
const { signAccessToken, verifyAccessToken } = require('../../src/utils/jwt');
const { toPublicUser } = require('../../src/modules/users/users.presenter');
const createAdmin = require('../../src/modules/users/createAdmin');

// The rate limit is tested in the integration tests.
const app = createApp({ ...env, rateLimit: undefined });
const account = {
  name: 'Asha',
  email: 'asha@example.test',
  phone: '+919800000001',
  password: 'a good password',
  role: 'CUSTOMER',
};
const post = (path, body) => request(app).post(`/api/auth/${path}`).send(body);

describe('request validation', () => {
  it.each([
    ['role', { role: 'ADMIN' }],
    ['role', { role: 'customer' }],
    ['role', { role: undefined }],
    ['name', { name: ' ' }],
    ['email', { email: 'not-an-email' }],
    ['phone', { phone: '9800000001' }],
    ['password', { password: 'short' }],
    ['password', { password: 'é'.repeat(37) }],
    ['status', { status: 'ACTIVE' }],
    ['id', { id: 1 }],
    ['password_hash', { password_hash: 'x' }],
  ])('register rejects a bad %s', async (field, overrides) => {
    const res = await post('register', { ...account, ...overrides });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(res.body.error.details.map((d) => d.field)).toContain(field);
  });

  it.each([
    ['nothing', {}],
    ['no password', { email: account.email }],
    ['no identifier', { password: account.password }],
    ['two identifiers', { email: account.email, phone: account.phone, password: 'x' }],
    ['an object as password', { email: account.email, password: { $ne: null } }],
  ])('login rejects %s', async (_label, body) => {
    expect((await post('login', body)).status).toBe(400);
  });

  it('answers 503, without details, when the database is down', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
    const res = await post('login', { email: account.email, password: account.password });

    expect(res.status).toBe(503);
    expect(res.body.error.code).toBe('SERVICE_UNAVAILABLE');
  });
});

describe('access tokens', () => {
  const user = { id: 7, role: 'RIDER' };

  it('carries the subject, role and expiry', () => {
    const claims = verifyAccessToken(signAccessToken(user));
    expect(claims).toMatchObject({ sub: '7', role: 'RIDER', iss: 'tomato-live' });
    expect(claims.exp - claims.iat).toBe(3600);
  });

  it.each([
    ['another secret', () => jwt.sign({ sub: '7' }, 'x'.repeat(32))],
    ['no signature', () => jwt.sign({ sub: '7' }, null, { algorithm: 'none' })],
    ['a changed payload', () => signAccessToken(user).replace(/\.[^.]+\./, '.e30.')],
    ['expired', () =>
      jwt.sign({ exp: 1 }, process.env.JWT_SECRET, { issuer: 'tomato-live', audience: 'tomato-live-api' })],
    ['garbage', () => 'abc'],
  ])('rejects a token with %s', (_label, make) => {
    expect(() => verifyAccessToken(make())).toThrow('Invalid or expired token');
  });
});

describe('safe user output', () => {
  it('includes only listed fields', () => {
    const row = {
      id: 1, name: 'A', email: 'a@b.test', phone: '+911234567', role: 'CUSTOMER', status: 'ACTIVE',
      created_at: new Date('2026-12-23T00:00:00Z'), password_hash: 'secret', future_column: 'x',
    };
    expect(Object.keys(toPublicUser(row))).toEqual(
      ['id', 'name', 'email', 'phone', 'role', 'status', 'createdAt']
    );
  });

  it('names missing admin settings without their values', async () => {
    await expect(createAdmin({ ADMIN_PASSWORD: 'leak' })).rejects.toThrow(
      /^Missing or invalid: ADMIN_NAME, ADMIN_EMAIL, ADMIN_PHONE, ADMIN_PASSWORD$/
    );
  });
});
