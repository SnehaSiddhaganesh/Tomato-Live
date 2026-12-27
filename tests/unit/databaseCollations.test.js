const fs = require('fs');
const path = require('path');

const migrationsDir = path.join(__dirname, '../../src/database/migrations');
const databaseDir = path.join(__dirname, '../../src/database');

const readJavaScriptFiles = (directory) =>
  fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const fullPath = path.join(directory, entry.name);
    if (entry.isDirectory()) return readJavaScriptFiles(fullPath);
    return entry.name.endsWith('.js') ? [fullPath] : [];
  });

describe('database collation compatibility', () => {
  it('uses no MySQL 8 utf8mb4_0900 collations in database SQL', () => {
    const files = [
      ...readJavaScriptFiles(migrationsDir),
      ...readJavaScriptFiles(databaseDir).filter((file) => !file.includes(`${path.sep}migrations${path.sep}`)),
    ];
    const offenders = files.filter((file) =>
      /utf8mb4_0900_/i.test(fs.readFileSync(file, 'utf8'))
    );
    expect(offenders).toEqual([]);
  });

  it('uses an accent-sensitive TiDB-compatible email collation', () => {
    const usersMigration = fs.readFileSync(
      path.join(migrationsDir, '20261223000001_create_users.js'),
      'utf8'
    );
    expect(usersMigration).toMatch(
      /email\s+VARCHAR\(254\)\s+CHARACTER SET utf8mb4\s+COLLATE utf8mb4_bin\s+NOT NULL/
    );
  });

  it('includes an existing-database compatibility migration', () => {
    const compatibilityMigration = fs.readFileSync(
      path.join(
        migrationsDir,
        '20261225000013_tidb_compatible_user_email_collation.js'
      ),
      'utf8'
    );
    expect(compatibilityMigration).toContain(
      'COLLATE utf8mb4_bin'
    );
  });
});
