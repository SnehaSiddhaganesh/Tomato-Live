const { z } = require('zod');

// Every message below is fixed text. Never add the received value: it may be a secret.
const required = () => z.string({ error: 'is required' });
const isPlaceholder = (value) => /^<.*>$/.test(value);
const realValue = () =>
  required().refine((value) => !isPlaceholder(value), 'still holds the example placeholder');

const secret = (min) =>
  realValue().min(min, `must be at least ${min} characters`);

const integer = (fallback, max = Number.MAX_SAFE_INTEGER) => {
  const message = `must be a whole number from 1 to ${max}`;
  return z
    .string()
    .regex(/^\d+$/, message)
    .transform(Number)
    .refine((n) => n >= 1 && n <= max, message)
    .default(fallback);
};

const nonNegative = (fallback, max) => {
  const message = `must be a whole number from 0 to ${max}`;
  return z
    .string()
    .regex(/^\d+$/, message)
    .transform(Number)
    .refine((n) => n <= max, message)
    .default(fallback);
};

const flag = () =>
  z
    .enum(['true', 'false'], { error: "must be 'true' or 'false'" })
    .default('false')
    .transform((value) => value === 'true');

const toList = (value) =>
  value
    .split(',')
    .map((item) => item.trim().replace(/\/+$/, ''))
    .filter(Boolean);

const isOrigin = (value) => {
  if (value === '*') return true;
  try {
    const url = new URL(value);
    return ['http:', 'https:'].includes(url.protocol) && url.origin === value;
  } catch {
    return false;
  }
};

// Returns connection parts, or null. URL errors quote their input, so they are swallowed.
const parseRedisUrl = (value) => {
  try {
    const url = new URL(value);
    const db = url.pathname.replace(/^\//, '');
    if (!['redis:', 'rediss:'].includes(url.protocol) || !url.hostname) return null;
    if (!/^\d*$/.test(db) || url.search || url.hash) return null;
    return {
      host: url.hostname.replace(/^\[|\]$/g, ''),
      port: Number(url.port || 6379),
      username: decodeURIComponent(url.username),
      password: decodeURIComponent(url.password),
      db: Number(db),
      tls: url.protocol === 'rediss:',
    };
  } catch {
    return null;
  }
};

const schema = z.object({
  NODE_ENV: z
    .enum(['development', 'test', 'production'], {
      error: 'must be development, test or production',
    })
    .default('development'),
  PORT: integer(3000, 65535),

  DATABASE_HOST: realValue(),
  DATABASE_PORT: integer(3306, 65535),
  DATABASE_USER: realValue(),
  DATABASE_PASSWORD: realValue(),
  DATABASE_NAME: realValue().regex(
    /^[A-Za-z0-9_]{1,64}$/,
    'may contain only letters, digits and underscores (max 64)'
  ),

  REDIS_URL: required()
    .refine(
      (value) => !value.includes('<') && parseRedisUrl(value) !== null,
      'must be a redis:// or rediss:// URL without placeholders, e.g. redis://:password@host:6379/0'
    )
    .transform(parseRedisUrl),

  JWT_SECRET: secret(32),
  JWT_EXPIRES_IN_SECONDS: integer(3600, 86400),
  WEBHOOK_SECRET: secret(16),

  // Comma-separated. Empty blocks cross-origin access; * allows any.
  CORS_ORIGIN: z
    .string()
    .default('')
    .transform(toList)
    .refine((list) => list.every(isOrigin), 'must be * or comma-separated http(s) origins'),

  EVAL_ENABLED: flag(),
  OPENAI_API_KEY: realValue().optional(),
  SUPPORT_AI_PROVIDER: z.enum(['mock', 'openai']).default('mock'),
  SUPPORT_AI_MODEL: z.string().trim().min(1).max(100).default('gpt-4o-mini'),
  SUPPORT_AI_BASE_URL: z.string().trim().default('https://api.openai.com/v1'),

  BODY_LIMIT: z
    .string()
    .regex(/^\d+(b|kb|mb)?$/i, 'must be a size such as 100kb')
    .default('100kb'),
  SHUTDOWN_TIMEOUT_MS: integer(10000),
  BCRYPT_ROUNDS: integer(12, 15).refine((n) => n >= 10, 'must be a whole number from 10 to 15'),
  REQUEST_TIMEOUT_MS: integer(30000, 600000),
  // Number of reverse proxies in front of the app. 0 ignores X-Forwarded-For.
  TRUST_PROXY: nonNegative(0, 10),
  RATE_LIMIT_STORE: z
    .enum(['redis', 'memory'], { error: "must be 'redis' or 'memory'" })
    .default('redis'),
  RATE_LIMIT_API_MAX: integer(300),
  RATE_LIMIT_API_WINDOW_MS: integer(60000, 86400000),
  RATE_LIMIT_AUTH_MAX: integer(10),
  RATE_LIMIT_AUTH_WINDOW_MS: integer(900000, 86400000),
  MYSQL_CONNECTION_LIMIT: integer(10),
  MYSQL_QUEUE_LIMIT: integer(100),
  MYSQL_CONNECT_TIMEOUT_MS: integer(5000),
  MYSQL_SSL: flag(),
  MYSQL_SSL_CA: z.string().default(''),
  MYSQL_SERVER_PUBLIC_KEY: z.string().default(''),
  MYSQL_ALLOW_PUBLIC_KEY_RETRIEVAL: flag(),
  REDIS_TLS_CA: z.string().default(''),
  REDIS_CONNECT_TIMEOUT_MS: integer(10000),
  REDIS_HEALTH_TIMEOUT_MS: integer(30000).refine(
    (n) => n >= 10000 && n <= 600000,
    'must be from 10000 to 600000 milliseconds'
  ),
  REDIS_COMMAND_TIMEOUT_MS: integer(5000),
  REDIS_KEY_PREFIX: z.string().default('tomato'),
  DISPATCH_QUEUE_ATTEMPTS: integer(5, 20),
  DISPATCH_BACKOFF_MS: integer(1000, 3600000),
  RIDER_LOCATION_TTL_SECONDS: integer(60, 86400).refine((n) => n >= 5, 'must be at least 5 seconds'),
  RIDER_NEARBY_RADIUS_KM: integer(5, 1000).refine((n) => n >= 1, 'must be at least 1 km'),
  ETA_AVERAGE_SPEED_KPH: integer(30, 200).refine((n) => n >= 1, 'must be at least 1 km/h'),
  ETA_PREPARATION_SECONDS: integer(900, 3600).refine((n) => n >= 0, 'must be non-negative'),
});

const RENAMED = {
  MYSQL_HOST: 'DATABASE_HOST',
  MYSQL_PORT: 'DATABASE_PORT',
  MYSQL_USER: 'DATABASE_USER',
  MYSQL_PASSWORD: 'DATABASE_PASSWORD',
  MYSQL_DATABASE: 'DATABASE_NAME',
  REDIS_HOST: 'REDIS_URL',
  CORS_ORIGINS: 'CORS_ORIGIN',
};

class EnvValidationError extends Error {
  constructor(issues) {
    super(`Invalid environment configuration:\n${issues.map((i) => `  - ${i}`).join('\n')}`);
    this.name = 'EnvValidationError';
  }
}

const parseEnv = (source) => {
  // An empty value means "not set".
  const input = Object.fromEntries(
    Object.entries(source)
      .map(([name, value]) => [name, value?.trim() ? value : undefined])
      .filter(([, value]) => value !== undefined)
  );

  const result = schema.safeParse(input);
  const issues = result.success
    ? []
    : result.error.issues.map((issue) => `${issue.path[0]}: ${issue.message}`);

  for (const [oldName, newName] of Object.entries(RENAMED)) {
    if (input[oldName] && !input[newName]) issues.push(`${oldName}: renamed to ${newName}`);
  }
  // Rules that involve two variables.
  if (input.JWT_SECRET && input.JWT_SECRET === input.WEBHOOK_SECRET) {
    issues.push('WEBHOOK_SECRET: must differ from JWT_SECRET');
  }
  if (issues.length > 0) throw new EnvValidationError(issues);

  const env = result.data;
  return Object.freeze({
    nodeEnv: env.NODE_ENV,
    port: env.PORT,
    corsOrigins: env.CORS_ORIGIN,
    bodyLimit: env.BODY_LIMIT,
    shutdownTimeoutMs: env.SHUTDOWN_TIMEOUT_MS,
    bcryptRounds: env.BCRYPT_ROUNDS,
    requestTimeoutMs: env.REQUEST_TIMEOUT_MS,
    trustProxy: env.TRUST_PROXY,
    rateLimit: {
      store: env.RATE_LIMIT_STORE,
      api: { max: env.RATE_LIMIT_API_MAX, windowMs: env.RATE_LIMIT_API_WINDOW_MS },
      auth: { max: env.RATE_LIMIT_AUTH_MAX, windowMs: env.RATE_LIMIT_AUTH_WINDOW_MS },
    },
    jwtSecret: env.JWT_SECRET,
    jwtExpiresInSeconds: env.JWT_EXPIRES_IN_SECONDS,
    webhookSecret: env.WEBHOOK_SECRET,
    evalEnabled: env.EVAL_ENABLED,
    openaiApiKey: env.OPENAI_API_KEY || '',
    supportAi: {
      provider: env.SUPPORT_AI_PROVIDER,
      model: env.SUPPORT_AI_MODEL,
      baseUrl: env.SUPPORT_AI_BASE_URL,
    },
    mysql: {
      host: env.DATABASE_HOST,
      port: env.DATABASE_PORT,
      user: env.DATABASE_USER,
      password: env.DATABASE_PASSWORD,
      database: env.DATABASE_NAME,
      connectionLimit: env.MYSQL_CONNECTION_LIMIT,
      queueLimit: env.MYSQL_QUEUE_LIMIT,
      connectTimeoutMs: env.MYSQL_CONNECT_TIMEOUT_MS,
      ssl: env.MYSQL_SSL,
      sslCaPath: env.MYSQL_SSL_CA,
      serverPublicKeyPath: env.MYSQL_SERVER_PUBLIC_KEY,
      allowPublicKeyRetrieval: env.MYSQL_ALLOW_PUBLIC_KEY_RETRIEVAL,
    },
    redis: {
      ...env.REDIS_URL,
      tlsCaPath: env.REDIS_TLS_CA,
      connectTimeoutMs: env.REDIS_CONNECT_TIMEOUT_MS,
      healthTimeoutMs: env.REDIS_HEALTH_TIMEOUT_MS,
      commandTimeoutMs: env.REDIS_COMMAND_TIMEOUT_MS,
      keyPrefix: env.REDIS_KEY_PREFIX,
    },
    dispatchQueue: {
      attempts: env.DISPATCH_QUEUE_ATTEMPTS,
      backoffMs: env.DISPATCH_BACKOFF_MS,
    },
    riderLocationTtlSeconds: env.RIDER_LOCATION_TTL_SECONDS,
    riderNearbyRadiusKm: env.RIDER_NEARBY_RADIUS_KM,
    etaAverageSpeedKph: env.ETA_AVERAGE_SPEED_KPH,
    etaPreparationSeconds: env.ETA_PREPARATION_SECONDS,
  });
};

// Every variable name the application reads, including old names it reports.
const KEYS = [...Object.keys(schema.shape), ...Object.keys(RENAMED)];

module.exports = { parseEnv, EnvValidationError, KEYS };
