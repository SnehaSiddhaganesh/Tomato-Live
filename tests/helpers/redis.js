const Redis = require('ioredis');
const { connectionOptions } = require('../../src/config/redis');

// A plain client for test setup and assertions. Call connect() before use.
const createTestRedis = (config) => {
  const client = new Redis({
    ...connectionOptions(config, 'shared'),
    lazyConnect: true,
    retryStrategy: () => null,
  });
  client.on('error', () => {});
  return client;
};

// Deletes only keys under the prefix. FLUSHDB is never used.
const deleteByPrefix = async (client, prefix) => {
  if (!prefix.startsWith('tomato-test:')) {
    throw new Error('Refusing to delete keys outside the tomato-test: namespace');
  }
  let cursor = '0';
  let removed = 0;
  do {
    const [next, keys] = await client.scan(cursor, 'MATCH', `${prefix}*`, 'COUNT', 200);
    cursor = next;
    if (keys.length > 0) removed += await client.unlink(...keys);
  } while (cursor !== '0');
  return removed;
};

module.exports = { createTestRedis, deleteByPrefix };
