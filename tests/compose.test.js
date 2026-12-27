// Validates docker-compose.yml with `docker compose config`; starts no containers.
const { execFileSync, spawnSync } = require('child_process');
const path = require('path');
const fs = require('fs');
const os = require('os');

const cwd = path.join(__dirname, '..');
const hasCompose = spawnSync('docker', ['compose', 'version']).status === 0;
const passwords = {
  DATABASE_USER: 'tomato',
  DATABASE_PASSWORD: 'app-pass',
  MYSQL_ROOT_PASSWORD: 'root-pass',
  REDIS_PASSWORD: 'redis-pass',
  JWT_SECRET: '12345678901234567890123456789012',
  WEBHOOK_SECRET: '1234567890123456',
};

// Only these variables are visible, so a developer's .env cannot change the result.
const config = (vars) => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tomato-compose-'));
  const envFile = path.join(tempDir, 'compose.env');
  fs.writeFileSync(envFile, '', 'utf8');
  try {
    return JSON.parse(
      execFileSync('docker', ['compose', '--env-file', envFile, 'config', '--format', 'json'], {
        cwd,
        env: {
          PATH: process.env.PATH,
          Path: process.env.Path,
          SystemRoot: process.env.SystemRoot,
          COMSPEC: process.env.ComSpec,
          HOME: process.env.HOME || os.homedir(),
          ...vars,
        },
        stdio: ['ignore', 'pipe', 'pipe'],
      })
    );
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
};

(hasCompose ? describe : describe.skip)('docker-compose.yml', () => {
  it('defines healthy, persistent, localhost-only MySQL and Redis services', () => {
    const { services, volumes } = config(passwords);

    expect(Object.keys(services).sort()).toEqual(['backend', 'mysql', 'redis']);
    expect(services.backend.environment).toMatchObject({
      DATABASE_USER: passwords.DATABASE_USER,
      DATABASE_PASSWORD: passwords.DATABASE_PASSWORD,
      REDIS_URL: expect.stringContaining(passwords.REDIS_PASSWORD),
      JWT_SECRET: passwords.JWT_SECRET,
      WEBHOOK_SECRET: passwords.WEBHOOK_SECRET,
      EVAL_ENABLED: 'false',
    });
    for (const service of [services.mysql, services.redis]) {
      expect(service.healthcheck.test[0]).toBe('CMD-SHELL');
      expect(service.ports[0].host_ip).toBe('127.0.0.1');
      expect(Object.keys(service.networks)).toEqual(['backend']);
    }
    expect(services.mysql.image).toMatch(/^mysql:8\./);
    expect(services.mysql.volumes[0]).toMatchObject({ source: 'mysql-data', target: '/var/lib/mysql' });
    expect(Object.keys(volumes).sort()).toEqual(['mysql-data', 'redis-data']);
    expect(services.redis.command).toEqual(expect.arrayContaining(['noeviction', 'redis-pass']));
  });

  it('takes published ports from the environment', () => {
    const { services } = config({ ...passwords, DATABASE_PORT: '13306', REDIS_PORT: '16379' });
    expect(services.mysql.ports[0].published).toBe('13306');
    expect(services.redis.ports[0].published).toBe('16379');
  });

  it.each(Object.keys(passwords))('refuses to start without %s', (name) => {
    expect(() => config({ ...passwords, [name]: '' })).toThrow(name);
  });
});
