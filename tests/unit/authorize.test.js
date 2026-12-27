const request = require('supertest');
const { requireRole, requireOwnership } = require('../../src/middleware/authorize');
const { ORDER_POLICY, OFFER_POLICY, canAccess, ownershipFilter } = require('../../src/utils/policies');
const { buildTestApp } = require('../helpers/app');

const ROLES = ['CUSTOMER', 'RESTAURANT', 'RIDER', 'ADMIN'];
// Stands in for `authenticate`, which has its own tests.
const as = (user) => (req, res, next) => {
  req.user = user;
  next();
};
const load = jest.fn();
const handler = jest.fn((req, res) => res.json({ ok: true }));

const call = async (user, ...middleware) => {
  const app = buildTestApp({
    configure: (routes) => routes.get('/x', as(user), ...middleware, handler),
  });
  return request(app).get('/api/x');
};

beforeEach(() => {
  load.mockReset();
  handler.mockClear();
});

describe('requireRole', () => {
  const combinations = ROLES.flatMap((required) => ROLES.map((actual) => [required, actual]));

  it.each(combinations)('route for %s, called by %s', async (required, actual) => {
    const res = await call({ id: 1, role: actual }, requireRole(required));

    expect(res.status).toBe(required === actual ? 200 : 403);
    expect(handler).toHaveBeenCalledTimes(required === actual ? 1 : 0);
  });

  it('accepts any of several roles', async () => {
    const guard = requireRole('RIDER', 'ADMIN');
    expect((await call({ id: 1, role: 'ADMIN' }, guard)).status).toBe(200);
    expect((await call({ id: 1, role: 'CUSTOMER' }, guard)).status).toBe(403);
  });

  it('answers 401 without a user', async () => {
    expect((await call(undefined, requireRole('ADMIN'))).status).toBe(401);
  });

  it.each([[[]], [['OWNER']], [['admin']]])('rejects configuration %p', (roles) => {
    expect(() => requireRole(...roles)).toThrow('requireRole');
  });
});

describe('requireOwnership', () => {
  const guard = (policy = ORDER_POLICY) => requireOwnership({ load, policy, name: 'Order' });

  it('refuses a role outside the policy without loading', async () => {
    const res = await call({ id: 1, role: 'CUSTOMER' }, guard(OFFER_POLICY));

    expect(res.status).toBe(403);
    expect(load).not.toHaveBeenCalled();
  });

  it('answers 404 for a missing resource, also for admins', async () => {
    load.mockResolvedValue(null);
    const res = await call({ id: 1, role: 'ADMIN' }, guard());

    expect(res.status).toBe(404);
    expect(res.body.error.message).toBe('Order not found');
  });

  it('answers 401 without a user', async () => {
    expect((await call(undefined, guard())).status).toBe(401);
    expect(load).not.toHaveBeenCalled();
  });

  it('fails closed when loading fails', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
    load.mockRejectedValue(new Error('boom'));
    const res = await call({ id: 1, role: 'ADMIN' }, guard());

    expect(res.status).toBe(500);
    expect(handler).not.toHaveBeenCalled();
  });

  it.each([
    ['no load', { policy: ORDER_POLICY }],
    ['no policy', { load: () => {} }],
    ['ADMIN in the policy', { load: () => {}, policy: { ADMIN: 'x' } }],
  ])('rejects configuration with %s', (_label, options) => {
    expect(() => requireOwnership(options)).toThrow('requireOwnership');
  });
});

describe('policy functions', () => {
  it.each([null, undefined, '', 0])('never matches an owner of %p', (owner) => {
    expect(canAccess({ id: 5, role: 'RIDER' }, { riderUserId: owner }, ORDER_POLICY)).toBe(false);
  });

  it('matches only the field for the caller role', () => {
    const order = { customerUserId: 1, restaurantUserId: 2, riderUserId: 3 };
    expect(canAccess({ id: 2, role: 'CUSTOMER' }, order, ORDER_POLICY)).toBe(false);
    expect(canAccess({ id: 1, role: 'CUSTOMER' }, order, ORDER_POLICY)).toBe(true);
    expect(canAccess({ id: 1, role: 'constructor' }, order, ORDER_POLICY)).toBe(false);
  });

  it('builds list filters', () => {
    expect(ownershipFilter({ id: 4, role: 'RIDER' }, OFFER_POLICY)).toEqual({ field: 'riderUserId', userId: 4 });
    expect(ownershipFilter({ id: 4, role: 'ADMIN' }, OFFER_POLICY)).toBeNull();
    expect(ownershipFilter({ id: 4, role: 'CUSTOMER' }, OFFER_POLICY)).toBe(false);
    expect(ownershipFilter(undefined, ORDER_POLICY)).toBe(false);
  });
});
