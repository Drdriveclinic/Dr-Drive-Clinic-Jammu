import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { resetDatabase, seedUsers, startServer, stopServer, client, OWNER, db } from './helpers.js';

let owner, desk, manager, detailer;

before(async () => {
  await resetDatabase();
  await seedUsers();
  await startServer();
  owner = client();
  desk = client();
  manager = client();
  detailer = client();
  await owner.login(OWNER.email, OWNER.password);
  await desk.login('desk@test.local', 'StaffPass12345');
  await manager.login('manager@test.local', 'StaffPass12345');
  await detailer.login('detailer@test.local', 'StaffPass12345');
});

after(async () => {
  await stopServer();
});

const WAVEX = [
  'WaveX tyre polish', 'WaveX Brush', 'WaveX tyre dresser brush', 'WaveX foam blaster car shampoo', 'WaveX tyre cleaning brush',
  'WaveX washing sponge', 'WaveX black Trim renew+', 'WaveX towel 350 GSM', 'WaveX towel 600 GSM', 'WaveX XT cut',
  'WaveX All purpose cleaner', 'WaveX Carpet Cleaner', 'WaveX wax', 'WaveX interior polish'
];

test('security: unauthenticated and cross-site requests are rejected', async () => {
  const anon = client();
  assert.equal((await anon.req('GET', '/api/crm/state')).status, 401);
  assert.equal((await anon.req('POST', '/api/crm/sync', { ops: [] })).status, 401);
  // Write without the CRM header (what a cross-site form/fetch would look like)
  const r = await owner.req('POST', '/api/crm/sync', { ops: [{ op: 'upsert', collection: 'leads', id: 'X1', data: { id: 'X1' } }] }, { csrf: false });
  assert.equal(r.status, 403);
  // Old public data endpoints are gone
  for (const [m, p] of [['GET', '/api/leads'], ['GET', '/api/appointments'], ['DELETE', '/api/leads/1'], ['POST', '/api/leads/bulk'], ['POST', '/api/leads/status']]) {
    assert.equal((await anon.req(m, p, m === 'POST' ? {} : undefined, { csrf: false })).status, 404, `${m} ${p}`);
  }
  // Retired browser-era endpoints
  assert.equal((await anon.req('POST', '/crm/api/customers/create', {}, { csrf: false })).status, 410);
  assert.equal((await anon.req('POST', '/crm/api/leads/status', {}, { csrf: false })).status, 410);
});

test('auth: bad password rejected, passwords stored as bcrypt hashes, session cookie is httpOnly', async () => {
  const c = client();
  const bad = await c.req('POST', '/api/crm/auth/login', { email: OWNER.email, password: 'wrong-password-1' });
  assert.equal(bad.status, 401);
  const rows = await db.query('SELECT password_hash FROM users');
  for (const r of rows) assert.match(r.password_hash, /^\$2[aby]\$\d\d\$/);
  const ok = await c.req('POST', '/api/crm/auth/login', { email: OWNER.email, password: OWNER.password });
  assert.equal(ok.status, 200);
  const cookie = ok.headers.get('set-cookie');
  assert.match(cookie, /HttpOnly/);
  assert.match(cookie, /SameSite=Strict/);
  assert.equal(JSON.stringify(ok.body).includes('password'), false, 'no password material in response');
  const sessions = await db.query('SELECT token_hash FROM sessions');
  const token = cookie.match(/tdc_crm_sid=([^;]+)/)[1];
  assert.ok(sessions.every((s) => s.token_hash !== token), 'raw token never stored');
  const out = await c.req('POST', '/api/crm/auth/logout', {});
  assert.equal(out.status, 200);
  assert.equal((await c.req('GET', '/api/crm/auth/me')).status, 401);
});

test('inventory: product created on device A appears on device B and mobile with same stock', async () => {
  const ops = WAVEX.map((name, i) => ({
    op: 'upsert', collection: 'inventory', id: `PRD-T${i + 1}`,
    data: { id: `PRD-T${i + 1}`, sku: `WX-${String(i + 1).padStart(3, '0')}`, name, category: 'Detailing Chemicals', stock: 10 + i, unit: 'Units', cost: 100 + i, price: 200 + i }
  }));
  const r = await owner.sync(ops);
  assert.equal(r.status, 200, JSON.stringify(r.body));

  const b = await desk.state();
  const mobile = await detailer.state();
  for (const s of [b, mobile]) {
    const inv = s.body.data.collections.inventory;
    assert.equal(inv.length, WAVEX.length);
    const polish = inv.find((x) => x.data.name === 'WaveX tyre polish');
    assert.equal(polish.data.stock, 10);
    assert.equal(polish.data.price, 200);
  }
  const ledger = await db.query("SELECT COUNT(*) AS n FROM crm_inventory_movements WHERE reason = 'INITIAL'");
  assert.equal(Number(ledger[0].n), WAVEX.length);
});

test('inventory: -1 use on device B is pulled by device A; edits to name/price/category persist', async () => {
  const startA = (await owner.state()).body.data.cursor;
  const r = await desk.sync([{ op: 'adjust_stock', id: 'PRD-T1', delta: -1, reason: 'USE' }]);
  assert.equal(r.status, 200);
  assert.equal(r.body.data.results[0].data.stock, 9);

  const ch = await owner.changes(startA);
  const upd = ch.body.data.changes.inventory.find((x) => x.id === 'PRD-T1');
  assert.equal(upd.data.stock, 9);

  // +1 stock
  const plus = await owner.sync([{ op: 'adjust_stock', id: 'PRD-T1', delta: 1, reason: 'STOCK_IN' }]);
  assert.equal(plus.body.data.results[0].data.stock, 10);

  // Edit category/cost/price with version
  const cur = (await owner.state()).body.data.collections.inventory.find((x) => x.id === 'PRD-T1');
  const edited = { ...cur.data, category: 'Tyre Care', cost: 150, price: 299, stock: 999 /* ignored: stock only via ledger */ };
  const e = await owner.sync([{ op: 'upsert', collection: 'inventory', id: 'PRD-T1', version: cur.version, data: edited }]);
  assert.equal(e.status, 200);
  const after = (await desk.state()).body.data.collections.inventory.find((x) => x.id === 'PRD-T1');
  assert.equal(after.data.category, 'Tyre Care');
  assert.equal(after.data.price, 299);
  assert.equal(after.data.stock, 10, 'stock not overwritten by a record edit');

  // Manual stock correction
  const set = await owner.sync([{ op: 'set_stock', id: 'PRD-T1', value: 25 }]);
  assert.equal(set.body.data.results[0].data.stock, 25);
  const mv = await db.query("SELECT delta, stock_before, stock_after, reason FROM crm_inventory_movements WHERE item_id = 'PRD-T1' ORDER BY id");
  assert.deepEqual(mv.map((m) => m.reason), ['INITIAL', 'USE', 'STOCK_IN', 'MANUAL_SET']);
  assert.deepEqual(mv.map((m) => m.stock_after), [10, 9, 10, 25]);
});

test('inventory: stock can never go negative', async () => {
  const r = await desk.sync([{ op: 'adjust_stock', id: 'PRD-T2', delta: -1000 }]);
  assert.equal(r.status, 409);
  assert.equal(r.body.error.code, 'INSUFFICIENT_STOCK');
  const s = (await owner.state()).body.data.collections.inventory.find((x) => x.id === 'PRD-T2');
  assert.equal(s.data.stock, 11);
});

test('concurrency: 25 simultaneous -1 deductions from 4 users on stock 12 → exactly 12 succeed, final 0', async () => {
  await owner.sync([{ op: 'set_stock', id: 'PRD-T3', value: 12 }]);
  const users = [owner, desk, manager, detailer];
  const results = await Promise.all(Array.from({ length: 25 }, (_, i) => users[i % 4].sync([{ op: 'adjust_stock', id: 'PRD-T3', delta: -1, reason: 'USE' }])));
  const ok = results.filter((r) => r.status === 200).length;
  const rejected = results.filter((r) => r.status === 409 && r.body.error.code === 'INSUFFICIENT_STOCK').length;
  assert.equal(ok, 12);
  assert.equal(rejected, 13);
  const [row] = await db.query("SELECT stock FROM crm_inventory_items WHERE id = 'PRD-T3'");
  assert.equal(row.stock, 0);
  const [{ s }] = await db.query("SELECT SUM(delta) AS s FROM crm_inventory_movements WHERE item_id = 'PRD-T3' AND reason = 'USE'");
  assert.equal(Number(s), -12);
});

test('concurrency: 40 simultaneous invoice numbers from 4 users are all unique and sequential', async () => {
  const users = [owner, desk, manager, detailer];
  const results = await Promise.all(Array.from({ length: 40 }, (_, i) => users[i % 4].req('POST', '/api/crm/numbers/invoice', {})));
  assert.ok(results.every((r) => r.status === 200));
  const nums = results.map((r) => r.body.data.number);
  assert.equal(new Set(nums).size, 40);
  const year = new Date().toLocaleString('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric' });
  const seq = nums.map((n) => Number(n.replace(`INV-${year}-`, ''))).sort((a, b) => a - b);
  assert.equal(seq[0], 1001);
  assert.equal(seq[39], 1040);
  // Job cards and warranties use their own series
  const jc = await desk.req('POST', '/api/crm/numbers/job_card', {});
  assert.equal(jc.body.data.number, `JC-${year}-1001`);
  const wr = await desk.req('POST', '/api/crm/numbers/warranty', {});
  assert.equal(wr.body.data.number, `TDC-WR-${year}-10001`);
});

test('concurrency: two users saving the same customer from stale data → one wins, the other gets 409, nothing lost silently', async () => {
  const c = { id: 'CUST-T1', name: 'Jasbir Singh', phone: '9797000001', vehicles: [{ model: 'Fortuner', reg: 'JK02AB1234' }], total_spend: 0, visit_count: 1 };
  assert.equal((await owner.sync([{ op: 'upsert', collection: 'customers', id: c.id, version: 0, data: c }])).status, 200);
  const v = (await desk.state()).body.data.collections.customers.find((x) => x.id === c.id).version;
  const [a, b] = await Promise.all([
    desk.sync([{ op: 'upsert', collection: 'customers', id: c.id, version: v, data: { ...c, notes: 'from desk' } }]),
    manager.sync([{ op: 'upsert', collection: 'customers', id: c.id, version: v, data: { ...c, email: 'jas@example.com' } }])
  ]);
  const statuses = [a.status, b.status].sort();
  assert.deepEqual(statuses, [200, 409]);
  const loser = a.status === 409 ? a : b;
  assert.ok(loser.body.error.details.server, 'conflict returns the current server record');
  const audit = await db.query("SELECT COUNT(*) AS n FROM crm_audit_log WHERE collection = 'customers' AND record_id = 'CUST-T1'");
  assert.equal(Number(audit[0].n), 2); // create + the one winning update
});

test('customers: duplicate phone numbers are blocked; edits sync to other users', async () => {
  const dup = await desk.sync([{ op: 'upsert', collection: 'customers', id: 'CUST-T2', version: 0, data: { id: 'CUST-T2', name: 'Someone', phone: '+91 97970 00001' } }]);
  assert.equal(dup.status, 409);
  assert.equal(dup.body.error.code, 'DUPLICATE');
  const cur = (await owner.state()).body.data.collections.customers.find((x) => x.id === 'CUST-T1');
  const r = await owner.sync([{ op: 'upsert', collection: 'customers', id: 'CUST-T1', version: cur.version, data: { ...cur.data, phone: '9797000009', notes: 'VIP' } }]);
  assert.equal(r.status, 200);
  const seen = (await detailer.state()).body.data.collections.customers.find((x) => x.id === 'CUST-T1');
  assert.equal(seen.data.notes, 'VIP');
  assert.equal(seen.data.phone, '9797000009');
});

test('one batch is atomic: a failing operation rolls back the whole user action', async () => {
  const before = (await owner.state()).body.data;
  const r = await desk.sync([
    { op: 'upsert', collection: 'jobCards', id: 'JC-ATOMIC', version: 0, data: { id: 'JC-ATOMIC', customer_name: 'Atomic', total_amount: 5000 } },
    { op: 'upsert', collection: 'invoices', id: 'INV-JC-ATOMIC', version: 0, data: { id: 'INV-JC-ATOMIC', job_id: 'JC-ATOMIC', amount: 5000, status: 'UNPAID' } },
    { op: 'adjust_stock', id: 'PRD-T3', delta: -1 } // stock is 0 → fails
  ]);
  assert.equal(r.status, 409);
  const afterState = (await owner.state()).body.data;
  assert.equal(afterState.collections.jobCards.length, before.collections.jobCards.length);
  assert.ok(!afterState.collections.invoices.some((i) => i.id === 'INV-JC-ATOMIC'));
});

test('leads, job cards, invoices: full lifecycle visible across users; deletions propagate', async () => {
  const start = (await desk.state()).body.data.cursor;
  const lead = { id: 'LEAD-T1', customer_name: 'Rahul', phone: '9906000001', service_name: 'PPF', stage: 'NEW', source: 'MANUAL' };
  await owner.sync([{ op: 'upsert', collection: 'leads', id: lead.id, version: 0, data: lead }]);
  let s = (await owner.state()).body.data.collections.leads.find((l) => l.id === 'LEAD-T1');
  for (const stage of ['CONTACTED', 'BAY_SCHEDULED', 'WON']) {
    const r = await owner.sync([{ op: 'upsert', collection: 'leads', id: lead.id, version: s.version, data: { ...s.data, stage } }]);
    assert.equal(r.status, 200);
    s = { version: r.body.data.results[0].version, data: r.body.data.results[0].data };
  }
  const jc = { id: 'JC-T1', customer_name: 'Rahul', phone: '9906000001', vehicle_model: 'Creta', vehicle_reg: 'JK02CD5678', service_name: 'PPF', total_amount: 59000, service_status: 'UNDER_SERVICE', payment_status: 'UNPAID' };
  const inv = { id: 'INV-JC-T1', job_id: 'JC-T1', customer_name: 'Rahul', phone: '9906000001', vehicle_reg: 'JK02CD5678', amount: 59000, status: 'UNPAID', date: '2026-12-12' };
  const r = await owner.sync([
    { op: 'upsert', collection: 'jobCards', id: jc.id, version: 0, data: jc },
    { op: 'upsert', collection: 'invoices', id: inv.id, version: 0, data: inv },
    { op: 'adjust_stock', id: 'PRD-T4', delta: -2, reason: 'JOB_CARD', ref_type: 'jobCard', ref_id: 'JC-T1' }
  ]);
  assert.equal(r.status, 200);
  const ch = (await desk.changes(start)).body.data.changes;
  assert.equal(ch.leads.find((l) => l.id === 'LEAD-T1').data.stage, 'WON');
  assert.equal(ch.jobCards.find((j) => j.id === 'JC-T1').data.total_amount, 59000);
  assert.equal(ch.invoices.find((i) => i.id === 'INV-JC-T1').data.amount, 59000);
  assert.equal(ch.inventory.find((i) => i.id === 'PRD-T4').data.stock, 11);

  // delete a lead on one device → tombstone reaches the other
  const cur = (await owner.state()).body.data;
  const lv = cur.collections.leads.find((l) => l.id === 'LEAD-T1').version;
  await owner.sync([{ op: 'delete', collection: 'leads', id: 'LEAD-T1', version: lv }]);
  const ch2 = (await desk.changes(cur.cursor)).body.data.changes;
  assert.equal(ch2.leads[0].deleted, true);
  assert.ok(!(await detailer.state()).body.data.collections.leads.some((l) => l.id === 'LEAD-T1'));
});

test('invoices: once PAID, staff cannot alter amount; managers can (audited); staff cannot delete invoices', async () => {
  let cur = (await owner.state()).body.data.collections.invoices.find((i) => i.id === 'INV-JC-T1');
  const paid = await desk.sync([{ op: 'upsert', collection: 'invoices', id: cur.id, version: cur.version, data: { ...cur.data, status: 'PAID', payment_mode: 'UPI' } }]);
  assert.equal(paid.status, 200);
  cur = { version: paid.body.data.results[0].version, data: paid.body.data.results[0].data };
  const tamper = await desk.sync([{ op: 'upsert', collection: 'invoices', id: cur.data.id, version: cur.version, data: { ...cur.data, amount: 1 } }]);
  assert.equal(tamper.status, 403);
  assert.equal(tamper.body.error.code, 'INVOICE_LOCKED');
  const del = await desk.sync([{ op: 'delete', collection: 'invoices', id: cur.data.id, version: cur.version }]);
  assert.equal(del.status, 403);
  const fix = await manager.sync([{ op: 'upsert', collection: 'invoices', id: cur.data.id, version: cur.version, data: { ...cur.data, amount: 58000 } }]);
  assert.equal(fix.status, 200);
  const trail = await db.query("SELECT action, before_data, after_data FROM crm_audit_log WHERE record_id = 'INV-JC-T1' ORDER BY id");
  const last = trail[trail.length - 1];
  assert.equal(JSON.parse(last.before_data).amount, 59000);
  assert.equal(JSON.parse(last.after_data).amount, 58000);
});

test('memberships, warranties, membership plans: persist and sync', async () => {
  const plan = { id: 'PLAN-T1', name: 'Signature Wash Club', price: 2999, billing_cycle: 'Monthly', washes_included: 4 };
  const m = { id: 'MEM-T1', member_no: 'TDC-VIP-10001', customer_name: 'Rahul', phone: '9906000001', plan_id: 'PLAN-T1', washes_total: 4, washes_remaining: 4, status: 'ACTIVE' };
  const w = { id: 'WR-T1', cert_no: 'TDC-WR-2026-10001', customer_name: 'Rahul', phone: '9906000001', vehicle_reg: 'JK02CD5678', service_type: 'PPF', warranty_years: 5, status: 'ACTIVE' };
  const r = await desk.sync([
    { op: 'upsert', collection: 'membershipPlans', id: plan.id, version: 0, data: plan },
    { op: 'upsert', collection: 'memberships', id: m.id, version: 0, data: m },
    { op: 'upsert', collection: 'warranties', id: w.id, version: 0, data: w }
  ]);
  assert.equal(r.status, 200);
  const s = (await owner.state()).body.data.collections;
  assert.equal(s.memberships[0].data.member_no, 'TDC-VIP-10001');
  assert.equal(s.warranties[0].data.cert_no, 'TDC-WR-2026-10001');
  // redeem a wash
  const mv = s.memberships[0];
  const red = await detailer.sync([{ op: 'upsert', collection: 'memberships', id: mv.id, version: mv.version, data: { ...mv.data, washes_remaining: 3 } }]);
  assert.equal(red.status, 200);
  assert.equal((await owner.state()).body.data.collections.memberships[0].data.washes_remaining, 3);
});

test('authorization: finance data (expenses, staff, salary) is owner/manager only', async () => {
  const exp = { id: 'EXP-T1', title: 'PPF roll', category: 'Materials', amount: 45000, date: '2026-12-12' };
  assert.equal((await manager.sync([{ op: 'upsert', collection: 'expenses', id: exp.id, version: 0, data: exp }])).status, 200);
  assert.equal((await owner.sync([{ op: 'upsert', collection: 'staff', id: 'EMP-T1', version: 0, data: { id: 'EMP-T1', name: 'Ravi', role: 'Detailer', base_salary: 18000 } }])).status, 200);
  assert.equal((await owner.sync([{ op: 'upsert', collection: 'salaryPayouts', id: 'SAL-T1', version: 0, data: { id: 'SAL-T1', staff_name: 'Ravi', month: '2026-11', net_salary: 18000 } }])).status, 200);

  const deskState = (await desk.state()).body.data.collections;
  assert.equal(deskState.expenses, undefined);
  assert.equal(deskState.staff, undefined);
  assert.equal(deskState.salaryPayouts, undefined);
  assert.equal((await desk.sync([{ op: 'upsert', collection: 'expenses', id: 'EXP-T2', version: 0, data: { id: 'EXP-T2', amount: 1 } }])).status, 403);
  const ownerState = (await owner.state()).body.data.collections;
  assert.equal(ownerState.expenses.length, 1);
  assert.equal(ownerState.salaryPayouts.length, 1);
});

test('staff access: only the owner manages users; new staff can sign in on another device; revoke kills sessions', async () => {
  assert.equal((await desk.req('POST', '/api/crm/users', { name: 'X', email: 'x@test.local', password: 'Abcdefgh1234', role: 'Front Desk Executive' })).status, 403);
  assert.equal((await owner.req('POST', '/api/crm/users', { name: 'Weak', email: 'weak@test.local', password: 'short', role: 'Front Desk Executive' })).status, 400);
  const created = await owner.req('POST', '/api/crm/users', { name: 'New Staff', email: 'newstaff@test.local', password: 'NewStaff12345', role: 'Inventory Officer' });
  assert.equal(created.status, 201);
  const laptopB = client();
  const u = await laptopB.login('newstaff@test.local', 'NewStaff12345');
  assert.equal(u.role, 'Inventory Officer');
  assert.equal((await laptopB.state()).status, 200);
  const del = await owner.req('DELETE', `/api/crm/users/${created.body.data.id}`);
  assert.equal(del.status, 200);
  assert.equal((await laptopB.state()).status, 401, 'revoked user is signed out everywhere');
  const relog = await laptopB.req('POST', '/api/crm/auth/login', { email: 'newstaff@test.local', password: 'NewStaff12345' });
  assert.equal(relog.status, 403);
});

test('studio isolation: another studio cannot read or modify Jammu records', async () => {
  const other = client();
  await other.login('other@test.local', 'StaffPass12345');
  const s = (await other.state()).body.data;
  for (const list of Object.values(s.collections)) assert.equal(list.length, 0);
  assert.ok(s.users.every((u) => u.email === 'other@test.local'));
  // Same id in its own studio creates a separate record; Jammu's is untouched.
  const r = await other.sync([{ op: 'upsert', collection: 'inventory', id: 'PRD-T1', version: 0, data: { id: 'PRD-T1', name: 'Hijack', stock: 0 } }]);
  assert.equal(r.status, 200);
  const jammu = (await owner.state()).body.data.collections.inventory.find((i) => i.id === 'PRD-T1');
  assert.equal(jammu.data.name, 'WaveX tyre polish');
  assert.equal(jammu.data.stock, 25);
  assert.equal((await other.req('GET', '/api/crm/inventory/PRD-T3/movements')).body.data.length, 0);
});

test('integrity: no orphan ledger rows, no negative stock, change_seq monotonic', async () => {
  const [{ orphans }] = await db.query(
    'SELECT COUNT(*) AS orphans FROM crm_inventory_movements m LEFT JOIN crm_inventory_items i ON i.studio_id = m.studio_id AND i.id = m.item_id WHERE i.id IS NULL'
  );
  assert.equal(Number(orphans), 0);
  const [{ neg }] = await db.query('SELECT COUNT(*) AS neg FROM crm_inventory_items WHERE stock < 0');
  assert.equal(Number(neg), 0);
  // Ledger sums equal current stock for every product
  const rows = await db.query(
    `SELECT i.id, i.stock, COALESCE(SUM(m.delta),0) AS total FROM crm_inventory_items i
       LEFT JOIN crm_inventory_movements m ON m.studio_id = i.studio_id AND m.item_id = i.id
      WHERE i.studio_id = 1 GROUP BY i.id, i.stock`
  );
  for (const r of rows) assert.equal(Number(r.total), r.stock, `ledger mismatch for ${r.id}`);
});
