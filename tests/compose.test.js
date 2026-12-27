// Validates docker-compose.yml with `docker compose config`; starts no containers.
const { execFileSync, spawnSync } = require('child_process');
const path = require('path');

const cwd = path.join(__dirname, '..');
const hasCompose = spawnSync('docker', ['compose', 'version']).status === 0;
const passwords = {
  DATABASE_USER: 'tomato',
  DATABASE_PASSWORD: 'app-pass',
  MYSQL_ROOT_PASSWORD: 'root-pass',
  REDIS_PASSWORD: 'redis-pass',
};

// Only these variables are visible, so a developer's .env cannot change the result.
const config = (vars) =>
  JSON.parse(
    execFileSync('docker', ['compose', '--env-file', '/dev/null', 'config', '--format', 'json'], {
      cwd,
      env: { PATH: process.env.PATH, HOME: process.env.HOME, ...vars },
      stdio: ['ignore', 'pipe', 'pipe'],
    })
  );

(hasCompose ? describe : describe.skip)('docker-compose.yml', () => {
  it('defines healthy, persistent, localhost-only MySQL and Redis services', () => {
    const { services, volumes } = config(passwords);

    expect(Object.keys(services).sort()).toEqual(['mysql', 'redis']);
    for (const service of Object.values(services)) {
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
