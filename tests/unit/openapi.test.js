const request = require('supertest');
const createApp = require('../../src/config/express');
const openapi = require('../../src/docs/openapi');
const env = require('../../src/config/env');

describe('OpenAPI documentation', () => {
  it('defines OpenAPI 3, JWT auth and the standard error response', () => {
    expect(openapi.openapi).toBe('3.0.3');
    expect(openapi.components.securitySchemes.bearerAuth).toEqual({
      type: 'http',
      scheme: 'bearer',
      bearerFormat: 'JWT',
    });
    expect(openapi.components.schemas.ErrorResponse.properties.error.properties.code.type).toBe('string');
  });

  it('documents every required API surface', () => {
    expect(openapi.paths).toHaveProperty('/auth/register');
    expect(openapi.paths).toHaveProperty('/auth/login');
    expect(openapi.paths).toHaveProperty('/orders');
    expect(openapi.paths).toHaveProperty('/orders/{id}');
    expect(openapi.paths).toHaveProperty('/orders/{id}/status');
    expect(openapi.paths).toHaveProperty('/riders/{id}/location');
    expect(openapi.paths).toHaveProperty('/riders/{id}/offers');
    expect(openapi.paths).toHaveProperty('/riders/{id}/offers/{offerId}/accept');
    expect(openapi.paths).toHaveProperty('/payments/webhook');
    expect(openapi.paths).toHaveProperty('/payments/order/{orderId}');
    expect(openapi.paths).toHaveProperty('/support/ask');
    expect(openapi.paths).toHaveProperty('/eval/actors');

    expect(openapi.paths['/orders'].post.parameters[0].name).toBe('Idempotency-Key');
    expect(openapi.paths['/payments/webhook'].post.parameters[0].name).toBe('x-signature');
  });

  it('documents actual Socket.IO client and server events', () => {
    expect(Object.hasOwn(openapi['x-socketio'].clientEvents, 'order.subscribe')).toBe(true);
    expect(Object.hasOwn(openapi['x-socketio'].clientEvents, 'order.unsubscribe')).toBe(true);
    expect(Object.hasOwn(openapi['x-socketio'].serverEvents, 'order.status')).toBe(true);
    expect(Object.hasOwn(openapi['x-socketio'].serverEvents, 'rider.location')).toBe(true);
    expect(Object.hasOwn(openapi['x-socketio'].serverEvents, 'order.eta')).toBe(true);
  });

  it('serves interactive Swagger UI and the OpenAPI JSON', async () => {
    const app = createApp({ ...env, rateLimit: undefined });
    const ui = await request(app).get('/docs');
    expect(ui.status).toBe(200);
    expect(ui.headers['content-type']).toMatch(/text\/html/);
    expect(ui.text).toContain('swagger-ui-bundle.js');

    const spec = await request(app).get('/docs/openapi.json');
    expect(spec.status).toBe(200);
    expect(spec.body.openapi).toBe('3.0.3');
  });
});
