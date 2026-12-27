// Unit tests for the safety guards in the test helpers.
const { assertTestDatabase, dropTestDatabase } = require('./helpers/db');
const { deleteByPrefix } = require('./helpers/redis');

it.each(['tomato_live', 'tomato_test_live', '_testx', '', 'a`b_test'])(
  'refuses to modify database "%s"',
  async (database) => {
    expect(() => assertTestDatabase(database)).toThrow('Refusing');
    await expect(dropTestDatabase({ database })).rejects.toThrow('Refusing');
  }
);

it('refuses to delete Redis keys outside the test namespace', async () => {
  await expect(deleteByPrefix({}, 'tomato:')).rejects.toThrow('Refusing');
  await expect(deleteByPrefix({}, '')).rejects.toThrow('Refusing');
});

it('runs unit tests against closed ports', () => {
  expect(process.env.DATABASE_PORT).toBe('1');
  expect(process.env.REDIS_URL).toBe('redis://127.0.0.1:1');
});
