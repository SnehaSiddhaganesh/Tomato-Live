const { rateLimit, MemoryStore } = require('express-rate-limit');
const { RateLimitError, ServiceUnavailableError } = require('../utils/errors');

// Count and set the expiry in one atomic step.
const INCREMENT = `
local hits = redis.call('INCR', KEYS[1])
local ttl = redis.call('PTTL', KEYS[1])
if ttl < 0 then
  redis.call('PEXPIRE', KEYS[1], ARGV[1])
  ttl = tonumber(ARGV[1])
end
return {hits, ttl}`;
const DECREMENT = `if redis.call('EXISTS', KEYS[1]) == 1 then redis.call('DECR', KEYS[1]) end`;

// Counters shared by every server instance. Connects only when first used.
const redisStore = (redis, name, windowMs) => {
  const prefix = `${redis.key('ratelimit', name)}:`;
  const run = async (command) => {
    try {
      return await command(redis.getClient());
    } catch {
      throw new ServiceUnavailableError();
    }
  };
  return {
    prefix,
    localKeys: false,
    async increment(key) {
      const [hits, ttl] = await run((client) => client.eval(INCREMENT, 1, prefix + key, windowMs));
      return { totalHits: hits, resetTime: new Date(Date.now() + ttl) };
    },
    async decrement(key) {
      await run((client) => client.eval(DECREMENT, 1, prefix + key));
    },
    async resetKey(key) {
      await run((client) => client.del(prefix + key));
    },
  };
};

// failOpen: whether requests are let through when the counter store is unavailable.
const createLimiter = ({ name, max, windowMs, store, redis, failOpen, skip }) =>
  rateLimit({
    windowMs,
    limit: max,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    identifier: name,
    requestPropertyName: `rateLimit_${name}`,
    store: store === 'redis' ? redisStore(redis, name, windowMs) : new MemoryStore(),
    passOnStoreError: failOpen,
    ...(skip && { skip }),
    handler: (req, res, next) => next(new RateLimitError('Too many requests, try again later')),
  });

module.exports = createLimiter;
