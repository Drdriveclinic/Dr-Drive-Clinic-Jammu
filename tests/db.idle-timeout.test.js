/**
 * Idle connections vs. the database server's wait_timeout.
 * Hostinger closes connections idle for 20 s. These tests shrink both sides
 * (pool idle timeout 2 s, server wait_timeout 1 s on chosen connections) and
 * check that the application never hands out a connection the server closed.
 */
process.env.DB_IDLE_TIMEOUT_MS = '2000';

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import mysql from 'mysql2/promise';

const { env, db, resetDatabase } = await import('./helpers.js');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let admin;

before(async () => {
  await resetDatabase();
  admin = await mysql.createConnection({ host: env.DB_HOST, port: env.DB_PORT, user: env.DB_USER, password: env.DB_PASS, database: env.DB_NAME });
});

after(async () => {
  await admin.end();
  await db.closePool();
});

async function serverHasConnection(id) {
  const [[{ n }]] = await admin.query('SELECT COUNT(*) AS n FROM information_schema.PROCESSLIST WHERE ID = ?', [id]);
  return n > 0;
}

test('pool closes its own idle connections before the server timeout', async () => {
  assert.equal(env.DB_IDLE_TIMEOUT_MS, 2000);
  const [{ id }] = await db.query('SELECT CONNECTION_ID() AS id');
  assert.equal(await serverHasConnection(id), true, 'connection open right after use');
  await sleep(4000);
  assert.equal(await serverHasConnection(id), false, 'idle connection closed by the pool');
});

test('connections the server timed out are replaced, no query fails', async () => {
  const pool = await db.getPool();
  // Give every pooled connection a 1 s server-side wait_timeout, as a strict host would.
  const conns = await Promise.all(Array.from({ length: env.DB_CONNECTION_LIMIT }, () => pool.getConnection()));
  const ids = [];
  for (const c of conns) {
    await c.query('SET SESSION wait_timeout = 1');
    const [[{ id }]] = await c.query('SELECT CONNECTION_ID() AS id');
    ids.push(id);
  }
  conns.forEach((c) => c.release());
  await sleep(1600); // server closes them (1 s); pool has not yet (2 s)
  for (const id of ids) assert.equal(await serverHasConnection(id), false, `server closed connection ${id}`);

  const results = await Promise.allSettled([
    ...Array.from({ length: 12 }, (_, i) => db.query('SELECT ? AS n', [i])),
    db.withTransaction(async (conn) => {
      const [[row]] = await conn.query('SELECT 1 AS ok');
      return row.ok;
    })
  ]);
  const failed = results.filter((r) => r.status === 'rejected').map((r) => r.reason.message);
  assert.deepEqual(failed, [], 'no query failed');
  assert.equal(results.at(-1).value, 1);
});

test('health check reports a dead connection as reconnected, not as down', async () => {
  const pool = await db.getPool();
  const c = await pool.getConnection();
  await c.query('SET SESSION wait_timeout = 1');
  c.release();
  await sleep(1300);
  assert.equal(await db.checkConnection(), true);
});
