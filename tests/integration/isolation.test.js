const env = require('../../src/config/env');
const { createDatabase } = require('../../src/database/pool');
const { resetTestDatabase } = require('../helpers/db');
const { createTestRedis, deleteByPrefix } = require('../helpers/redis');

const database = createDatabase(env.mysql);
const redis = createTestRedis(env.redis);
const outside = `outside-tests:${process.env.TEST_RUN_ID}`;

beforeAll(() => redis.connect());
afterAll(async () => {
  await redis.del(outside);
  redis.disconnect();
  await database.close();
});

it('uses a separate database from development', async () => {
  const [row] = await database.query('SELECT DATABASE() AS name');
  expect(row.name).toBe(process.env.TEST_DATABASE_NAME);
  expect(row.name).not.toBe(process.env.TEST_SOURCE_DATABASE);
});

it('empties tables linked by foreign keys between tests', async () => {
  await database.query('CREATE TABLE probe_parent (id INT PRIMARY KEY)');
  await database.query(
    'CREATE TABLE probe_child (id INT PRIMARY KEY, parent INT, FOREIGN KEY (parent) REFERENCES probe_parent(id))'
  );
  await database.query('INSERT INTO probe_parent VALUES (1)');
  await database.query('INSERT INTO probe_child VALUES (1, 1)');

  await resetTestDatabase(env.mysql);

  const [row] = await database.query(
    'SELECT (SELECT COUNT(*) FROM probe_parent) + (SELECT COUNT(*) FROM probe_child) AS n'
  );
  expect(Number(row.n)).toBe(0);
  await database.query('DROP TABLE probe_child');
  await database.query('DROP TABLE probe_parent');
});

it('namespaces keys per run and deletes only its own', async () => {
  const prefix = `${env.redis.keyPrefix}:`;
  expect(prefix).toContain(process.env.TEST_RUN_ID);
  await redis.set(`${prefix}a`, '1');
  await redis.set(`${prefix}b`, '1');
  await redis.set(outside, 'keep', 'EX', 60);

  expect(await deleteByPrefix(redis, prefix)).toBe(2);
  expect(await redis.get(outside)).toBe('keep');
});
