import mysql from 'mysql2/promise';
import { env } from './config/env.js';

let pool = null;

/*
 * Idle connections vs. the server's wait_timeout (Hostinger: 20 s).
 *
 * 1. The pool closes its own idle connections after DB_IDLE_TIMEOUT_MS
 *    (default 10 s), before the server would. mysql2 only runs that idle
 *    clean-up when maxIdle < connectionLimit, so maxIdle is one less.
 * 2. A connection that has been idle longer than VALIDATE_IDLE_MS is checked
 *    with a ping before use; a dead one is discarded and another taken.
 *    A ping runs no SQL, so retrying after a failed ping is always safe.
 * TCP keep-alive does NOT reset wait_timeout (the server counts time between
 * commands), so it only helps detect dropped network paths.
 */
const VALIDATE_IDLE_MS = Math.min(5000, Math.floor(env.DB_IDLE_TIMEOUT_MS / 2));

try {
  pool = mysql.createPool({
    host: env.DB_HOST,
    port: env.DB_PORT,
    user: env.DB_USER,
    password: env.DB_PASS,
    database: env.DB_NAME,
    charset: 'utf8mb4',
    waitForConnections: true,
    // Shared hosting limits connections per database user; keep the pool small.
    connectionLimit: env.DB_CONNECTION_LIMIT,
    maxIdle: Math.max(0, env.DB_CONNECTION_LIMIT - 1),
    idleTimeout: env.DB_IDLE_TIMEOUT_MS,
    // Close idle connections with a proper COM_QUIT instead of dropping the
    // socket, so the server does not log them as aborted clients.
    gracefulEnd: true,
    enableKeepAlive: true,
    keepAliveInitialDelay: 10000,
    queueLimit: 0,
    connectTimeout: 10000,
    dateStrings: true,
    decimalNumbers: true,
    timezone: 'Z'
  });
  // All timestamps are stored and compared in UTC, whatever the server's zone.
  pool.pool.on('connection', (conn) => {
    conn.query("SET time_zone = '+00:00'");
  });
} catch (err) {
  console.warn('[DB Pool Init Warning]:', err.message);
}

export async function getPool() {
  return pool;
}

/**
 * Takes a live connection from the pool. Connections idle for longer than
 * VALIDATE_IDLE_MS (or always, with `validate: true`) are pinged first; one
 * the server has closed is destroyed and replaced.
 */
async function acquire({ validate = false } = {}) {
  if (!pool) {
    throw new Error('Database pool is not initialized');
  }
  let lastErr = null;
  for (let attempt = 0; attempt <= env.DB_CONNECTION_LIMIT; attempt++) {
    const conn = await pool.getConnection();
    const lastActive = conn.connection && conn.connection.lastActiveTime;
    const idleMs = typeof lastActive === 'number' ? Date.now() - lastActive : Infinity;
    if (!validate && idleMs < VALIDATE_IDLE_MS) return conn;
    try {
      await conn.ping();
      return conn;
    } catch (err) {
      lastErr = err;
      conn.destroy();
    }
  }
  throw lastErr || new Error('No usable database connection');
}

export async function query(sql, params = []) {
  const conn = await acquire();
  try {
    const [rows] = await conn.execute(sql, params);
    return rows;
  } finally {
    conn.release();
  }
}

export async function checkConnection() {
  if (!pool) return false;
  try {
    const conn = await acquire({ validate: true });
    conn.release();
    return true;
  } catch (err) {
    return false;
  }
}

// Deadlock (1213) and MariaDB snapshot-isolation conflict (1020, "Record has
// changed since last read") mean the transaction was rolled back and can be
// safely re-run from the start.
const RETRYABLE = new Set([1213, 1020]);

/**
 * Runs callback inside a transaction. Commits only if the callback resolves;
 * any thrown error rolls the whole unit of work back. Retryable concurrency
 * aborts are re-run up to 3 times (the callback must have no external side effects).
 */
export async function withTransaction(callback, { retries = 3 } = {}) {
  if (!pool) {
    throw new Error('Database pool is not initialized');
  }
  for (let attempt = 0; ; attempt++) {
    const connection = await acquire();
    try {
      await connection.beginTransaction();
      const result = await callback(connection);
      await connection.commit();
      return result;
    } catch (err) {
      try {
        await connection.rollback();
      } catch (_) {
        /* connection may already be broken */
      }
      if (RETRYABLE.has(err && err.errno) && attempt < retries) {
        await new Promise((r) => setTimeout(r, 20 + Math.random() * 80 * (attempt + 1)));
        continue;
      }
      throw err;
    } finally {
      connection.release();
    }
  }
}

export async function closePool() {
  if (pool) await pool.end();
  pool = null;
}

export default {
  getPool,
  query,
  checkConnection,
  withTransaction,
  closePool
};
