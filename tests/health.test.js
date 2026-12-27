const http = require('http');
const request = require('supertest');
const { buildTestApp } = require('./helpers/app');
const responses = require('./fixtures/responses');
const app = require('../app');

describe('GET /api/health', () => {
  it('returns exactly the health fields', async () => {
    const res = await request(app).get('/api/health');

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/application\/json/);
    expect(res.body).toEqual(responses.health);
  });

  it('needs neither MySQL nor Redis', async () => {
    // Unit configuration points both at closed ports.
    const res = await request(buildTestApp()).get('/api/health');
    expect(res.status).toBe(200);
  });

  it.each(['post', 'put', 'delete'])('has no %s handler', async (method) => {
    const res = await request(app)[method]('/api/health');
    expect(res.status).toBe(404);
    expect(res.body).toEqual(responses.error('NOT_FOUND', 'Route not found'));
  });

  it('returns 404 JSON for an unknown route', async () => {
    const res = await request(app).get('/api/unknown');
    expect(res.status).toBe(404);
    expect(res.body).toEqual(responses.error('NOT_FOUND', 'Route not found'));
  });

  it('is importable without starting a server', () => {
    const listen = jest.spyOn(http.Server.prototype, 'listen');
    jest.isolateModules(() => require('../app'));

    expect(listen).not.toHaveBeenCalled();
    listen.mockRestore();
  });
});
