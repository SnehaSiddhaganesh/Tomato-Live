const { execFileSync } = require('child_process');
const path = require('path');
const express = require('express');
const request = require('supertest');
const createApp = require('../src/config/express');

const config = {
  nodeEnv: 'test',
  corsOrigins: ['http://allowed.example'],
  bodyLimit: '1kb',
};

const echo = express.Router();
echo.post('/echo', (req, res) => res.json(req.body));
echo.get('/boom', () => {
  throw new Error('secret detail');
});

const app = createApp(config);
const testApp = createApp(config, { routes: echo });

const postJson = (body) =>
  request(app).post('/api/health').set('Content-Type', 'application/json').send(body);

describe('app configuration', () => {
  it('can be imported without starting a listener', () => {
    // A listener would keep the child process alive and hit the timeout.
    expect(() =>
      execFileSync(process.execPath, ['-e', "require('./app')"], {
        cwd: path.join(__dirname, '..'),
        env: process.env,
        timeout: 5000,
      })
    ).not.toThrow();
  });

  it('sets Helmet headers and hides X-Powered-By', async () => {
    const res = await request(app).get('/api/health');

    expect(res.headers['content-security-policy']).toBeDefined();
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['strict-transport-security']).toBeDefined();
    expect(res.headers['x-powered-by']).toBeUndefined();
  });

  it('parses JSON and URL-encoded bodies', async () => {
    const json = await request(testApp).post('/api/echo').send({ a: '1' });
    const form = await request(testApp).post('/api/echo').type('form').send('b=2');

    expect(json.body).toEqual({ a: '1' });
    expect(form.body).toEqual({ b: '2' });
  });

  it('logs requests with Morgan', async () => {
    const lines = [];
    const logged = createApp(config, { logStream: { write: (line) => lines.push(line) } });

    await request(logged).get('/api/health');
    await new Promise((resolve) => setImmediate(resolve));

    expect(lines.join('')).toMatch(/GET.*\/api\/health.*200/);
  });
});

describe('CORS', () => {
  const originHeader = async (origins, origin) => {
    const res = await request(createApp({ ...config, corsOrigins: origins }))
      .get('/api/health')
      .set('Origin', origin);
    return res.headers['access-control-allow-origin'];
  };

  it('allows only listed origins', async () => {
    expect(await originHeader(['http://allowed.example'], 'http://allowed.example')).toBe(
      'http://allowed.example'
    );
    expect(await originHeader(['http://allowed.example'], 'http://evil.example')).toBeUndefined();
  });

  it('blocks all when empty and allows any with *', async () => {
    expect(await originHeader([], 'http://allowed.example')).toBeUndefined();
    expect(await originHeader(['*'], 'http://any.example')).toBe('*');
  });

  it('answers preflight requests', async () => {
    const res = await request(app)
      .options('/api/health')
      .set('Origin', 'http://allowed.example')
      .set('Access-Control-Request-Method', 'POST');

    expect(res.status).toBe(204);
    expect(res.headers['access-control-allow-origin']).toBe('http://allowed.example');
  });
});

describe('malformed requests and errors', () => {
  it.each(['{"a":', 'not json', '"just a string"'])('rejects %s with 400', async (body) => {
    const res = await postJson(body);

    expect(res.status).toBe(400);
    expect(res.body).toEqual({
      success: false,
      error: { code: 'INVALID_JSON', message: 'Malformed JSON body' },
    });
    expect(res.headers['x-content-type-options']).toBe('nosniff');
  });

  it('rejects an oversized body with 413', async () => {
    const res = await postJson(JSON.stringify({ a: 'x'.repeat(2000) }));

    expect(res.status).toBe(413);
    expect(res.body).toEqual({
      success: false,
      error: { code: 'PAYLOAD_TOO_LARGE', message: 'Request body too large' },
    });
  });

  it('rejects an unsupported charset with 415', async () => {
    const res = await request(app)
      .post('/api/health')
      .set('Content-Type', 'application/json; charset=latin1')
      .send('{}');

    expect(res.status).toBe(415);
    expect(res.body).toEqual({
      success: false,
      error: { code: 'UNSUPPORTED_MEDIA_TYPE', message: 'Unsupported charset' },
    });
  });

  it('returns 404 for a badly encoded path', async () => {
    const res = await request(app).get('/api/%E0%A4%A');

    expect(res.status).toBe(404);
    expect(res.body).toEqual({
      success: false,
      error: { code: 'NOT_FOUND', message: 'Route not found' },
    });
  });

  it('hides details of server errors', async () => {
    const spy = jest.spyOn(console, 'error').mockImplementation(() => {});
    const res = await request(testApp).get('/api/boom');

    expect(res.status).toBe(500);
    expect(res.body).toEqual({
      success: false,
      error: { code: 'INTERNAL_ERROR', message: 'Internal server error' },
    });
    expect(spy).toHaveBeenCalled();
    spy.mockRestore();
  });
});
