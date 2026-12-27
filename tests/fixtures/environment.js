// Fake values for tests only. None of these is a real secret.
const secrets = {
  JWT_SECRET: 'test-only-jwt-secret-not-for-real-use',
  WEBHOOK_SECRET: 'test-only-webhook-secret',
};

// Unit tests use closed ports, so they cannot touch a real MySQL or Redis.
const unitEnv = {
  ...secrets,
  NODE_ENV: 'test',
  DATABASE_HOST: '127.0.0.1',
  DATABASE_PORT: '1',
  DATABASE_USER: 'tomato',
  DATABASE_PASSWORD: 'test-only-pass',
  DATABASE_NAME: 'tomato_live_test',
  REDIS_URL: 'redis://127.0.0.1:1',
  RATE_LIMIT_STORE: 'memory',
};

// Integration defaults, replaced by the shell, .env.test or .env.
const integrationDefaults = {
  ...secrets,
  DATABASE_HOST: '127.0.0.1',
  DATABASE_USER: 'tomato',
  DATABASE_PASSWORD: 'test-only-pass',
  DATABASE_NAME: 'tomato_live',
  REDIS_URL: 'redis://127.0.0.1:6379',
  MYSQL_ALLOW_PUBLIC_KEY_RETRIEVAL: 'true',
  BCRYPT_ROUNDS: '10',
};

module.exports = { unitEnv, integrationDefaults };
