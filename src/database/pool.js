const mysql = require('mysql2/promise');
const env = require('../config/env');
const { poolOptions } = require('../config/database');

// The pool is created on first use, so importing this file opens no connection.
const createDatabase = (config) => {
  let pool = null;
  let closed = false;

  const getPool = () => {
    if (closed) throw new Error('Database pool is closed');
    if (!pool) {
      pool = mysql.createPool(poolOptions(config));
      // Queued ahead of any caller's query on each new connection.
      pool.on('connection', (connection) => {
        connection.query("SET time_zone = '+00:00'", (err) => {
          if (err) connection.destroy();
        });
      });
    }
    return pool;
  };

  // Server-side prepared statement: values are sent separately from the SQL text.
  const query = async (sql, params = []) => {
    try {
      const [result] = await getPool().execute(sql, params);
      return result;
    } catch (err) {
      // Lets the error handler tell MySQL failures from other network errors.
      err.source = 'mysql';
      throw err;
    }
  };

  const tagged = async (work) => {
    try {
      return await work();
    } catch (err) {
      err.source = 'mysql';
      throw err;
    }
  };

  const runOnce = async (work) => {
    const connection = await tagged(() => getPool().getConnection());
    const tx = {
      query: (sql, params = []) =>
        tagged(async () => (await connection.execute(sql, params))[0]),
    };
    let reusable = true;
    try {
      await tagged(() => connection.beginTransaction());
      const result = await work(tx);
      await tagged(() => connection.commit());
      return result;
    } catch (err) {
      // If rollback fails the connection state is unknown, so it is not returned to the pool.
      await connection.rollback().catch(() => {
        reusable = false;
      });
      throw err;
    } finally {
      if (reusable) connection.release();
      else connection.destroy();
    }
  };

  /*
   * Runs work(tx) atomically on one connection: commit if it resolves, roll back if it throws.
   * Use only tx.query inside. After a deadlock or lock timeout the whole function runs again,
   * so it must not send messages, enqueue jobs or call other services.
   */
  const transaction = async (work, { retries = 2 } = {}) => {
    for (let attempt = 0; ; attempt += 1) {
      try {
        return await runOnce(work);
      } catch (err) {
        const retryable = ['ER_LOCK_DEADLOCK', 'ER_LOCK_WAIT_TIMEOUT'].includes(err.code);
        if (!retryable || attempt >= retries) throw err;
        await new Promise((resolve) => setTimeout(resolve, 20 + Math.random() * 80));
      }
    }
  };

  const ping = async (timeoutMs) => {
    const connection = await getPool().getConnection();
    try {
      await connection.query({ sql: 'SELECT 1', timeout: timeoutMs });
    } catch (err) {
      connection.destroy();
      throw err;
    }
    connection.release();
  };

  // Never throws. timeoutMs also covers waiting for a free pool connection.
  const checkHealth = async ({ timeoutMs = config.connectTimeoutMs } = {}) => {
    const startedAt = Date.now();
    let timer;
    const timeout = new Promise((resolve, reject) => {
      timer = setTimeout(() => {
        reject(Object.assign(new Error('Health check timed out'), { code: 'HEALTH_TIMEOUT' }));
      }, timeoutMs);
    });
    try {
      await Promise.race([ping(timeoutMs), timeout]);
      return { ok: true, latencyMs: Date.now() - startedAt };
    } catch (err) {
      return { ok: false, code: err.code || 'UNKNOWN', message: err.message };
    } finally {
      clearTimeout(timer);
    }
  };

  // Safe to call more than once, or when no connection was ever opened.
  const close = async () => {
    closed = true;
    const current = pool;
    pool = null;
    if (!current) return;
    try {
      await current.end();
    } catch (err) {
      // end() reports connections that failed while closing (lost, or login still being
      // rejected). Log it, so that shutdown does not count as failed.
      console.warn(`MySQL pool closed with error: ${err.code || ''} ${err.message}`);
    }
  };

  return { getPool, query, transaction, checkHealth, close };
};

module.exports = createDatabase(env.mysql);
module.exports.createDatabase = createDatabase;
