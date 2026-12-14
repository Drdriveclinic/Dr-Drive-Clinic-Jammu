/**
 * Start-up regression tests. Hostinger loads the entry file with require(),
 * not `node index.js`. A top-level await in the entry file's import graph made
 * require() throw ERR_REQUIRE_ASYNC_MODULE and the whole site answered 503.
 *
 * Each test starts the real index.js in a child process exactly that way and
 * checks: the server listens, the website is served before start-up finishes,
 * the readiness guard and /api/health report the real state, and a start-up
 * failure is logged in full.
 */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import mysql from 'mysql2/promise';

const { env, db, resetDatabase } = await import('./helpers.js');

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const children = new Set();

async function freePort() {
  return new Promise((resolve) => {
    const srv = net.createServer();
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
  });
}

/** Starts index.js via require(), as Hostinger does. */
async function startViaRequire(extraEnv = {}) {
  const port = await freePort();
  const child = spawn(process.execPath, ['-e', "require('./index.js')"], {
    cwd: ROOT,
    env: { ...process.env, NODE_ENV: 'test', DB_NAME: env.DB_NAME, CRM_OWNER_PASSWORD: '', BCRYPT_COST: '4', AUTO_MIGRATE: 'false', PORT: String(port), ...extraEnv },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  children.add(child);
  const out = { text: '' };
  child.stdout.on('data', (d) => (out.text += d));
  child.stderr.on('data', (d) => (out.text += d));
  const exited = new Promise((resolve) => child.once('exit', (code) => resolve(code)));
  return { child, out, exited, base: `http://127.0.0.1:${port}` };
}

async function get(base, p) {
  const res = await fetch(base + p);
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {}
  return { status: res.status, headers: res.headers, text, json };
}

/** Polls /api/health until `until(health)` holds (or the child exits / times out). */
async function waitForHealth(app, until, ms = 20000) {
  const end = Date.now() + ms;
  let last = null;
  while (Date.now() < end) {
    if (app.child.exitCode !== null) throw new Error(`server exited (${app.child.exitCode}):\n${app.out.text}`);
    try {
      last = await get(app.base, '/api/health');
      if (last.status === 200 && until(last.json.data)) return last.json.data;
    } catch {
      /* not listening yet */
    }
    await sleep(200);
  }
  throw new Error(`timed out; last health: ${last && last.text}\nlog:\n${app.out.text}`);
}

function stop(app) {
  if (app.child.exitCode === null) app.child.kill();
  children.delete(app.child);
  return app.exited;
}

async function rawConn() {
  return mysql.createConnection({ host: env.DB_HOST, port: env.DB_PORT, user: env.DB_USER, password: env.DB_PASS, database: env.DB_NAME });
}

async function dropAllTables() {
  const conn = await rawConn();
  const [tables] = await conn.query('SHOW TABLES');
  await conn.query('SET FOREIGN_KEY_CHECKS = 0');
  for (const t of tables) await conn.query(`DROP TABLE IF EXISTS \`${Object.values(t)[0]}\``);
  await conn.query('SET FOREIGN_KEY_CHECKS = 1');
  await conn.end();
}

before(async () => {
  await resetDatabase();
});

after(async () => {
  for (const c of children) if (c.exitCode === null) c.kill();
  await resetDatabase(); // leave the test database migrated for the next file
  await db.closePool();
});

test('index.js loads with require() (no top-level await) and becomes ready', async () => {
  const app = await startViaRequire();
  const health = await waitForHealth(app, (h) => h.startup === 'ready');
  assert.equal(health.status, 'healthy');
  assert.equal(health.database, 'connected');
  assert.equal(health.schema, 'up_to_date');
  assert.doesNotMatch(app.out.text, /ERR_REQUIRE|top-level await/);
  assert.equal((await get(app.base, '/')).status, 200, 'website home page');
  assert.equal((await get(app.base, '/api/services')).status, 200, 'database API after ready');
  await stop(app);
});

test('database unreachable: website served, API 503 "starting", health says so', async () => {
  const app = await startViaRequire({ DB_HOST: '127.0.0.1', DB_PORT: '1' });
  const health = await waitForHealth(app, (h) => h.startup === 'waiting_for_database');
  assert.equal(health.status, 'starting');
  assert.equal(health.database, 'disconnected');
  assert.equal((await get(app.base, '/')).status, 200, 'website still served');
  const api = await get(app.base, '/api/services');
  assert.equal(api.status, 503);
  assert.equal(api.json.error.code, 'SERVICE_STARTING');
  assert.equal(api.headers.get('retry-after'), '15');
  const crm = await get(app.base, '/api/crm/auth/me');
  assert.equal(crm.status, 503, 'CRM API guarded too');
  assert.match(app.out.text, /database not reachable/);
  await stop(app);
});

test('fresh empty database: listens at once, migrates in the background, then ready', async () => {
  await dropAllTables();
  const app = await startViaRequire({ AUTO_MIGRATE: 'true' });
  const health = await waitForHealth(app, (h) => h.startup === 'ready');
  assert.equal(health.status, 'healthy');
  assert.equal(health.schema, 'up_to_date');
  assert.match(app.out.text, /applied 6 migration\(s\)/);
  assert.equal((await get(app.base, '/api/services')).status, 200);
  await stop(app);
});

test('migration failure: health "failed", API 503, full error in the log only', async () => {
  await dropAllTables();
  const conn = await rawConn();
  await conn.query('CREATE TABLE studios (id INT PRIMARY KEY)'); // makes migration 001 fail
  await conn.end();
  const app = await startViaRequire({ AUTO_MIGRATE: 'true' });
  const health = await waitForHealth(app, (h) => h.startup === 'failed');
  assert.equal(health.status, 'failed');
  const raw = (await get(app.base, '/api/health')).text;
  assert.doesNotMatch(raw, /already exists|studios|ER_/, 'no error details in the public health check');
  const api = await get(app.base, '/api/services');
  assert.equal(api.status, 503);
  assert.equal(api.json.error.code, 'SERVICE_UNAVAILABLE');
  assert.equal((await get(app.base, '/')).status, 200, 'website still served');
  assert.match(app.out.text, /START-UP FAILED/);
  assert.match(app.out.text, /already exists/, 'database error message logged');
  assert.match(app.out.text, /\n\s+at .+migrator/, 'stack trace logged');
  await stop(app);
});
