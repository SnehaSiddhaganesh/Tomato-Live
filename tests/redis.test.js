// Needs no Redis server: covers configuration and failure handling.
const { execFileSync } = require('child_process');
const net = require('net');
const path = require('path');
const { createRedisManager } = require('../src/database/redis');
const { connectionOptions } = require('../src/config/redis');

const config = {
  host: '127.0.0.1',
  port: 1,
  db: 0,
  username: '',
  password: '',
  tls: false,
  connectTimeoutMs: 1000,
  commandTimeoutMs: 1000,
  keyPrefix: 'test',
};
const makeLogger = () => ({ log: jest.fn(), warn: jest.fn(), error: jest.fn() });

describe('redis configuration', () => {
  it('gives each use its own safe settings', () => {
    expect(connectionOptions(config, 'shared')).toMatchObject({
      enableOfflineQueue: false,
      autoResendUnfulfilledCommands: false,
      maxRetriesPerRequest: 1,
      commandTimeout: 1000,
      family: 0,
    });
    expect(connectionOptions(config, 'worker').maxRetriesPerRequest).toBeNull();
    expect(connectionOptions(config, 'worker').commandTimeout).toBeUndefined();
    expect(connectionOptions(config, 'shared').tls).toBeUndefined();
    expect(connectionOptions({ ...config, tls: true }, 'shared').tls).toEqual({});
    expect(connectionOptions({
      ...config,
      host: 'upstash.example.com',
      tls: true,
    }, 'shared').tls).toEqual({ servername: 'upstash.example.com' });
  });

  it('namespaces keys and validates BullMQ roles', () => {
    const redis = createRedisManager(config);
    expect(redis.key('cache', 'menu', 7)).toBe('test:cache:menu:7');
    expect(redis.queuePrefix).toBe('test:bull');
    expect(() => redis.createBullConnection('other')).toThrow('producer');
  });
});

describe('unavailable Redis', () => {
  it('reports unhealthy, fails commands fast and logs an error once', async () => {
    const logger = makeLogger();
    const redis = createRedisManager(config, { logger });

    expect(await redis.checkHealth()).toMatchObject({ ok: false, code: 'ECONNREFUSED' });
    await expect(redis.getClient().set('a', '1')).rejects.toThrow();
    await new Promise((resolve) => setTimeout(resolve, 700));

    expect(logger.error).toHaveBeenCalledTimes(1);
    await redis.close();
  });

  it('times out when the server never answers', async () => {
    const sockets = [];
    const silent = net.createServer((socket) => sockets.push(socket));
    await new Promise((resolve) => silent.listen(0, resolve));
    const redis = createRedisManager(
      { ...config, port: silent.address().port },
      { logger: makeLogger() }
    );

    expect(await redis.checkHealth({ timeoutMs: 200 })).toMatchObject({
      ok: false,
      code: 'HEALTH_TIMEOUT',
    });
    await redis.close();
    sockets.forEach((socket) => socket.destroy());
    await new Promise((resolve) => silent.close(resolve));
  });

  it('stops reconnecting after close, so the process can exit', () => {
    const script = `
      const redis = require('./src/database/redis');
      redis.checkHealth()
        .then(() => new Promise((r) => setTimeout(r, 300)))
        .then(() => redis.close())
        .then(() => redis.close());
    `;
    expect(() =>
      execFileSync(process.execPath, ['-e', script], {
        cwd: path.join(__dirname, '..'),
        env: { ...process.env, REDIS_URL: 'redis://127.0.0.1:1' },
        stdio: 'ignore',
        timeout: 5000,
      })
    ).not.toThrow();
  });

  it('refuses new connections once closed', async () => {
    const redis = createRedisManager(config);
    await redis.close();
    expect(() => redis.getClient()).toThrow('closed');
    expect(await redis.checkHealth()).toMatchObject({ ok: false, code: 'REDIS_CLOSED' });
  });
});
