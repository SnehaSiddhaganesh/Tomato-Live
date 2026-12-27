const Redis = require('ioredis');
const env = require('../config/env');
const { connectionOptions } = require('../config/redis');

const fail = (code, message) => Object.assign(new Error(message), { code });

// Resolves when ready; rejects on the next connection error or after timeoutMs.
const waitUntilReady = (client, timeoutMs) =>
  new Promise((resolve, reject) => {
    if (client.status === 'ready') return resolve();
    let timer;
    const finish = (err) => {
      clearTimeout(timer);
      client.off('ready', onReady).off('error', onError).off('end', onEnd);
      if (err) reject(err);
      else resolve();
    };
    const onReady = () => finish();
    const onEnd = () => finish(fail('REDIS_CLOSED', 'Redis connection closed'));
    const onError = (err) => {
      const text = `${err.code || ''} ${err.message || ''}`.toUpperCase();
      if (
        ['WRONGPASS', 'NOAUTH'].some((code) => text.includes(code)) ||
        ['ECONNREFUSED', 'ENOTFOUND', 'EHOSTUNREACH', 'CERT_', 'DEPTH_ZERO_SELF_SIGNED_CERT',
          'UNABLE_TO_VERIFY_LEAF_SIGNATURE', 'SELF_SIGNED_CERT_IN_CHAIN', 'CERT_HAS_EXPIRED',
          'ERR_TLS_CERT_ALTNAME_INVALID'].some((code) =>
          text.includes(code)
        )
      ) {
        finish(err);
      }
    };
    timer = setTimeout(() => finish(fail('HEALTH_TIMEOUT', 'Redis not ready in time')), timeoutMs);
    client.on('ready', onReady).on('error', onError).on('end', onEnd);
    return undefined;
  });

const withTimeout = (promise, timeoutMs) => {
  let timer;
  const timeout = new Promise((resolve, reject) => {
    timer = setTimeout(() => reject(fail('HEALTH_TIMEOUT', 'Redis did not reply in time')), timeoutMs);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
};

// Connections are opened on first use, so importing this file opens none.
const createRedisManager = (config, { logger = console } = {}) => {
  const clients = new Set();
  let shared = null;
  let closed = false;

  const attachEvents = (client, name) => {
    let wasReady = false;
    let lastError = null;
    client.on('ready', () => {
      wasReady = true;
      lastError = null;
      logger.log(`Redis ${name} connection ready`);
    });
    // Without an error listener, connection errors are not handled. Repeats are not logged.
    client.on('error', (err) => {
      const text = err.code || err.message;
      if (text !== lastError) logger.error(`Redis ${name} error: ${text}`);
      lastError = text;
    });
    client.on('close', () => {
      if (wasReady && !closed) logger.warn(`Redis ${name} connection lost, reconnecting`);
      wasReady = false;
    });
    client.on('end', () => clients.delete(client));
  };

  const open = (profile) => {
    if (closed) throw fail('REDIS_CLOSED', 'Redis manager is closed');
    const client = new Redis(connectionOptions(config, profile));
    clients.add(client);
    attachEvents(client, profile);
    return client;
  };

  // Shared connection for caching, GEO and locks. Do not run blocking commands on it.
  const getClient = () => {
    if (closed) throw fail('REDIS_CLOSED', 'Redis manager is closed');
    if (!shared) shared = open('shared');
    return shared;
  };

  // A dedicated connection for one BullMQ Queue ('producer') or Worker ('worker').
  const createBullConnection = (role) => {
    if (role !== 'producer' && role !== 'worker') {
      throw new Error("BullMQ role must be 'producer' or 'worker'");
    }
    return open(role);
  };

  // ioredis keyPrefix is not used because BullMQ rejects it.
  const key = (...parts) => [config.keyPrefix, ...parts].join(':');
  const queuePrefix = `${config.keyPrefix}:bull`;

  // Never throws.
  const checkHealth = async ({
    timeoutMs = config.healthTimeoutMs || Math.max(config.connectTimeoutMs * 2, 10000),
  } = {}) => {
    const startedAt = Date.now();
    try {
      const client = getClient();
      await waitUntilReady(client, timeoutMs);
      await withTimeout(client.ping(), timeoutMs);
      return { ok: true, latencyMs: Date.now() - startedAt };
    } catch (err) {
      return { ok: false, code: err.code || 'UNKNOWN', message: err.message };
    }
  };

  const closeClient = async (client) => {
    if (client.status === 'ready') {
      try {
        // QUIT lets pending replies arrive first.
        await withTimeout(client.quit(), config.commandTimeoutMs);
        return;
      } catch (err) {
        logger.warn(`Redis quit failed: ${err.message}`);
      }
    }
    // Not connected, or QUIT failed: drop the socket and stop reconnecting.
    client.disconnect();
  };

  // Safe to call more than once, or when nothing was opened.
  const close = async () => {
    closed = true;
    const active = [...clients];
    clients.clear();
    shared = null;
    await Promise.all(active.map(closeClient));
  };

  return { getClient, createBullConnection, key, queuePrefix, checkHealth, close };
};

module.exports = createRedisManager(env.redis);
module.exports.createRedisManager = createRedisManager;
