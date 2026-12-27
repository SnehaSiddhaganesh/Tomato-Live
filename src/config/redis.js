const fs = require('fs');
const net = require('net');

// Options common to every connection.
const baseOptions = (config) => ({
  host: config.host,
  port: config.port,
  db: config.db,
  family: 0,
  ...(config.username && { username: config.username }),
  ...(config.password && { password: config.password }),
  ...(config.tls && {
    tls: {
      ...(config.tlsCaPath ? { ca: fs.readFileSync(config.tlsCaPath, 'utf8') } : {}),
      ...(!net.isIP(config.host) ? { servername: config.host } : {}),
    },
  }),
  connectTimeout: config.connectTimeoutMs,
  retryStrategy: (attempt) => Math.min(attempt * 200, 5000),
  // After a failover to a read-only replica, reconnect to find the primary.
  reconnectOnError: (err) => err.message.startsWith('READONLY'),
});

const PROFILES = {
  // Cache, GEO and locks: fail fast, and never replay a command after a reconnect,
  // because a caller that already saw an error must not get a late write or lock.
  shared: (config) => ({
    enableOfflineQueue: false,
    autoResendUnfulfilledCommands: false,
    maxRetriesPerRequest: 1,
    commandTimeout: config.commandTimeoutMs,
  }),
  // BullMQ Queue: report an outage to the caller.
  producer: () => ({ enableOfflineQueue: false, maxRetriesPerRequest: 1 }),
  // BullMQ Worker: required by BullMQ; blocking commands must not time out.
  worker: () => ({ maxRetriesPerRequest: null }),
};

const connectionOptions = (config, profile) => ({
  ...baseOptions(config),
  ...PROFILES[profile](config),
  connectionName: `tomato-live:${profile}`,
});

module.exports = { connectionOptions };
