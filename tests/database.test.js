// Needs no MySQL server: covers configuration and failure handling.
const { spawn } = require('child_process');
const net = require('net');
const path = require('path');
const { createDatabase } = require('../src/database/pool');
const initializeDatabase = require('../src/database/init');
const { poolOptions } = require('../src/config/database');
const { stopChild } = require('./helpers/process');

const config = {
  host: '127.0.0.1',
  port: 1,
  user: 'nobody',
  password: '',
  database: 'tomato_live',
  connectionLimit: 2,
  queueLimit: 5,
  connectTimeoutMs: 1000,
  ssl: false,
};

const listen = (onConnection) =>
  new Promise((resolve) => {
    const server = net.createServer(onConnection).listen(0, () => resolve(server));
  });

describe('database configuration', () => {
  it('builds bounded, safe pool options', () => {
    expect(poolOptions(config)).toMatchObject({
      connectionLimit: 2,
      queueLimit: 5,
      connectTimeout: 1000,
      multipleStatements: false,
      timezone: 'Z',
    });
    expect(poolOptions(config).ssl).toBeUndefined();
    expect(poolOptions(config).allowPublicKeyRetrieval).toBe(false);
    expect(poolOptions({ ...config, ssl: true }).ssl).toEqual({
      rejectUnauthorized: true,
      verifyIdentity: true,
    });
  });
});

describe('unavailable database', () => {
  it('reports unhealthy without throwing', async () => {
    const database = createDatabase(config);
    expect(await database.checkHealth()).toMatchObject({ ok: false, code: 'ECONNREFUSED' });
    await expect(database.query('SELECT ?', [1])).rejects.toMatchObject({ code: 'ECONNREFUSED' });
    await database.close();
  });

  it('times out when the server never answers', async () => {
    const sockets = [];
    const silent = await listen((socket) => sockets.push(socket));
    const database = createDatabase({ ...config, port: silent.address().port });

    expect(await database.checkHealth({ timeoutMs: 200 })).toMatchObject({
      ok: false,
      code: 'HEALTH_TIMEOUT',
    });

    // The connection attempt is still pending: close() must still resolve.
    await expect(database.close()).resolves.toBeUndefined();
    sockets.forEach((socket) => socket.destroy());
    await new Promise((resolve) => silent.close(resolve));
  });

  it('closes safely twice and refuses later queries', async () => {
    const database = createDatabase(config);
    await database.close();
    await database.close();
    await expect(database.query('SELECT 1')).rejects.toThrow('pool is closed');
  });

  it('rejects an unsafe database name before connecting', async () => {
    await expect(
      initializeDatabase({ ...config, database: 'x`; DROP DATABASE mysql' })
    ).rejects.toThrow('only letters');
  });

  it('does not stop the server from serving requests', async () => {
    const probe = await listen();
    const { port } = probe.address();
    await new Promise((resolve) => probe.close(resolve));

    const child = spawn(process.execPath, ['server.js'], {
      cwd: path.join(__dirname, '..'),
      env: { ...process.env, PORT: String(port), DATABASE_PORT: '1', DATABASE_HOST: '127.0.0.1' },
      stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
    });
    await new Promise((resolve) => {
      child.stderr.on('data', (data) => String(data).includes('MySQL unavailable') && resolve());
    });

    const res = await fetch(`http://127.0.0.1:${port}/api/health`);
    expect(res.status).toBe(200);

    expect((await stopChild(child, 'SIGTERM')).code).toBe(0);
  });
});
