const { spawn } = require('child_process');
const net = require('net');
const path = require('path');
const express = require('express');
const request = require('supertest');
const { z } = require('zod');
const createApp = require('../src/config/express');
const validate = require('../src/middleware/validate');
const logger = require('../src/utils/logger');
const { createRedisManager } = require('../src/database/redis');
const { stopChild } = require('./helpers/process');

const config = {
  nodeEnv: 'test',
  corsOrigins: ['http://allowed.example'],
  bodyLimit: '1kb',
  trustProxy: 0,
  rateLimit: {
    store: 'memory',
    api: { max: 5, windowMs: 60000 },
    auth: { max: 2, windowMs: 60000 },
  },
};

const routes = express.Router();
routes.get('/health', (req, res) => res.json({ status: 'ok' }));
routes.get('/thing', (req, res) => res.json({ ok: true }));
routes.post('/auth/probe', (req, res) => res.json({ ok: true }));
routes.post(
  '/profile',
  validate({ body: z.object({ name: z.string(), address: z.object({ city: z.string() }).optional() }) }),
  (req, res) => res.json(req.validated.body)
);
const build = (overrides = {}, options = {}) =>
  createApp({ ...config, ...overrides }, { routes, ...options });
const times = async (n, send) => {
  const results = [];
  for (let i = 0; i < n; i += 1) results.push((await send(i)).status);
  return results;
};

describe('secure headers and CORS', () => {
  it('sets strict headers on success and error responses', async () => {
    for (const url of ['/api/thing', '/api/missing']) {
      const { headers } = await request(build()).get(url);
      expect(headers['content-security-policy']).toBe("default-src 'none';frame-ancestors 'none'");
      expect(headers['cache-control']).toBe('no-store');
      expect(headers['x-frame-options']).toBe('DENY');
      expect(headers['x-content-type-options']).toBe('nosniff');
      expect(headers['referrer-policy']).toBe('no-referrer');
      expect(headers['strict-transport-security']).toBeDefined();
      expect(headers['permissions-policy']).toContain('camera=()');
      expect(headers['x-powered-by']).toBeUndefined();
    }
  });

  it('lets allowed origins read a 429 and gives others nothing', async () => {
    const app = build({ rateLimit: { ...config.rateLimit, api: { max: 1, windowMs: 60000 } } });
    const send = (origin) => request(app).get('/api/thing').set('Origin', origin);
    await send('http://allowed.example');
    const allowed = await send('http://allowed.example');
    const other = await send('http://evil.example');

    expect(allowed.status).toBe(429);
    expect(allowed.headers['access-control-allow-origin']).toBe('http://allowed.example');
    expect(allowed.headers['access-control-expose-headers']).toContain('Retry-After');
    expect(other.headers['access-control-allow-origin']).toBeUndefined();
  });
});

describe('rate limiting', () => {
  it('limits general requests with the standard error format', async () => {
    const app = build();
    expect(await times(5, () => request(app).get('/api/thing'))).toEqual(Array(5).fill(200));
    const res = await request(app).get('/api/thing');

    expect(res.status).toBe(429);
    expect(res.body).toEqual({
      success: false,
      error: { code: 'RATE_LIMITED', message: 'Too many requests, try again later' },
    });
    expect(res.headers['retry-after']).toBeDefined();
    expect(res.headers.ratelimit).toBeDefined();
  });

  it('limits authentication separately and more strictly, in any letter case', async () => {
    const app = build();
    expect(await times(2, () => request(app).post('/api/auth/probe'))).toEqual([200, 200]);
    expect((await request(app).post('/API/AUTH/probe')).status).toBe(429);
    expect((await request(app).get('/api/thing')).status).toBe(200);
  });

  it('never limits health checks', async () => {
    const app = build();
    expect(await times(12, () => request(app).get('/api/health'))).toEqual(Array(12).fill(200));
  });

  it('ignores spoofed X-Forwarded-For unless a proxy is trusted', async () => {
    const spoof = (app) =>
      times(7, (i) => request(app).get('/api/thing').set('X-Forwarded-For', `10.0.0.${i}`));

    expect((await spoof(build())).at(-1)).toBe(429);
    expect(await spoof(build({ trustProxy: 1 }))).toEqual(Array(7).fill(200));
  });

  it('with Redis down, serves general requests but refuses authentication', async () => {
    const silent = { log() {}, warn() {}, error() {} };
    const redis = createRedisManager(
      { host: '127.0.0.1', port: 1, db: 0, connectTimeoutMs: 500, commandTimeoutMs: 500, keyPrefix: 't' },
      { logger: silent }
    );
    const spies = ['error', 'warn'].map((m) => jest.spyOn(console, m).mockImplementation(() => {}));
    const app = build({ rateLimit: { ...config.rateLimit, store: 'redis' } }, { redis });

    expect((await request(app).get('/api/thing')).status).toBe(200);
    const res = await request(app).post('/api/auth/probe');
    expect(res.status).toBe(503);
    expect(res.body.error.code).toBe('SERVICE_UNAVAILABLE');

    spies.forEach((spy) => spy.mockRestore());
    await redis.close();
  });
});

describe('request size limits', () => {
  it('rejects large bodies and too many form fields', async () => {
    const big = await request(build()).post('/api/profile').send({ name: 'x'.repeat(2000) });
    const form = Array.from({ length: 101 }, (_, i) => `f${i}=1`).join('&');
    const many = await request(build()).post('/api/profile').type('form').send(form);

    expect(big.status).toBe(413);
    expect(many.status).toBe(413);
  });

  it('rejects oversized headers and slow requests at the server', async () => {
    const probe = net.createServer();
    await new Promise((resolve) => probe.listen(0, resolve));
    const { port } = probe.address();
    await new Promise((resolve) => probe.close(resolve));
    const child = spawn(process.execPath, ['server.js'], {
      cwd: path.join(__dirname, '..'),
      env: { ...process.env, PORT: String(port), REQUEST_TIMEOUT_MS: '500' },
      stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
    });
    await new Promise((resolve) => {
      child.stdout.on('data', (data) => String(data).includes('listening') && resolve());
    });
    const send = (text) =>
      new Promise((resolve) => {
        let reply = '';
        const socket = net.connect(port, '127.0.0.1', () => socket.write(text));
        socket.on('data', (chunk) => (reply += chunk));
        socket.on('error', () => {});
        socket.on('close', () => resolve(reply.split('\r\n')[0]));
      });

    expect(await send(`GET / HTTP/1.1\r\nHost: x\r\nX-Big: ${'a'.repeat(20000)}\r\n\r\n`)).toContain('431');
    expect(await send('GET /api/health HTTP/1.1\r\nHost: x\r\n')).toContain('408');

    await stopChild(child, 'SIGTERM');
  }, 15000);
});

describe('mass assignment protection', () => {
  const post = (body) =>
    request(build()).post('/api/profile').set('Content-Type', 'application/json').send(body);

  it('accepts listed fields and drops unknown nested ones', async () => {
    const res = await post({ name: 'A', address: { city: 'Pune', verified: true } });
    expect(res.body).toEqual({ name: 'A', address: { city: 'Pune' } });
  });

  it.each(['role', 'isAdmin', 'id', 'constructor', '__proto__'])('rejects %s', async (field) => {
    const res = await post(`{"name":"A","${field}":"admin"}`);

    expect(res.status).toBe(400);
    expect(res.body.error.details).toContainEqual({ location: 'body', field, message: 'is not allowed' });
    expect({}.role).toBeUndefined();
  });

  it('rejects arrays and wrong types', async () => {
    expect((await post('[{"name":"A"}]')).status).toBe(400);
    expect((await post({ name: { $ne: null } })).status).toBe(400);
  });

  it('requires object schemas', () => {
    expect(() => validate({ body: z.record(z.string(), z.any()) })).toThrow('z.object');
  });
});

describe('safe logging', () => {
  it('redacts sensitive fields at any depth without changing the input', () => {
    const input = {
      user: 'a',
      Password: 'leak1',
      headers: { authorization: 'Bearer leak2', 'x-api-key': 'leak3', Cookie: 'leak4' },
      list: [{ refresh_token: 'leak5' }],
      note: 'sent Bearer leak6 to redis://:leak7@host',
    };
    input.self = input;
    const output = JSON.stringify(logger.redact(input));

    expect(output).not.toMatch(/leak/);
    expect(output).toContain('"user":"a"');
    expect(input.Password).toBe('leak1');
  });

  it('redacts query secrets and never logs headers', async () => {
    const lines = [];
    const app = build({ nodeEnv: 'production' }, { logStream: { write: (l) => lines.push(l) } });
    await request(app)
      .get('/api/thing?token=leak1&api%5Fkey=leak2&code=leak3&page=2')
      .set('Authorization', 'Bearer leak4')
      .set('Referer', 'http://x/?token=leak5');
    await new Promise((resolve) => setImmediate(resolve));

    expect(lines.join('')).toContain('page=2');
    expect(lines.join('')).not.toContain('leak');
  });
});
