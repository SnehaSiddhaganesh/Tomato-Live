// Runs migrations up and down on the test database, and leaves it migrated.
const { execFileSync, spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const env = require('../../src/config/env');
const { createDatabase } = require('../../src/database/pool');
const { createMigrator, migrateUp, rollback, status } = require('../../src/database/migrate');
const { hashPassword, verifyPassword } = require('../../src/utils/password');
const { resetTestDatabase, assertTestDatabase } = require('../helpers/db');

const MIGRATIONS = fs.readdirSync(path.join(__dirname, '../../src/database/migrations')).sort();
const TABLES = [
  'users', 'restaurants', 'menu_items', 'orders', 'order_items', 'order_status_history',
  'idempotency_records', 'customer_profiles', 'payments', 'webhook_events',
  'rider_profiles', 'delivery_offers',
];
const existing = async () => {
  const rows = await database.query(
    'SELECT TABLE_NAME AS name FROM information_schema.TABLES WHERE TABLE_SCHEMA = ?',
    [env.mysql.database]
  );
  return rows.map((r) => r.name).filter((name) => TABLES.includes(name)).sort();
};
const database = createDatabase(env.mysql);
const root = path.join(__dirname, '../..');

const rollbackAll = async () => {
  while ((await rollback(env.mysql)).length > 0);
};
const cli = (args, extra = {}) =>
  spawnSync(process.execPath, ['src/database/migrate.js', ...args], {
    cwd: root,
    env: { ...process.env, ...extra },
    encoding: 'utf8',
    timeout: 10000,
  });

beforeAll(() => assertTestDatabase(env.mysql.database));
afterAll(async () => {
  await migrateUp(env.mysql);
  await database.close();
});

describe('migration and rollback', () => {
  beforeAll(rollbackAll);

  it('starts with everything pending', async () => {
    expect(await existing()).toEqual([]);
    expect(await status(env.mysql)).toEqual({ applied: [], pending: MIGRATIONS });
  });

  it('applies every table once and is safe to repeat', async () => {
    expect(await migrateUp(env.mysql)).toEqual(MIGRATIONS);
    expect(await migrateUp(env.mysql)).toEqual([]);
    expect(await existing()).toEqual([...TABLES].sort());
    expect(await status(env.mysql)).toEqual({ applied: MIGRATIONS, pending: [] });
  });

  it('rolls back in dependency order and applies again', async () => {
    expect(await rollback(env.mysql)).toEqual([...MIGRATIONS].reverse());
    expect(await existing()).toEqual([]);
    expect(await rollback(env.mysql)).toEqual([]);
    expect(await migrateUp(env.mysql)).toEqual(MIGRATIONS);
    expect(await existing()).toEqual([...TABLES].sort());
  });

  it('upgrades a users-only database and rolls back without losing users', async () => {
    await rollbackAll();
    const migrator = createMigrator(env.mysql);
    await migrator.migrate.up();
    await migrator.destroy();
    await database.query(
      `INSERT INTO users (name, email, phone, password_hash, role)
       VALUES ('Old', 'old@example.test', '+919800000050', ?, 'CUSTOMER')`,
      [`$2b$10$${'a'.repeat(53)}`]
    );

    expect(await migrateUp(env.mysql)).toEqual(MIGRATIONS.slice(1));
    expect(await rollback(env.mysql)).toEqual(MIGRATIONS.slice(1).reverse());
    expect(await existing()).toEqual(['users']);
    expect(await database.query('SELECT name FROM users')).toEqual([{ name: 'Old' }]);
  });

  it('works through the command line and guards production rollback', async () => {
    await rollbackAll();
    expect(cli(['up']).stdout).toContain(`Applied: ${MIGRATIONS.join(', ')}`);
    const refused = cli(['rollback'], { NODE_ENV: 'production' });
    expect(refused.status).toBe(1);
    expect(refused.stderr).toContain('--force');
    expect(await existing()).toHaveLength(TABLES.length);

    expect(cli(['rollback']).stdout).toContain('Rolled back:');
    expect(cli(['up']).stdout).toContain('Applied:');
    expect(() =>
      execFileSync(process.execPath, ['src/database/migrate.js', 'status'], { cwd: root, env: process.env })
    ).not.toThrow();
    expect(cli(['sideways']).status).toBe(1);
  });
});

describe('users table', () => {
  let hash;
  const user = (overrides = {}) => ({
    name: 'Asha',
    email: 'asha@example.test',
    phone: '+919800000001',
    password_hash: hash,
    role: 'CUSTOMER',
    ...overrides,
  });
  const insert = (row) =>
    database.query(
      `INSERT INTO users (${Object.keys(row).join(', ')}) VALUES (${Object.keys(row).map(() => '?').join(', ')})`,
      Object.values(row)
    );
  const other = { email: 'b@example.test', phone: '+919800000002' };

  beforeAll(async () => {
    await migrateUp(env.mysql);
    hash = await hashPassword('a test password', 10);
  });
  beforeEach(() => resetTestDatabase(env.mysql));

  it('has the designed indexes', async () => {
    const rows = await database.query(
      `SELECT INDEX_NAME AS name, NON_UNIQUE AS nonUnique, GROUP_CONCAT(COLUMN_NAME ORDER BY SEQ_IN_INDEX) AS cols
       FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'users'
       GROUP BY INDEX_NAME, NON_UNIQUE`,
      [env.mysql.database]
    );
    const indexes = Object.fromEntries(rows.map((r) => [r.name, `${Number(r.nonUnique)}:${r.cols}`]));
    expect(indexes).toEqual({
      PRIMARY: '0:id',
      uq_users_email: '0:email',
      uq_users_phone: '0:phone',
      idx_users_role_status: '1:role,status',
    });
  });

  it.each(['CUSTOMER', 'RESTAURANT', 'RIDER', 'ADMIN'])('stores a %s with defaults', async (role) => {
    const { insertId } = await insert(user({ role }));
    const [row] = await database.query('SELECT * FROM users WHERE id = ?', [insertId]);

    expect(row).toMatchObject({ role, status: 'ACTIVE' });
    expect(row.created_at).toBeInstanceOf(Date);
    expect(Math.abs(row.created_at - Date.now())).toBeLessThan(60000);
    expect(await verifyPassword('a test password', row.password_hash)).toBe(true);
  });

  it('updates updated_at but not created_at', async () => {
    const { insertId } = await insert(user());
    const read = async () =>
      (await database.query('SELECT created_at, updated_at FROM users WHERE id = ?', [insertId]))[0];
    const before = await read();
    await new Promise((resolve) => setTimeout(resolve, 20));
    await database.query("UPDATE users SET status = 'SUSPENDED' WHERE id = ?", [insertId]);
    const after = await read();

    expect(after.created_at).toEqual(before.created_at);
    expect(after.updated_at.getTime()).toBeGreaterThan(before.updated_at.getTime());
  });

  it.each([
    ['the same email', { email: 'asha@example.test' }],
    ['the email in another case', { email: 'ASHA@Example.Test' }],
    ['the same phone', { phone: '+919800000001' }],
  ])('rejects a duplicate: %s', async (_label, overrides) => {
    await insert(user());
    await expect(insert(user({ ...other, ...overrides }))).rejects.toMatchObject({
      code: 'ER_DUP_ENTRY',
    });
  });

  it('treats accented and unaccented emails as different', async () => {
    await insert(user({ email: 'jose@example.test' }));
    await expect(insert(user({ ...other, email: 'josé@example.test' }))).resolves.toBeDefined();
  });

  it.each([
    ['an unknown role', { role: 'ROOT' }],
    ['an unknown status', { status: 'DELETED' }],
    ['a lower-case role', { role: 'customer' }],
    ['a plain-text password', { password_hash: 'password123' }],
    ['a phone without country code', { phone: '9800000001' }],
    ['an email without @', { email: 'asha.example.test' }],
    ['a blank name', { name: '   ' }],
    ['a null email', { email: null }],
    ['an overlong name', { name: 'n'.repeat(101) }],
  ])('rejects %s', async (_label, overrides) => {
    await expect(insert(user(overrides))).rejects.toThrow();
  });

  it('requires a role', async () => {
    const { role, ...withoutRole } = user();
    await expect(insert(withoutRole)).rejects.toMatchObject({ code: 'ER_NO_DEFAULT_FOR_FIELD' });
  });
});
