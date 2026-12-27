const database = require('./pool');

(async () => {
  const health = await database.checkHealth();
  if (health.ok) {
    console.log(`MySQL connection OK (${health.latencyMs} ms)`);
  } else {
    console.error(`MySQL unavailable: ${health.code} ${health.message}`);
    process.exitCode = 1;
  }
  await database.close();
})();
