// Real MySQL errors through the HTTP error handler. Uses a temporary table only.
const express = require('express');
const request = require('supertest');
const env = require('../../src/config/env');
const { createDatabase } = require('../../src/database/pool');
const createApp = require('../../src/config/express');

const database = createDatabase({ ...env.mysql, connectionLimit: 1 });
const routes = express.Router();
routes.post('/probe', async (req, res) => {
  await database.query('INSERT INTO tmp_errors (email) VALUES (?)', [req.body.email]);
  res.status(201).json({ success: true });
});
routes.get('/broken', () => database.query('SELEC nonsense'));

const app = createApp({ ...env, nodeEnv: 'test', corsOrigins: [] }, { routes });
let logged;

beforeAll(async () => {
  logged = jest.spyOn(console, 'error').mockImplementation(() => {});
  await database.query('CREATE TEMPORARY TABLE tmp_errors (email VARCHAR(100) UNIQUE)');
});
afterAll(async () => {
  logged.mockRestore();
  await database.close();
});

it('turns a real duplicate key into 409 without exposing the value', async () => {
  const send = () => request(app).post('/api/probe').send({ email: 'person@example.test' });

  expect((await send()).status).toBe(201);
  const res = await send();

  expect(res.status).toBe(409);
  expect(res.body).toEqual({
    success: false,
    error: { code: 'DUPLICATE_REQUEST', message: 'Duplicate request' },
  });
});

it('turns a real query failure into 500 without exposing SQL', async () => {
  const res = await request(app).get('/api/broken');

  expect(res.status).toBe(500);
  expect(res.body.error.code).toBe('DATABASE_ERROR');
  expect(res.text).not.toContain('nonsense');
  const logText = logged.mock.calls.flat().join(' ');
  expect(logText).toContain('GET /api/broken failed with 500');
  expect(logText).not.toContain('nonsense');
});
