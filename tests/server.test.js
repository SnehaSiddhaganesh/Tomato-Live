const { spawn } = require('child_process');
const http = require('http');
const net = require('net');
const path = require('path');
const createShutdown = require('../src/utils/gracefulShutdown');
const { stopChild } = require('./helpers/process');

const quiet = { log: () => {}, error: () => {} };

const freePort = () =>
  new Promise((resolve) => {
    const probe = net.createServer().listen(0, () => {
      const { port } = probe.address();
      probe.close(() => resolve(port));
    });
  });

const listen = (handler) =>
  new Promise((resolve) => {
    const server = http.createServer(handler).listen(0, () => resolve(server));
  });

const get = (server, agent) =>
  new Promise((resolve, reject) => {
    http
      .get({ port: server.address().port, agent }, (res) => {
        res.resume();
        res.on('end', () => resolve(res.statusCode));
      })
      .on('error', reject);
  });

describe('graceful shutdown', () => {
  it('finishes an in-flight keep-alive request, then runs cleanup and exits 0', async () => {
    let received;
    const arrived = new Promise((resolve) => (received = resolve));
    const server = await listen((req, res) => {
      received();
      setTimeout(() => res.end('ok'), 200);
    });
    const agent = new http.Agent({ keepAlive: true });
    const cleanup = jest.fn();
    let done;
    const exited = new Promise((resolve) => (done = resolve));
    const shutdown = createShutdown({
      server, timeoutMs: 3000, cleanup: [cleanup], exit: done, logger: quiet,
    });

    const response = get(server, agent);
    await arrived;
    shutdown('SIGTERM');
    shutdown('SIGTERM');

    expect(await response).toBe(200);
    expect(await exited).toBe(0);
    expect(cleanup).toHaveBeenCalledTimes(1);
    agent.destroy();
  });

  it('forces exit 1 when a request never finishes', async () => {
    let received;
    const arrived = new Promise((resolve) => (received = resolve));
    const server = await listen(() => received());
    let done;
    const exited = new Promise((resolve) => (done = resolve));
    const shutdown = createShutdown({ server, timeoutMs: 200, exit: done, logger: quiet });

    const response = get(server, false).catch((err) => err.code);
    await arrived;
    shutdown('SIGTERM');

    expect(await exited).toBe(1);
    expect(await response).toBe('ECONNRESET');
  });
});

describe('server.js process', () => {
  const start = async () => {
    const port = await freePort();
    const child = spawn(process.execPath, ['server.js'], {
      cwd: path.join(__dirname, '..'),
      env: { ...process.env, PORT: String(port), NODE_ENV: 'test' },
      stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
    });
    await new Promise((resolve, reject) => {
      child.stdout.on('data', (data) => String(data).includes('listening') && resolve());
      child.on('exit', (code) => reject(new Error(`server exited early: ${code}`)));
    });
    return { child, port };
  };

  const stop = (child, signal) => stopChild(child, signal);

  it('answers 400 to bytes that are not HTTP and keeps running', async () => {
    const { child, port } = await start();
    const reply = await new Promise((resolve, reject) => {
      let data = '';
      const socket = net.connect(port, '127.0.0.1', () => socket.write('NOT HTTP\r\n\r\n'));
      socket.on('data', (chunk) => (data += chunk));
      socket.on('end', () => resolve(data));
      socket.on('error', reject);
    });

    expect(reply).toMatch(/^HTTP\/1\.1 400/);
    expect(child.exitCode).toBeNull();
    expect((await stop(child, 'SIGTERM')).code).toBe(0);
  });

  it('exits 0 on SIGINT', async () => {
    const { child } = await start();
    expect((await stop(child, 'SIGINT')).code).toBe(0);
  });
});
