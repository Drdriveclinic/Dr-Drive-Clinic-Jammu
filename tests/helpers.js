/**
 * Test harness: boots the real Express app against an isolated *_test
 * database, wipes and re-migrates it, and provides cookie-jar HTTP clients
 * that behave like separate browsers/devices.
 */
import mysql from 'mysql2/promise';

if (!process.env.DB_NAME) process.env.DB_NAME = 'tdc_crm_test';
process.env.NODE_ENV = 'test';
process.env.COOKIE_SECURE = 'false';
process.env.BCRYPT_COST = '4';
process.env.CRM_OWNER_PASSWORD = '';
if (!/_test$/.test(process.env.DB_NAME)) {
  throw new Error(`Refusing to run tests against non-test database "${process.env.DB_NAME}"`);
}

const { env } = await import('../api/src/config/env.js');
const { migrateUp } = await import('../api/src/db/migrator.js');
const { default: app } = await import('../api/src/app.js');
const db = (await import('../api/src/db.js')).default;
const { createOwner, hashPassword } = await import('../api/src/crm/auth.js');

export { env, db };

export async function resetDatabase() {
  const conn = await mysql.createConnection({ host: env.DB_HOST, port: env.DB_PORT, user: env.DB_USER, password: env.DB_PASS, database: env.DB_NAME });
  const [tables] = await conn.query('SHOW TABLES');
  await conn.query('SET FOREIGN_KEY_CHECKS = 0');
  for (const t of tables) await conn.query(`DROP TABLE IF EXISTS \`${Object.values(t)[0]}\``);
  await conn.query('SET FOREIGN_KEY_CHECKS = 1');
  await conn.end();
  await migrateUp({ log: () => {} });
  // Same start-up path as production: marks the CRM ready for the readiness guard.
  const { initCrm } = await import('../api/src/startup.js');
  await initCrm(() => {});
}

export const OWNER = { email: 'owner@test.local', password: 'OwnerPass12345' };

export async function seedUsers() {
  await createOwner({ ...OWNER, name: 'Test Owner', studioId: 1 });
  const hash = await hashPassword('StaffPass12345');
  await db.query(
    `INSERT INTO users (studio_id, email, name, role, password_hash) VALUES
     (1, 'desk@test.local', 'Front Desk', 'Front Desk Executive', ?),
     (1, 'manager@test.local', 'Manager', 'Studio Manager', ?),
     (1, 'detailer@test.local', 'Detailer', 'Senior Detailer', ?)`,
    [hash, hash, hash]
  );
  // Second studio for isolation tests.
  await db.query(`INSERT INTO studios (id, code, name) VALUES (2, 'TST', 'Other Studio')`);
  await db.query(`INSERT INTO crm_counters (studio_id, name, value) VALUES (2, 'change_seq', 0)`);
  await db.query(`INSERT INTO users (studio_id, email, name, role, is_owner, password_hash) VALUES (2, 'other@test.local', 'Other Owner', 'Master Administrator', 1, ?)`, [hash]);
}

let server;
export let BASE = '';
export async function startServer() {
  await new Promise((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      BASE = `http://127.0.0.1:${server.address().port}`;
      resolve();
    });
  });
}
export async function stopServer() {
  await new Promise((r) => server.close(r));
  await db.closePool();
}

/** A separate "browser": its own cookie jar. */
export function client() {
  let cookie = '';
  async function req(method, path, body, { csrf = true, headers = {} } = {}) {
    const h = { Accept: 'application/json', ...headers };
    if (csrf) h['X-TDC-CRM'] = '1';
    if (cookie) h.Cookie = cookie;
    if (body !== undefined) h['Content-Type'] = 'application/json';
    const res = await fetch(BASE + path, { method, headers: h, body: body !== undefined ? JSON.stringify(body) : undefined });
    const set = res.headers.get('set-cookie');
    if (set) {
      const m = set.match(/tdc_crm_sid=([^;]*)/);
      if (m) cookie = m[1] ? `tdc_crm_sid=${m[1]}` : '';
    }
    let json = null;
    const text = await res.text();
    try {
      json = JSON.parse(text);
    } catch {
      json = { raw: text };
    }
    return { status: res.status, body: json, headers: res.headers };
  }
  return {
    req,
    get cookie() {
      return cookie;
    },
    async login(email, password) {
      const r = await req('POST', '/api/crm/auth/login', { email, password });
      if (r.status !== 200) throw new Error(`login failed for ${email}: ${r.status} ${JSON.stringify(r.body)}`);
      return r.body.data.user;
    },
    sync: (ops) => req('POST', '/api/crm/sync', { ops }),
    state: () => req('GET', '/api/crm/state'),
    changes: (since) => req('GET', `/api/crm/changes?since=${since}`)
  };
}
