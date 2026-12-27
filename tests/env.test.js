const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const dotenv = require('dotenv');
const { parseEnv, EnvValidationError } = require('../src/config/schema');

const root = path.join(__dirname, '..');
const valid = {
  DATABASE_HOST: 'db',
  DATABASE_USER: 'app',
  DATABASE_PASSWORD: 'db-pass',
  DATABASE_NAME: 'tomato_live',
  REDIS_URL: 'redis://:r%40dis@cache:6380/2',
  JWT_SECRET: 'j'.repeat(32),
  WEBHOOK_SECRET: 'w'.repeat(16),
};
const REQUIRED = Object.keys(valid);

const errorFor = (overrides) => {
  try {
    parseEnv({ ...valid, ...overrides });
  } catch (err) {
    expect(err).toBeInstanceOf(EnvValidationError);
    return err.message;
  }
  throw new Error('Expected validation to fail');
};

describe('valid environment', () => {
  it('applies defaults and parses the Redis URL', () => {
    expect(parseEnv(valid)).toMatchObject({
      nodeEnv: 'development',
      port: 3000,
      corsOrigins: [],
      evalEnabled: false,
      mysql: { port: 3306, password: 'db-pass', database: 'tomato_live' },
      redis: expect.objectContaining({
        host: 'cache',
        port: 6380,
        password: 'r@dis',
        db: 2,
        tls: false,
        healthTimeoutMs: 30000,
        connectTimeoutMs: 10000,
      }),
    });
  });

  it('accepts TLS Redis, origins and evaluation with a key', () => {
    const env = parseEnv({
      ...valid,
      REDIS_URL: 'rediss://user:pw@cache',
      CORS_ORIGIN: 'http://localhost:5173/, https://app.example',
      EVAL_ENABLED: 'true',
      OPENAI_API_KEY: 'test-key',
    });
    expect(env.redis).toMatchObject({ tls: true, port: 6379, username: 'user', db: 0 });
    expect(env.corsOrigins).toEqual(['http://localhost:5173', 'https://app.example']);
    expect(env.evalEnabled).toBe(true);
  });

  it('preserves Upstash-style rediss credentials and database settings', () => {
    const env = parseEnv({
      ...valid,
      REDIS_URL: 'rediss://default:p%23ss@cache-upstash.example:6380/4',
    });
    expect(env.redis).toMatchObject({
      host: 'cache-upstash.example',
      port: 6380,
      username: 'default',
      password: 'p#ss',
      db: 4,
      tls: true,
    });
  });
});

describe('missing values', () => {
  it.each(REQUIRED)('requires %s, treating blank as missing', (name) => {
    expect(errorFor({ [name]: undefined })).toContain(`${name}: is required`);
    expect(errorFor({ [name]: '   ' })).toContain(`${name}: is required`);
  });

  it('lists every problem at once', () => {
    expect(() => parseEnv({})).toThrow(new RegExp(REQUIRED.join('[\\s\\S]*')));
  });

  it('allows evaluation mode without an OpenAI provider key', () => {
    const env = parseEnv({ ...valid, EVAL_ENABLED: 'true' });
    expect(env.evalEnabled).toBe(true);
    expect(env.openaiApiKey).toBe('');
  });
});

describe('invalid values', () => {
  it.each([
    ['NODE_ENV', 'staging'],
    ['PORT', 'abc'],
    ['PORT', '0'],
    ['PORT', '70000'],
    ['DATABASE_PORT', '3.5'],
    ['DATABASE_NAME', 'bad-name;'],
    ['DATABASE_PASSWORD', '<database-password>'],
    ['REDIS_URL', 'http://cache'],
    ['REDIS_URL', 'cache:6379'],
    ['REDIS_URL', 'redis://cache/abc'],
    ['REDIS_URL', 'redis://:<redis-password>@cache'],
    ['REDIS_HEALTH_TIMEOUT_MS', '5000'],
    ['JWT_SECRET', 'too-short'],
    ['WEBHOOK_SECRET', 'short'],
    ['WEBHOOK_SECRET', 'j'.repeat(32)],
    ['CORS_ORIGIN', 'localhost:5173'],
    ['CORS_ORIGIN', 'https://app.example/path'],
    ['EVAL_ENABLED', 'yes'],
    ['OPENAI_API_KEY', '<openai-api-key>'],
    ['BODY_LIMIT', 'huge'],
    ['MYSQL_SSL', '1'],
    ['BCRYPT_ROUNDS', '4'],
    ['BCRYPT_ROUNDS', '31'],
  ])('rejects %s=%s', (name, value) => {
    expect(errorFor({ [name]: value })).toContain(`${name}:`);
  });

  it.each([
    ['MYSQL_PORT', 'DATABASE_PORT'],
    ['CORS_ORIGINS', 'CORS_ORIGIN'],
  ])('reports the old name %s', (oldName, newName) => {
    expect(errorFor({ [oldName]: '1' })).toContain(`${oldName}: renamed to ${newName}`);
  });
});

describe('secrets', () => {
  const leaky = {
    DATABASE_PASSWORD: '<leak-db>',
    REDIS_URL: 'redis://:leak-redis@[bad',
    JWT_SECRET: 'leak-jwt',
    WEBHOOK_SECRET: 'leak-hook',
    OPENAI_API_KEY: '<leak-openai>',
    NODE_ENV: 'leak-env',
    PORT: 'leak-port',
  };

  it('never appear in error messages', () => {
    expect(errorFor(leaky)).not.toContain('leak');
  });

  it('stop the server with names only, without a stack trace', () => {
    const child = spawnSync(process.execPath, ['server.js'], {
      cwd: root,
      env: { ...process.env, ...leaky },
      encoding: 'utf8',
      timeout: 5000,
    });
    const output = child.stdout + child.stderr;

    expect(child.status).toBe(1);
    expect(output).toContain('JWT_SECRET: must be at least 32 characters');
    expect(output).not.toContain('leak');
    expect(output).not.toMatch(/\n\s+at /);
  });
});

describe('.env.example', () => {
  const example = dotenv.parse(fs.readFileSync(path.join(root, '.env.example')));

  it('holds no usable secret', () => {
    for (const name of ['DATABASE_PASSWORD', 'JWT_SECRET', 'WEBHOOK_SECRET', 'MYSQL_ROOT_PASSWORD', 'REDIS_PASSWORD']) {
      expect(example[name]).toMatch(/^<.+>$/);
    }
    expect(example.OPENAI_API_KEY).toBe('');
    expect(example.REDIS_URL).toContain('<redis-password>');
  });

  it('fails validation until filled in, and passes once filled', () => {
    expect(() => parseEnv(example)).toThrow(EnvValidationError);
    expect(() => parseEnv({ ...example, ...valid })).not.toThrow();
  });
});
