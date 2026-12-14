import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { resetDatabase, seedUsers, startServer, stopServer, client, db } from './helpers.js';

before(async () => {
  await resetDatabase();
  await seedUsers();
  await startServer();
});
after(async () => {
  await stopServer();
});

test('account locks after 8 failed sign-ins, even with the right password', async () => {
  const c = client();
  for (let i = 0; i < 8; i++) {
    assert.equal((await c.req('POST', '/api/crm/auth/login', { email: 'desk@test.local', password: 'nope-' + i })).status, 401);
  }
  const locked = await c.req('POST', '/api/crm/auth/login', { email: 'desk@test.local', password: 'StaffPass12345' });
  assert.equal(locked.status, 429);
  assert.equal(locked.body.error.code, 'ACCOUNT_LOCKED');
  const [u] = await db.query("SELECT failed_attempts, locked_until FROM users WHERE email = 'desk@test.local'");
  assert.equal(u.failed_attempts, 8);
  assert.ok(u.locked_until);
  const fails = await db.query("SELECT COUNT(*) AS n FROM crm_audit_log WHERE action = 'LOGIN_FAILED'");
  assert.ok(Number(fails[0].n) >= 8, 'failed logins are audited');
});

test('login is rate limited per IP', async () => {
  const c = client();
  let limited = false;
  for (let i = 0; i < 25 && !limited; i++) {
    const r = await c.req('POST', '/api/crm/auth/login', { email: 'nobody@test.local', password: 'x' });
    if (r.status === 429) limited = true;
  }
  assert.ok(limited);
});
