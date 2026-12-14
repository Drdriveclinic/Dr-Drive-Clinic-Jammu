/**
 * Every route the server registers is checked, not a hand-written list:
 *  - every CRM route after sign-in/out sits behind requireAuth and answers 401
 *    to an anonymous request;
 *  - the public website API is exactly the approved set. Adding a new public
 *    route makes this test fail until it is reviewed and added here.
 */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { resetDatabase, seedUsers, startServer, stopServer, BASE } from './helpers.js';

const { default: crmRouter } = await import('../api/src/routes/crm.routes.js');
const { default: publicRouter } = await import('../api/src/routes/index.js');
const { default: app } = await import('../api/src/app.js');

function routesOf(router, prefix = '') {
  const out = [];
  let authSeen = false;
  for (const layer of router.stack) {
    if (layer.route) {
      for (const m of Object.keys(layer.route.methods)) out.push({ method: m.toUpperCase(), path: prefix + layer.route.path, afterAuth: authSeen });
    } else if (layer.name === 'requireAuth' || (layer.handle && layer.handle.name === 'requireAuth')) {
      authSeen = true;
    } else if (layer.handle && layer.handle.stack) {
      out.push(...routesOf(layer.handle, prefix));
    }
  }
  return out;
}

before(async () => {
  await resetDatabase();
  await seedUsers();
  await startServer();
});
after(async () => {
  await stopServer();
});

test('CRM API: only sign-in and sign-out are reachable without a session; everything else answers 401', async () => {
  const routes = routesOf(crmRouter, '/api/crm');
  assert.ok(routes.length >= 18, `found ${routes.length} CRM routes`);
  const open = routes.filter((r) => !r.afterAuth).map((r) => `${r.method} ${r.path}`).sort();
  assert.deepEqual(open, ['POST /api/crm/auth/login', 'POST /api/crm/auth/logout']);
  const refused = [];
  for (const r of routes.filter((x) => x.afterAuth)) {
    const url = BASE + r.path.replace(/:[a-z_]+/gi, '1') + (r.path.endsWith('/changes') ? '?since=0' : '');
    const res = await fetch(url, { method: r.method, headers: { 'X-TDC-CRM': '1', 'Content-Type': 'application/json' }, body: r.method === 'GET' ? undefined : '{}' });
    if (res.status !== 401) refused.push(`${r.method} ${r.path} → ${res.status}`);
  }
  assert.deepEqual(refused, [], 'every protected CRM route must answer 401 to an anonymous request');
});

test('CRM API: writes without the CSRF header are refused before anything else', async () => {
  const routes = routesOf(crmRouter, '/api/crm').filter((r) => r.method !== 'GET');
  for (const r of routes) {
    const res = await fetch(BASE + r.path.replace(/:[a-z_]+/gi, '1'), { method: r.method, headers: { 'Content-Type': 'application/json' }, body: '{}' });
    assert.equal(res.status, 403, `${r.method} ${r.path}`);
  }
});

test('public website API is exactly the approved set', async () => {
  const pub = routesOf(publicRouter, '/api').map((r) => `${r.method} ${r.path}`).sort();
  assert.deepEqual(pub, [
    'GET /api/appointments/:ref/ics',
    'GET /api/availability',
    'GET /api/health',
    'GET /api/services',
    'POST /api/appointments',
    'POST /api/leads'
  ]);
  const appLevel = app._router.stack
    .filter((l) => l.route)
    .flatMap((l) => {
      const methods = Object.keys(l.route.methods);
      const p = [].concat(l.route.path).join('|');
      return methods.length > 10 ? [`ALL ${p}`] : methods.map((m) => `${m.toUpperCase()} ${p}`); // app.all() catch-alls
    })
    .sort();
  assert.deepEqual(appLevel, [
    'GET *',
    'GET /crm/*',
    'GET /crm/login|/crm/login.html',
    'GET /crm|/crm/|/crm/index.html',
    'POST /crm/api/memberships/create',
    'ALL /api/*',
    'ALL /crm/api/*'
  ].sort());
});
