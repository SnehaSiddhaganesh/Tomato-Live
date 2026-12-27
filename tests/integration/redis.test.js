// Needs Redis via REDIS_URL. The disconnect tests also need `redis-server` on PATH.
const { spawn } = require('child_process');
const net = require('net');
const { Queue, Worker, QueueEvents } = require('bullmq');
const env = require('../../src/config/env');
const { createRedisManager } = require('../../src/database/redis');

const quiet = { log() {}, warn() {}, error() {} };
const config = { ...env.redis, keyPrefix: `${env.redis.keyPrefix}:ops` };
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const until = async (check, timeoutMs = 8000) => {
  const deadline = Date.now() + timeoutMs;
  while (!(await check())) {
    if (Date.now() > deadline) throw new Error('Condition not met in time');
    await sleep(100);
  }
};

describe('Redis operations', () => {
  const redis = createRedisManager(config, { logger: quiet });
  const keys = ['geo', 'cache', 'lock'].map((name) => redis.key(name));

  beforeAll(async () => {
    expect(await redis.checkHealth()).toMatchObject({ ok: true });
  });

  afterAll(async () => {
    await redis.getClient().del(...keys);
    await redis.close();
  });

  it('stores and searches GEO locations', async () => {
    const client = redis.getClient();
    await client.geoadd(keys[0], 74.7496, 19.0948, 'near', 73.8567, 18.5204, 'far');
    const found = await client.geosearch(
      keys[0], 'FROMLONLAT', 74.75, 19.095, 'BYRADIUS', 5, 'km', 'ASC'
    );
    expect(found).toEqual(['near']);
  });

  it('caches with expiry and supports set-if-absent with expiry', async () => {
    const client = redis.getClient();
    await client.set(keys[1], 'value', 'EX', 60);
    expect(await client.get(keys[1])).toBe('value');
    expect(await client.ttl(keys[1])).toBeGreaterThan(0);
    expect(await client.set(keys[2], 'a', 'PX', 5000, 'NX')).toBe('OK');
    expect(await client.set(keys[2], 'b', 'PX', 5000, 'NX')).toBeNull();
  });

  it('runs a BullMQ job from producer to worker', async () => {
    const options = { prefix: redis.queuePrefix };
    const queue = new Queue('probe', { ...options, connection: redis.createBullConnection('producer') });
    const events = new QueueEvents('probe', { ...options, connection: redis.createBullConnection('worker') });
    await events.waitUntilReady();
    const worker = new Worker('probe', async (job) => job.data.n * 2, {
      ...options,
      connection: redis.createBullConnection('worker'),
    });

    const job = await queue.add('double', { n: 21 });
    expect(await job.waitUntilFinished(events, 5000)).toBe(42);

    await worker.close();
    await events.close();
    await queue.obliterate({ force: true });
    await queue.close();
  });

  it('reconnects after the server drops the connection', async () => {
    const client = redis.getClient();
    const id = await client.client('ID');
    const admin = createRedisManager(config, { logger: quiet });
    await admin.checkHealth();
    await admin.getClient().client('KILL', 'ID', id);
    await until(async () => client.status !== 'ready');
    await until(async () => (await redis.checkHealth()).ok);
    expect(await client.client('ID')).not.toBe(id);
    await admin.close();
  });
});

describe('Redis server stop, restart and authentication', () => {
  let port;
  let server;

  const start = async (extra = []) => {
    server = spawn('redis-server', ['--port', String(port), '--save', '', '--appendonly', 'no', ...extra]);
    await new Promise((resolve, reject) => {
      server.on('error', reject);
      server.stdout.on('data', (data) => String(data).includes('Ready to accept') && resolve());
    });
  };

  const stop = () =>
    new Promise((resolve) => {
      if (!server || server.exitCode !== null) return resolve();
      server.on('exit', resolve);
      return server.kill('SIGTERM');
    });

  beforeAll(async () => {
    const probe = net.createServer();
    await new Promise((resolve) => probe.listen(0, resolve));
    ({ port } = probe.address());
    await new Promise((resolve) => probe.close(resolve));
  });

  afterEach(stop);

  const local = (extra = {}) => ({
    ...config, host: '127.0.0.1', port, db: 0, username: '', password: '', tls: false, ...extra,
  });

  it('goes unhealthy when stopped, recovers on restart and never replays failed writes', async () => {
    await start();
    const redis = createRedisManager(local(), { logger: quiet });
    expect(await redis.checkHealth()).toMatchObject({ ok: true });

    await stop();
    await until(async () => redis.getClient().status !== 'ready');
    expect(await redis.checkHealth({ timeoutMs: 500 })).toMatchObject({ ok: false });
    await expect(redis.getClient().set('lost', '1')).rejects.toThrow();

    await start();
    await until(async () => (await redis.checkHealth()).ok);
    expect(await redis.getClient().get('lost')).toBeNull();
    await redis.close();
  });

  it('closes cleanly while the server is gone', async () => {
    await start();
    const redis = createRedisManager(local(), { logger: quiet });
    await redis.checkHealth();
    const worker = redis.createBullConnection('worker');
    await stop();
    await until(async () => worker.status !== 'ready');
    await expect(redis.close()).resolves.toBeUndefined();
  });

  it('authenticates and reports a wrong password', async () => {
    await start(['--requirepass', 'test-only-pass']);
    const right = createRedisManager(local({ password: 'test-only-pass' }), { logger: quiet });
    const wrong = createRedisManager(local({ password: 'wrong' }), { logger: quiet });

    expect(await right.checkHealth()).toMatchObject({ ok: true });
    const health = await wrong.checkHealth();
    expect(health.ok).toBe(false);
    expect(health.message).toMatch(/WRONGPASS/);

    await right.close();
    await wrong.close();
  });
});
