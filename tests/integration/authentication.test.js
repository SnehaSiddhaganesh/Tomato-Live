// End to end: real HTTP, MySQL, bcrypt and JWT, with the admin created by the setup command.
const { spawnSync } = require('child_process');
const path = require('path');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const request = require('supertest');
const env = require('../../src/config/env');
const createApp = require('../../src/config/express');
const apiRoutes = require('../../src/routes');
const database = require('../../src/database/pool');
const authenticate = require('../../src/middleware/authenticate');
const requireActiveAccount = require('../../src/middleware/requireActiveAccount');
const { requireRole } = require('../../src/middleware/authorize');
const { resetTestDatabase } = require('../helpers/db');

const ROLES = ['CUSTOMER', 'RESTAURANT', 'RIDER', 'ADMIN'];
const express = require('express');

// The real API routes plus test-only protected routes.
const routes = express.Router();
routes.use(apiRoutes);
for (const role of ROLES) {
  routes.get(`/only/${role}`, authenticate, requireRole(role), (req, res) => res.json(req.user));
}
routes.get('/active', authenticate, requireActiveAccount, (req, res) => res.json(req.user));

const logs = [];
const app = createApp(
  { ...env, rateLimit: undefined },
  { routes, logStream: { write: (line) => logs.push(line) } }
);

const accounts = Object.fromEntries(
  ROLES.map((role, i) => [
    role,
    {
      name: `Test ${role}`,
      email: `${role.toLowerCase()}@example.test`,
      phone: `+91980000002${i}`,
      password: `${role.toLowerCase()} secret phrase`,
      role,
    },
  ])
);
const sessions = {};

const register = (body) => request(app).post('/api/auth/register').send(body);
const login = (body) => request(app).post('/api/auth/login').send(body);
const get = (url, token) => {
  const req = request(app).get(`/api${url}`);
  return token ? req.set('Authorization', `Bearer ${token}`) : req;
};
const provisionAdmin = (overrides = {}) => {
  const { name, email, phone, password } = accounts.ADMIN;
  return spawnSync(process.execPath, ['src/modules/users/createAdmin.js'], {
    cwd: path.join(__dirname, '../..'),
    env: {
      ...process.env,
      ADMIN_NAME: name,
      ADMIN_EMAIL: email,
      ADMIN_PHONE: phone,
      ADMIN_PASSWORD: password,
      ...overrides,
    },
    encoding: 'utf8',
    timeout: 10000,
  });
};
const setStatus = (role, status) =>
  database.query('UPDATE users SET status = ? WHERE email = ?', [status, accounts[role].email]);

beforeAll(async () => {
  await resetTestDatabase(env.mysql);
});
afterAll(async () => {
  await resetTestDatabase(env.mysql);
  await database.close();
});

// The tests below build on each other, in order.
describe.each(['CUSTOMER', 'RESTAURANT', 'RIDER'])('%s registration and login', (role) => {
  const status = role === 'CUSTOMER' ? 'ACTIVE' : 'PENDING';

  it('registers, then logs in by email and by phone', async () => {
    const { email, phone, password } = accounts[role];
    const created = await register(accounts[role]);
    expect(created.status).toBe(201);
    expect(created.body.data.user).toMatchObject({ role, status, email, phone });
    expect(created.headers['cache-control']).toBe('no-store');

    for (const identifier of [{ email }, { phone }]) {
      const res = await login({ ...identifier, password });
      expect(res.status).toBe(200);
      expect(res.body.data.user).toEqual(created.body.data.user);
      sessions[role] = res.body.data;
    }
    expect((await get(`/only/${role}`, sessions[role].accessToken)).body).toEqual({
      id: sessions[role].user.id,
      role,
    });
  });
});

describe('admin provisioning', () => {
  it('cannot be done through the API', async () => {
    expect((await register(accounts.ADMIN)).status).toBe(400);
    const extra = await register({ ...accounts.CUSTOMER, isAdmin: true });
    expect(extra.status).toBe(400);
  });

  it('refuses a short admin password without printing it', () => {
    const result = provisionAdmin({ ADMIN_PASSWORD: 'elevenchars' });

    expect(result.status).toBe(1);
    expect(result.stderr).toContain('ADMIN_PASSWORD');
    expect(result.stdout + result.stderr).not.toContain('elevenchars');
  });

  it('creates one admin with the setup command, printing no secret', async () => {
    const result = provisionAdmin();
    expect(result.status).toBe(0);
    expect(result.stdout).toMatch(/^Admin created with id \d+\s*$/);
    expect(result.stdout + result.stderr).not.toContain(accounts.ADMIN.password);

    const again = provisionAdmin();
    expect(again.status).toBe(1);
    expect(again.stderr).toContain('already exists');

    const res = await login({ email: accounts.ADMIN.email, password: accounts.ADMIN.password });
    expect(res.body.data.user).toMatchObject({ role: 'ADMIN', status: 'ACTIVE' });
    sessions.ADMIN = res.body.data;
  });
});

describe('unauthorized access and role restrictions', () => {
  it.each(ROLES.flatMap((route) => ROLES.map((caller) => [caller, route])))(
    '%s calling the %s route',
    async (caller, route) => {
      const res = await get(`/only/${route}`, sessions[caller].accessToken);
      expect(res.status).toBe(caller === route ? 200 : 403);
    }
  );

  it.each(ROLES)('refuses the %s route without a token', async (role) => {
    const res = await get(`/only/${role}`);
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('AUTHENTICATION_ERROR');
  });

  it('refuses invalid and forged tokens', async () => {
    const [header, , signature] = sessions.CUSTOMER.accessToken.split('.');
    const claims = { ...jwt.decode(sessions.CUSTOMER.accessToken), role: 'ADMIN' };
    const payload = Buffer.from(JSON.stringify(claims)).toString('base64url');

    for (const token of ['abc', `${header}.${payload}.${signature}`, jwt.sign(claims, 'x'.repeat(40))]) {
      expect((await get('/only/ADMIN', token)).status).toBe(401);
    }
  });

  it('applies suspension, approval and role changes at once with requireActiveAccount', async () => {
    const token = (role) => sessions[role].accessToken;
    expect((await get('/active', token('CUSTOMER'))).status).toBe(200);
    expect((await get('/active', token('RIDER'))).status).toBe(403);

    await setStatus('RIDER', 'ACTIVE');
    expect((await get('/active', token('RIDER'))).status).toBe(200);
    await setStatus('CUSTOMER', 'SUSPENDED');
    expect((await get('/active', token('CUSTOMER'))).status).toBe(403);

    await database.query("UPDATE users SET role = 'CUSTOMER' WHERE email = ?", [accounts.RIDER.email]);
    expect((await get('/active', token('RIDER'))).status).toBe(401);
    await database.query('DELETE FROM users WHERE email = ?', [accounts.RESTAURANT.email]);
    expect((await get('/active', token('RESTAURANT'))).status).toBe(401);
  });
});

describe('JWT expiration', () => {
  it('stops accepting a token issued by login once its lifetime has passed', async () => {
    const original = process.env.JWT_EXPIRES_IN_SECONDS;
    process.env.JWT_EXPIRES_IN_SECONDS = '2';
    let short;
    jest.isolateModules(() => {
      const isolated = express.Router();
      isolated.use(require('../../src/routes'));
      isolated.get('/private', require('../../src/middleware/authenticate'), (req, res) =>
        res.json(req.user)
      );
      short = {
        app: require('../../src/config/express')(
          { ...require('../../src/config/env'), rateLimit: undefined },
          { routes: isolated }
        ),
        database: require('../../src/database/pool'),
      };
    });
    process.env.JWT_EXPIRES_IN_SECONDS = original ?? '';

    const res = await request(short.app)
      .post('/api/auth/login')
      .send({ email: accounts.ADMIN.email, password: accounts.ADMIN.password });
    const { accessToken, expiresIn } = res.body.data;
    const call = () =>
      request(short.app).get('/api/private').set('Authorization', `Bearer ${accessToken}`);

    expect(expiresIn).toBe(2);
    expect((await call()).status).toBe(200);
    await new Promise((resolve) => setTimeout(resolve, 2100));
    expect((await call()).status).toBe(401);
    await short.database.close();
  });
});

describe('password security', () => {
  it('stores only salted bcrypt hashes', async () => {
    const rows = await database.query('SELECT email, password_hash AS hash FROM users');

    expect(rows.length).toBeGreaterThan(0);
    for (const { email, hash } of rows) {
      const account = Object.values(accounts).find((a) => a.email === email);
      expect(bcrypt.getRounds(hash)).toBe(env.bcryptRounds);
      expect(hash).not.toContain(account.password);
      expect(await bcrypt.compare(account.password, hash)).toBe(true);
    }
    expect(new Set(rows.map((r) => r.hash)).size).toBe(rows.length);
  });

  it('refuses unsafe passwords at registration', async () => {
    for (const password of ['abcdefgh\u0000abcdefgh', 'short', 'x'.repeat(73)]) {
      const res = await register({
        ...accounts.CUSTOMER, email: 'new@example.test', phone: '+919800000099', password,
      });
      expect(res.status).toBe(400);
      expect(res.text).not.toContain(password.slice(0, 8));
    }
  });

  it('keeps passwords, hashes and tokens out of logs and error responses', async () => {
    const errors = jest.spyOn(console, 'error').mockImplementation(() => {});
    const secret = accounts.ADMIN.password;
    const broken = await request(app)
      .post('/api/auth/login')
      .set('Content-Type', 'application/json')
      .send(`{"password":"${secret}",`);
    const injected = await login({ email: accounts.ADMIN.email, password: "' OR '1'='1" });

    expect(broken.status).toBe(400);
    expect(broken.text).not.toContain(secret);
    expect(injected.status).toBe(401);

    const everything = [...logs, ...errors.mock.calls.flat()].join(' ');
    expect(logs.length).toBeGreaterThan(10);
    for (const account of Object.values(accounts)) expect(everything).not.toContain(account.password);
    expect(everything).not.toContain('$2b$');
    expect(everything).not.toContain(sessions.ADMIN.accessToken);
    errors.mockRestore();
  });
});
