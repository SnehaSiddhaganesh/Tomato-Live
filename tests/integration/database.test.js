// Needs a running MySQL server configured through DATABASE_* variables. Creates no permanent tables.
const env = require('../../src/config/env');
const { createDatabase } = require('../../src/database/pool');
const initializeDatabase = require('../../src/database/init');

let database;

beforeAll(async () => {
  await initializeDatabase(env.mysql);
  // One connection, so the temporary table stays visible between queries.
  database = createDatabase({ ...env.mysql, connectionLimit: 1, queueLimit: 1 });
});

afterAll(() => database.close());

describe('MySQL integration', () => {
  it('connects and reports healthy', async () => {
    expect(await database.checkHealth()).toMatchObject({ ok: true });
  });

  it('initializes idempotently with utf8mb4', async () => {
    await initializeDatabase(env.mysql);
    const rows = await database.query(
      'SELECT DEFAULT_CHARACTER_SET_NAME AS charset FROM information_schema.SCHEMATA WHERE SCHEMA_NAME = ?',
      [env.mysql.database]
    );
    expect(rows).toEqual([{ charset: 'utf8mb4' }]);
  });

  it('uses a UTC session', async () => {
    const rows = await database.query('SELECT @@session.time_zone AS zone');
    expect(rows[0].zone).toBe('+00:00');
  });

  it('treats parameters as data, not SQL', async () => {
    const hostile = "x'); DROP TABLE tmp_probe; -- 🍅";
    await database.query('CREATE TEMPORARY TABLE tmp_probe (v VARCHAR(100))');
    await database.query('INSERT INTO tmp_probe (v) VALUES (?)', [hostile]);
    expect(await database.query('SELECT v FROM tmp_probe WHERE v = ?', [hostile])).toEqual([
      { v: hostile },
    ]);
  });

  it('refuses stacked statements', async () => {
    await expect(database.query('SELECT 1; SELECT 2')).rejects.toMatchObject({
      code: 'ER_PARSE_ERROR',
    });
  });

  it('queues up to the limit, rejects beyond it, and recovers', async () => {
    const held = await database.getPool().getConnection();
    const queued = database.query('SELECT ? AS n', ['queued']);
    await expect(database.query('SELECT 1')).rejects.toThrow('Queue limit reached');
    held.release();
    expect(await queued).toEqual([{ n: 'queued' }]);
  });

  it('times out a health check while the pool is exhausted', async () => {
    const held = await database.getPool().getConnection();
    expect(await database.checkHealth({ timeoutMs: 200 })).toMatchObject({
      ok: false,
      code: 'HEALTH_TIMEOUT',
    });
    held.release();
    expect(await database.checkHealth()).toMatchObject({ ok: true });
  });

  it('reports bad credentials', async () => {
    const wrong = createDatabase({ ...env.mysql, password: 'wrong-password' });
    expect(await wrong.checkHealth()).toMatchObject({
      ok: false,
      code: 'ER_ACCESS_DENIED_ERROR',
    });
    await wrong.close();
  });

  it('closes cleanly while a login is still being rejected', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    const wrong = createDatabase({ ...env.mysql, password: 'wrong-password' });
    const pending = wrong.checkHealth();
    await expect(wrong.close()).resolves.toBeUndefined();
    expect(await pending).toMatchObject({ ok: false });
    warn.mockRestore();
  });
});
