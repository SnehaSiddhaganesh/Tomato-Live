const express = require('express');
const request = require('supertest');
const { z } = require('zod');
const createApp = require('../src/config/express');
const { createDatabase } = require('../src/database/pool');
const errors = require('../src/utils/errors');

const SECRET = 'leak-secret-value';
let thrown;

const routes = express.Router();
routes.get('/sync', () => {
  throw thrown;
});
routes.get('/async', async () => {
  throw thrown;
});

const config = { nodeEnv: 'production', corsOrigins: [], bodyLimit: '1kb' };
const app = createApp(config, { routes, logStream: { write() {} } });

let logged;
beforeEach(() => {
  logged = jest.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => logged.mockRestore());

const respond = async (error, route = 'sync') => {
  thrown = error;
  return request(app).get(`/api/${route}`);
};
const body = (code, message, details) => ({
  success: false,
  error: { code, message, ...(details && { details }) },
});
const logText = () => logged.mock.calls.flat().join(' ');

describe('application errors', () => {
  it.each([
    ['ValidationError', 400, 'VALIDATION_ERROR', 'Validation failed'],
    ['AuthenticationError', 401, 'AUTHENTICATION_ERROR', 'Authentication required'],
    ['AuthorizationError', 403, 'AUTHORIZATION_ERROR', 'Access denied'],
    ['NotFoundError', 404, 'NOT_FOUND', 'Resource not found'],
    ['DuplicateRequestError', 409, 'DUPLICATE_REQUEST', 'Duplicate request'],
    ['DatabaseError', 500, 'DATABASE_ERROR', 'A database error occurred'],
    ['ServiceUnavailableError', 503, 'SERVICE_UNAVAILABLE', 'Service temporarily unavailable'],
  ])('%s maps to %i', async (name, status, code, message) => {
    const res = await respond(new errors[name](undefined, { cause: new Error(SECRET) }));

    expect(res.status).toBe(status);
    expect(res.body).toEqual(body(code, message));
    expect(res.text).not.toContain(SECRET);
  });

  it('sends a custom message and details, also from async handlers', async () => {
    const details = [{ field: 'quantity', message: 'must be positive' }];
    const res = await respond(new errors.ValidationError('Bad order', { details }), 'async');

    expect(res.status).toBe(400);
    expect(res.body).toEqual(body('VALIDATION_ERROR', 'Bad order', details));
    expect(logged).not.toHaveBeenCalled();
  });

  it('drops details from server errors', async () => {
    const res = await respond(new errors.DatabaseError(undefined, { details: SECRET }));
    expect(res.text).not.toContain(SECRET);
  });

  it('maps Zod errors to field details without echoing values', async () => {
    const schema = z.object({ order: z.object({ quantity: z.number() }) });
    const { error } = schema.safeParse({ order: { quantity: SECRET } });
    const res = await respond(error);

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(res.body.error.details).toEqual([
      { field: 'order.quantity', message: expect.any(String) },
    ]);
    expect(res.text).not.toContain(SECRET);
  });
});

describe('database errors', () => {
  const mysqlError = (code, message = SECRET) =>
    Object.assign(new Error(message), { code, sqlState: 'HY000', sql: `SELECT '${SECRET}'` });

  it.each([
    ['ER_DUP_ENTRY', 409, 'DUPLICATE_REQUEST'],
    ['ER_LOCK_DEADLOCK', 503, 'SERVICE_UNAVAILABLE'],
    ['ER_PARSE_ERROR', 500, 'DATABASE_ERROR'],
  ])('%s maps to %i without leaking', async (code, status, expected) => {
    const res = await respond(mysqlError(code));

    expect(res.status).toBe(status);
    expect(res.body.error.code).toBe(expected);
    expect(res.text).not.toContain(SECRET);
    expect(logText()).not.toContain(SECRET);
  });

  it.each(['unreachable', 'closed'])('returns 503 when the database is %s', async (state) => {
    const database = createDatabase({
      host: '127.0.0.1', port: 1, user: 'u', password: SECRET, database: 'd',
      connectionLimit: 1, queueLimit: 1, connectTimeoutMs: 1000, ssl: false,
    });
    if (state === 'closed') await database.close();
    const real = await database.query('SELECT 1').catch((err) => err);
    const res = await respond(real);
    await database.close();

    expect(res.status).toBe(503);
    expect(res.body).toEqual(body('SERVICE_UNAVAILABLE', 'Service temporarily unavailable'));
  });

  it('does not treat other network errors as database errors', async () => {
    const res = await respond(Object.assign(new Error(SECRET), { code: 'ECONNREFUSED' }));
    expect(res.body.error.code).toBe('INTERNAL_ERROR');
  });
});

describe('unexpected errors in production', () => {
  it.each([
    ['an Error', new Error(SECRET)],
    ['a TypeError', new TypeError(SECRET)],
    ['a string', SECRET],
    ['an object', { password: SECRET }],
    ['a fake 5xx status', Object.assign(new Error(SECRET), { status: 502, expose: true })],
    ['a bad status', Object.assign(new Error(SECRET), { status: 200 })],
  ])('returns a generic 500 for %s', async (_label, error) => {
    const res = await respond(error);

    expect(res.status).toBe(500);
    expect(res.body).toEqual(body('INTERNAL_ERROR', 'Internal server error'));
    expect(res.text).not.toContain(SECRET);
  });

  it('logs where it happened but not the message', async () => {
    await respond(new Error(SECRET));
    expect(logText()).toMatch(/GET \/api\/sync failed with 500[\s\S]*errors\.test\.js/);
    expect(logText()).not.toContain(SECRET);
  });

  it('hides library messages for 4xx unless marked safe', async () => {
    const hidden = await respond(Object.assign(new Error(SECRET), { status: 422 }));
    const shown = await respond(Object.assign(new Error('Too big'), { status: 422, expose: true }));

    expect(hidden.body).toEqual(body('BAD_REQUEST', 'Unprocessable Entity'));
    expect(shown.body).toEqual(body('BAD_REQUEST', 'Too big'));
  });
});
