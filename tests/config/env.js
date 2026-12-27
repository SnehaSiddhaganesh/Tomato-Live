const fs = require('fs');
const path = require('path');
const dotenv = require('dotenv');
const { KEYS } = require('../../src/config/schema');
const { unitEnv, integrationDefaults } = require('../fixtures/environment');

const root = path.join(__dirname, '../..');
const readFile = (name) => {
  const file = path.join(root, name);
  return fs.existsSync(file) ? dotenv.parse(fs.readFileSync(file)) : {};
};

// Hermetic: every variable is set (blank means unset), so dotenv cannot add values from .env.
const applyUnitEnv = () => {
  for (const key of KEYS) process.env[key] = unitEnv[key] ?? '';
};

// Priority: shell, .env.test, .env, defaults. Then forced onto isolated resources.
// Safe to call repeatedly: global setup runs it first and workers inherit the result.
const applyIntegrationEnv = () => {
  const source = {
    ...integrationDefaults,
    ...readFile('.env'),
    ...readFile('.env.test'),
    ...process.env,
  };
  const developmentName = source.TEST_SOURCE_DATABASE || source.DATABASE_NAME;
  const testName = source.TEST_DATABASE_NAME || `${developmentName}_test`;
  if (!testName.endsWith('_test') || testName === developmentName) {
    throw new Error('TEST_DATABASE_NAME must end with _test and differ from DATABASE_NAME');
  }

  let redisUrl = source.TEST_REDIS_URL;
  if (!redisUrl) {
    const url = new URL(source.REDIS_URL);
    url.pathname = '/15';
    redisUrl = url.toString();
  }
  const runId = source.TEST_RUN_ID || `${Date.now().toString(36)}-${process.pid}`;

  for (const key of KEYS) {
    if (source[key] !== undefined) process.env[key] = source[key];
  }
  Object.assign(process.env, {
    TEST_SOURCE_DATABASE: developmentName,
    TEST_DATABASE_NAME: testName,
    TEST_REDIS_URL: redisUrl,
    TEST_RUN_ID: runId,
    NODE_ENV: 'test',
    DATABASE_NAME: testName,
    REDIS_URL: redisUrl,
    REDIS_KEY_PREFIX: `tomato-test:${runId}:${process.env.JEST_WORKER_ID || 0}`,
    RATE_LIMIT_STORE: 'memory',
  });
};

module.exports = { applyUnitEnv, applyIntegrationEnv };
