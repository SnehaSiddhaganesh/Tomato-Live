const path = require('path');
const knex = require('knex');
const env = require('../config/env');
const { connectionOptions } = require('../config/database');

const createMigrator = (config = env.mysql) =>
  knex({
    client: 'mysql2',
    connection: {
      ...connectionOptions(config),
      database: config.database,
      // Knex also puts this value into CREATE TABLE, so it must be a character set, not a collation.
      charset: 'utf8mb4',
    },
    pool: { min: 0, max: 2 },
    migrations: { directory: path.join(__dirname, 'migrations'), tableName: 'knex_migrations' },
  });

const run = async (config, work) => {
  const db = createMigrator(config);
  try {
    return await work(db.migrate);
  } finally {
    await db.destroy();
  }
};

// Applies everything pending, as one batch. Resolves to the file names applied.
const migrateUp = (config) => run(config, async (m) => (await m.latest())[1]);
// Reverts the most recent batch. Resolves to the file names reverted.
const rollback = (config) => run(config, async (m) => (await m.rollback())[1]);
const status = (config) =>
  run(config, async (m) => {
    const [applied, pending] = await m.list();
    const name = (item) => item.name || item.file;
    return { applied: applied.map(name), pending: pending.map(name) };
  });
// Clears a lock left behind by a migration process that was killed.
const unlock = (config) => run(config, (m) => m.forceFreeMigrationsLock());

const main = async ([command, ...flags]) => {
  if (command === 'up') {
    const files = await migrateUp();
    console.log(files.length ? `Applied: ${files.join(', ')}` : 'Already up to date');
  } else if (command === 'rollback') {
    if (env.nodeEnv === 'production' && !flags.includes('--force')) {
      throw new Error('Rollback can delete data. In production, add --force to confirm.');
    }
    const files = await rollback();
    console.log(files.length ? `Rolled back: ${files.join(', ')}` : 'Nothing to roll back');
  } else if (command === 'status') {
    const { applied, pending } = await status();
    console.log(`Applied: ${applied.join(', ') || 'none'}\nPending: ${pending.join(', ') || 'none'}`);
  } else if (command === 'unlock') {
    await unlock();
    console.log('Migration lock cleared');
  } else {
    throw new Error('Usage: migrate.js up|rollback|status|unlock');
  }
};

module.exports = { createMigrator, migrateUp, rollback, status, unlock, main };

if (require.main === module) {
  main(process.argv.slice(2)).catch((err) => {
    console.error(`Migration failed: ${err.code || ''} ${err.message}`);
    process.exitCode = 1;
  });
}
