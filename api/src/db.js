import mysql from 'mysql2/promise';
import { env } from './config/env.js';

let pool = null;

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
    maxIdle: env.DB_CONNECTION_LIMIT,
    // Close idle connections before the server's wait_timeout does, so a query
    // never lands on a connection the server has already dropped.
    idleTimeout: env.DB_IDLE_TIMEOUT_MS,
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

export async function query(sql, params = []) {
  if (!pool) {
    throw new Error('Database pool is not initialized');
  }
  const [rows] = await pool.execute(sql, params);
  return rows;
}

export async function checkConnection() {
  if (!pool) return false;
  try {
    const conn = await pool.getConnection();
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
    const connection = await pool.getConnection();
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
