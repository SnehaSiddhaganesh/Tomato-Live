const fs = require('fs');

// Options shared by the pool and by one-off connections.
const connectionOptions = (config) => ({
  host: config.host,
  port: config.port,
  user: config.user,
  password: config.password,
  connectTimeout: config.connectTimeoutMs,
  charset: 'utf8mb4_unicode_ci',
  timezone: 'Z',
  multipleStatements: false,
  supportBigNumbers: true,
  // MySQL 8 caching_sha2_password without TLS needs the server's public key.
  allowPublicKeyRetrieval: Boolean(config.allowPublicKeyRetrieval),
  ...(config.serverPublicKeyPath && {
    serverPublicKey: fs.readFileSync(config.serverPublicKeyPath, 'utf8'),
  }),
  ...(config.ssl && {
    ssl: {
      rejectUnauthorized: true,
      verifyIdentity: true,
      ...(config.sslCaPath && { ca: fs.readFileSync(config.sslCaPath, 'utf8') }),
    },
  }),
});

const poolOptions = (config) => ({
  ...connectionOptions(config),
  database: config.database,
  connectionLimit: config.connectionLimit,
  maxIdle: config.connectionLimit,
  idleTimeout: 60000,
  waitForConnections: true,
  queueLimit: config.queueLimit,
  enableKeepAlive: true,
  keepAliveInitialDelay: 10000,
});

module.exports = { connectionOptions, poolOptions };
