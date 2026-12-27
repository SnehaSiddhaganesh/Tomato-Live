const jwt = require('jsonwebtoken');
const request = require('supertest');
const authenticate = require('../../src/middleware/authenticate');
const { signAccessToken } = require('../../src/utils/jwt');
const { buildTestApp } = require('../helpers/app');
const responses = require('../fixtures/responses');

const handler = jest.fn((req, res) => res.json(req.user));
const app = buildTestApp({
  configure: (routes) => {
    routes.get('/private', authenticate, handler);
    routes.post('/private', authenticate, handler);
  },
});

const get = (authorization) => {
  const req = request(app).get('/api/private');
  return authorization === undefined ? req : req.set('Authorization', authorization);
};

// A correctly signed token unless a claim or option is overridden.
const sign = (claims = {}, options = {}, secret = process.env.JWT_SECRET) =>
  jwt.sign({ role: 'CUSTOMER', ...claims }, secret, {
    algorithm: 'HS256',
    issuer: 'tomato-live',
    audience: 'tomato-live-api',
    subject: '7',
    expiresIn: 60,
    ...options,
  });
const unsigned = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');

const expectRejected = (res, message) => {
  expect(res.status).toBe(401);
  expect(res.body).toEqual(responses.error('AUTHENTICATION_ERROR', message));
  expect(res.headers['www-authenticate']).toBe('Bearer');
  expect(handler).not.toHaveBeenCalled();
};

beforeEach(() => handler.mockClear());

describe('valid token', () => {
  it.each(['CUSTOMER', 'RESTAURANT', 'RIDER', 'ADMIN'])('attaches id and role for %s', async (role) => {
    const res = await get(`Bearer ${signAccessToken({ id: 42, role })}`);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ id: 42, role });
  });

  it('accepts the scheme in any case', async () => {
    expect((await get(`bearer ${sign()}`)).status).toBe(200);
  });
});

describe('missing token', () => {
  it.each([['no header', undefined], ['an empty header', '']])('rejects %s', async (_label, value) => {
    expectRejected(await get(value), 'Authentication required');
  });

  it('ignores tokens in the query string, cookies or body', async () => {
    const token = sign();
    const res = await request(app)
      .post(`/api/private?access_token=${token}`)
      .set('Cookie', `token=${token}`)
      .send({ token });

    expectRejected(res, 'Authentication required');
  });
});

describe('malformed header', () => {
  it.each([
    ['only the scheme', 'Bearer'],
    ['no scheme', sign()],
    ['another scheme', 'Basic dXNlcjpwYXNz'],
    ['another word', `Token ${sign()}`],
    ['two spaces', `Bearer  ${sign()}`],
    ['extra parts', `Bearer ${sign()} extra`],
    ['two tokens', `Bearer ${sign()}, Bearer ${sign()}`],
    ['quotes', `Bearer "${sign()}"`],
  ])('rejects %s', async (_label, value) => {
    expectRejected(await get(value), 'Malformed Authorization header');
  });
});

describe('invalid or expired token', () => {
  const [header, , signature] = sign().split('.');

  it.each([
    ['is not a JWT', 'abc'],
    ['is expired', sign({}, { expiresIn: -1 })],
    ['has no expiry', jwt.sign({ role: 'CUSTOMER' }, process.env.JWT_SECRET,
      { issuer: 'tomato-live', audience: 'tomato-live-api', subject: '7' })],
    ['is not yet valid', sign({}, { notBefore: 600 })],
    ['has another signature', sign({}, {}, 'x'.repeat(40))],
    ['has a changed payload', `${header}.${unsigned({ sub: '1', role: 'ADMIN' })}.${signature}`],
    ['is unsigned', `${unsigned({ alg: 'none' })}.${unsigned({ sub: '7', role: 'ADMIN', exp: 9999999999 })}.`],
    ['uses another algorithm', sign({}, { algorithm: 'HS512' })],
    ['has another issuer', sign({}, { issuer: 'someone-else' })],
    ['has another audience', sign({}, { audience: 'another-api' })],
    ['has an unknown role', sign({ role: 'ROOT' })],
    ['has no role', sign({ role: undefined })],
    ['has a non-numeric subject', sign({}, { subject: '7abc' })],
    ['has a zero subject', sign({}, { subject: '0' })],
    ['has an unsafe subject', sign({}, { subject: '99999999999999999999' })],
  ])('rejects a token that %s', async (_label, token) => {
    expectRejected(await get(`Bearer ${token}`), 'Invalid or expired token');
  });

  it('rejects a valid token once its lifetime has passed', async () => {
    const token = sign();
    expect((await get(`Bearer ${token}`)).status).toBe(200);
    handler.mockClear();

    jest.useFakeTimers({ now: Date.now() + 61000, doNotFake: ['nextTick', 'setImmediate', 'setTimeout'] });
    const res = await get(`Bearer ${token}`);
    jest.useRealTimers();

    expectRejected(res, 'Invalid or expired token');
  });
});
