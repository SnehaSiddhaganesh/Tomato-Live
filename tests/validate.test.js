const express = require('express');
const request = require('supertest');
const { z } = require('zod');
const validate = require('../src/middleware/validate');
const v = require('../src/utils/validation');
const createApp = require('../src/config/express');

const handler = jest.fn((req, res) => res.json(req.validated));
const routes = express.Router();
routes.post(
  '/things/:id',
  validate({
    params: z.object({ id: v.idParam() }),
    query: z.object({ ...v.pagination, open: v.booleanString().optional() }),
    headers: z.object({ 'x-request-id': z.uuid() }),
    body: z.object({ name: v.text({ max: 10 }), lat: v.latitude(), owner: v.bodyId().optional() }),
  }),
  handler
);
routes.get(
  '/stacked',
  validate({ headers: z.object({ 'x-client': v.text() }) }),
  validate({ query: z.object({ q: v.text() }) }),
  handler
);
routes.get(
  '/async',
  validate({
    query: z.object({ name: z.string() }).refine(async (q) => q.name !== 'taken', {
      message: 'name is taken',
      path: ['name'],
    }),
  }),
  handler
);
routes.get(
  '/crash',
  validate({ query: z.object({ a: z.string().refine(() => { throw new Error('leak'); }) }) }),
  handler
);

const app = createApp({ nodeEnv: 'test', corsOrigins: [], bodyLimit: '10kb' }, { routes });
const ID = '3f2b8c1e-9d4a-4b7f-8a2c-5e6d7f8a9b0c';
const good = { name: ' Thali ', lat: 19.09 };
const send = ({ id = '7', query = '', header = ID, body = good } = {}) => {
  const req = request(app).post(`/api/things/${id}${query}`);
  if (header !== null) req.set('X-Request-Id', header);
  return req.send(body);
};

beforeEach(() => handler.mockClear());

describe('valid requests', () => {
  it('passes parsed, typed and defaulted values from all four parts', async () => {
    const res = await send({ query: '?limit=5&open=false' }).set('X-Extra', 'ignored');

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      params: { id: 7 },
      query: { page: 1, limit: 5, open: false },
      headers: { 'x-request-id': ID },
      body: { name: 'Thali', lat: 19.09 },
    });
  });

  it('merges results from stacked validators', async () => {
    const res = await request(app).get('/api/stacked?q=a').set('X-Client', 'web');
    expect(res.body).toEqual({ headers: { 'x-client': 'web' }, query: { q: 'a' } });
  });
});

describe('invalid requests', () => {
  it.each([
    ['params', 'id', { id: 'abc' }],
    ['params', 'id', { id: '0' }],
    ['params', 'id', { id: '99999999999999999999' }],
    ['query', 'limit', { query: '?limit=1000' }],
    ['query', 'page', { query: '?page=' }],
    ['query', 'page', { query: '?page=1&page=2' }],
    ['query', 'open', { query: '?open=1' }],
    ['query', 'sort', { query: '?sort=name' }],
    ['headers', 'x-request-id', { header: null }],
    ['headers', 'x-request-id', { header: 'nope' }],
    ['body', 'name', { body: { lat: 1 } }],
    ['body', 'name', { body: { name: '   ', lat: 1 } }],
    ['body', 'lat', { body: { name: 'a', lat: '19' } }],
    ['body', 'lat', { body: { name: 'a', lat: 91 } }],
    ['body', 'owner', { body: { ...good, owner: -1 } }],
    ['body', 'role', { body: { ...good, role: 'admin' } }],
    ['body', '', { body: [good] }],
  ])('rejects bad %s %s', async (location, field, options) => {
    const res = await send(options);

    expect(res.status).toBe(400);
    expect(res.body).toMatchObject({
      success: false,
      error: { code: 'VALIDATION_ERROR', message: 'Validation failed' },
    });
    expect(res.body.error.details).toContainEqual({ location, field, message: expect.any(String) });
    expect(handler).not.toHaveBeenCalled();
  });

  it('reports problems from every part together without echoing values', async () => {
    const res = await send({
      id: 'leak1',
      query: '?limit=leak2',
      header: 'leak3',
      body: { name: 'leak4-too-long-name', lat: 'leak5' },
    });

    expect(res.body.error.details.map((d) => d.location)).toEqual(
      ['params', 'query', 'headers', 'body', 'body']
    );
    expect(res.text).not.toContain('leak');
  });

  it('caps the number and length of details', async () => {
    const body = Object.fromEntries(Array.from({ length: 50 }, (_, i) => [`${'k'.repeat(80)}${i}`, 1]));
    const res = await send({ body });

    expect(res.body.error.details).toHaveLength(20);
    expect(res.body.error.details[0].field).toHaveLength(50);
  });

  it('supports async refinements', async () => {
    const res = await request(app).get('/api/async?name=taken');
    expect(res.body.error.details).toEqual([
      { location: 'query', field: 'name', message: 'name is taken' },
    ]);
  });

  it('treats a crashing schema as a server error', async () => {
    const spy = jest.spyOn(console, 'error').mockImplementation(() => {});
    const res = await request(app).get('/api/crash?a=1');

    expect(res.status).toBe(500);
    expect(res.text).not.toContain('leak');
    spy.mockRestore();
  });
});

describe('schema mistakes fail at startup', () => {
  it.each([
    ['an unknown part', { cookies: z.object({}) }],
    ['a non-object schema', { body: z.string() }],
    ['an upper-case header key', { headers: z.object({ 'X-Id': z.string() }) }],
  ])('rejects %s', (_label, schemas) => {
    expect(() => validate(schemas)).toThrow();
  });
});
