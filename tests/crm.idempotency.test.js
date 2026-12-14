/**
 * Stage 2.5 — idempotency and duplicate prevention.
 * A retried or simultaneous identical request must never create a second
 * business transaction (invoice, job card, payment, membership, warranty,
 * stock movement, website booking).
 */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { resetDatabase, seedUsers, startServer, stopServer, client, OWNER, db, BASE } from './helpers.js';

let owner, desk, manager;

before(async () => {
  await resetDatabase();
  await seedUsers();
  await startServer();
  owner = client();
  desk = client();
  manager = client();
  await owner.login(OWNER.email, OWNER.password);
  await desk.login('desk@test.local', 'StaffPass12345');
  await manager.login('manager@test.local', 'StaffPass12345');
  const r = await owner.sync([{ op: 'upsert', collection: 'inventory', id: 'PRD-IDEM', version: 0, data: { id: 'PRD-IDEM', sku: 'WX-IDEM', name: 'WaveX Idem Wax', stock: 10, price: 500 } }]);
  assert.equal(r.status, 200);
});
after(async () => {
  await stopServer();
});

const key = (k) => ({ headers: { 'Idempotency-Key': k } });
const syncK = (c, k, ops) => c.req('POST', '/api/crm/sync', { ops }, key(k));
const numK = (c, kind, k) => c.req('POST', `/api/crm/numbers/${kind}`, undefined, key(k));
const stockOf = async (id) => (await db.query('SELECT stock FROM crm_inventory_items WHERE id = ?', [id]))[0].stock;
const movements = async (refId) => (await db.query('SELECT COUNT(*) AS n FROM crm_inventory_movements WHERE ref_id = ?', [refId]))[0].n;
const count = async (table, id) => (await db.query(`SELECT COUNT(*) AS n FROM ${table} WHERE id = ?`, [id]))[0].n;

test('retried save (same key): invoice + job card + stock movement are written exactly once', async () => {
  const jc = (await numK(desk, 'job_card', 'num-job_card-retry-test-1')).body.data.number;
  const ops = [
    { op: 'upsert', collection: 'jobCards', id: jc, version: 0, data: { id: jc, customer_name: 'Retry Client', service_name: 'Ceramic', total: 11800 } },
    { op: 'upsert', collection: 'invoices', id: 'INV-' + jc, version: 0, data: { id: 'INV-' + jc, job_id: jc, amount: 11800, status: 'UNPAID' } },
    { op: 'adjust_stock', id: 'PRD-IDEM', delta: -2, reason: 'JOB_CARD', ref_type: 'jobCard', ref_id: jc }
  ];
  const before = await stockOf('PRD-IDEM');
  const first = await syncK(desk, 'sync-retry-test-0001', ops);
  assert.equal(first.status, 200);
  assert.equal(first.body.replayed, false);
  // The response was "lost": the browser re-sends the identical request three times.
  for (let i = 0; i < 3; i++) {
    const again = await syncK(desk, 'sync-retry-test-0001', ops);
    assert.equal(again.status, 200, 'a retry succeeds instead of failing with "already exists"');
    assert.equal(again.body.replayed, true);
    assert.equal(again.headers.get('idempotent-replayed'), 'true');
    assert.deepEqual(again.body.data, first.body.data, 'the original result is returned');
  }
  assert.equal(await count('crm_job_cards', jc), 1);
  assert.equal(await count('crm_invoices', 'INV-' + jc), 1);
  assert.equal(await stockOf('PRD-IDEM'), before - 2, 'stock deducted once, not four times');
  assert.equal(await movements(jc), 1, 'one ledger row');
});

test('simultaneous identical requests (same key): exactly one executes, all get the same answer', async () => {
  const before = await stockOf('PRD-IDEM');
  const ops = [{ op: 'adjust_stock', id: 'PRD-IDEM', delta: -1, reason: 'USE', ref_type: 'test', ref_id: 'CONC-1' }];
  const res = await Promise.all(Array.from({ length: 12 }, () => syncK(desk, 'sync-concurrent-0001', ops)));
  assert.deepEqual([...new Set(res.map((r) => r.status))], [200]);
  assert.equal(res.filter((r) => r.body.replayed === false).length, 1, 'one original');
  assert.equal(res.filter((r) => r.body.replayed === true).length, 11, 'eleven replays');
  assert.equal(await stockOf('PRD-IDEM'), before - 1);
  assert.equal(await movements('CONC-1'), 1);
});

test('document numbers: a retried or simultaneous request for the same action gets the same number', async () => {
  for (const kind of ['invoice', 'job_card', 'warranty', 'membership']) {
    const k = `num-${kind}-action-0001`;
    const seq = [];
    for (let i = 0; i < 3; i++) seq.push((await numK(owner, kind, k)).body.data.number);
    const conc = await Promise.all(Array.from({ length: 8 }, () => numK(owner, kind, k)));
    const all = seq.concat(conc.map((r) => r.body.data.number));
    assert.equal(new Set(all).size, 1, `${kind}: one number for one action (${all[0]})`);
    const other = (await numK(owner, kind, `num-${kind}-action-0002`)).body.data.number;
    assert.notEqual(other, all[0], `${kind}: a new action gets a new number`);
    const issued = await db.query('SELECT COUNT(*) AS n FROM crm_document_numbers WHERE number IN (?, ?)', [all[0], other]);
    assert.equal(issued[0].n, 2, `${kind}: only two numbers issued for two actions`);
  }
});

test('a key cannot be reused for a different request or by a different user', async () => {
  const ops = [{ op: 'adjust_stock', id: 'PRD-IDEM', delta: 1, reason: 'STOCK_IN', ref_type: 'test', ref_id: 'MISMATCH' }];
  assert.equal((await syncK(owner, 'sync-mismatch-0001', ops)).status, 200);
  const changed = [{ ...ops[0], delta: 5 }];
  const r1 = await syncK(owner, 'sync-mismatch-0001', changed);
  assert.equal(r1.status, 422);
  assert.equal(r1.body.error.code, 'IDEMPOTENCY_MISMATCH');
  const r2 = await syncK(desk, 'sync-mismatch-0001', ops);
  assert.equal(r2.status, 422, "another user cannot replay someone else's result");
  assert.equal(await movements('MISMATCH'), 1);
  assert.equal((await syncK(owner, 'bad key!', ops)).status, 400);
});

test('a failed request is not remembered: the same key can succeed after the cause is fixed', async () => {
  await owner.sync([{ op: 'upsert', collection: 'inventory', id: 'PRD-EMPTY', version: 0, data: { id: 'PRD-EMPTY', sku: 'WX-EMPTY', name: 'Empty', stock: 0 } }]);
  const ops = [{ op: 'adjust_stock', id: 'PRD-EMPTY', delta: -1, reason: 'USE', ref_type: 'test', ref_id: 'FAILFIRST' }];
  const fail = await syncK(desk, 'sync-failfirst-0001', ops);
  assert.notEqual(fail.status, 200, 'not enough stock');
  await owner.sync([{ op: 'adjust_stock', id: 'PRD-EMPTY', delta: 3, reason: 'STOCK_IN' }]);
  const ok = await syncK(desk, 'sync-failfirst-0001', ops);
  assert.equal(ok.status, 200);
  assert.equal(ok.body.replayed, false);
  assert.equal(await stockOf('PRD-EMPTY'), 2);
});

test('an issued number belongs to one record: a second warranty / membership with it is rejected', async () => {
  const cert = (await numK(owner, 'warranty', 'num-warranty-bind-0001')).body.data.number;
  const w = (id) => ({ op: 'upsert', collection: 'warranties', id, version: 0, data: { id, cert_no: cert, customer_name: 'Bind Client', service_type: 'PPF' } });
  assert.equal((await owner.sync([w('W-BIND-1')])).status, 200);
  const dup = await owner.sync([w('W-BIND-2')]);
  assert.equal(dup.status, 409);
  assert.equal(dup.body.error.code, 'DUPLICATE_NUMBER');
  assert.equal(await count('crm_warranties', 'W-BIND-2'), 0, 'nothing saved for the duplicate');
  const reg = await db.query('SELECT record_id FROM crm_document_numbers WHERE number = ?', [cert]);
  assert.equal(reg[0].record_id, 'W-BIND-1');

  const pass = (await numK(manager, 'membership', 'num-membership-bind-0001')).body.data.number;
  const m = (id) => ({ op: 'upsert', collection: 'memberships', id, version: 0, data: { id, member_no: pass, customer_name: 'Bind Member', washes_remaining: 4 } });
  assert.equal((await manager.sync([m('M-BIND-1')])).status, 200);
  assert.equal((await manager.sync([m('M-BIND-2')])).status, 409);
  // Editing the owning record keeps working.
  const cur = (await owner.state()).body.data.collections.memberships.find((x) => x.id === 'M-BIND-1');
  const edit = await owner.sync([{ op: 'upsert', collection: 'memberships', id: 'M-BIND-1', version: cur.version, data: { ...cur.data, washes_remaining: 3 } }]);
  assert.equal(edit.status, 200);
  // Moving another record onto a taken number is also rejected.
  const other = (await numK(owner, 'warranty', 'num-warranty-bind-0002')).body.data.number;
  await owner.sync([{ op: 'upsert', collection: 'warranties', id: 'W-BIND-3', version: 0, data: { id: 'W-BIND-3', cert_no: other, customer_name: 'X' } }]);
  const w3 = (await owner.state()).body.data.collections.warranties.find((x) => x.id === 'W-BIND-3');
  const steal = await owner.sync([{ op: 'upsert', collection: 'warranties', id: 'W-BIND-3', version: w3.version, data: { ...w3.data, cert_no: cert } }]);
  assert.equal(steal.status, 409);
});

test('historical (device-generated) numbers are not blocked by the register', async () => {
  const h = (id) => ({ op: 'upsert', collection: 'warranties', id, version: 0, data: { id, cert_no: 'TDC-WR-2026-4821', customer_name: 'Old ' + id } });
  assert.equal((await owner.sync([h('W-HIST-1')])).status, 200);
  assert.equal((await owner.sync([h('W-HIST-2')])).status, 200, 'two old devices may have produced the same random number; both are kept for review');
});

test('payment: marking an invoice PAID twice never applies twice', async () => {
  const inv = (await numK(desk, 'invoice', 'num-invoice-pay-0001')).body.data.number;
  await desk.sync([{ op: 'upsert', collection: 'invoices', id: inv, version: 0, data: { id: inv, amount: 35400, status: 'UNPAID', payment_mode: 'Pending' } }]);
  const cur = (await desk.state()).body.data.collections.invoices.find((x) => x.id === inv);
  const pay = [{ op: 'upsert', collection: 'invoices', id: inv, version: cur.version, data: { ...cur.data, status: 'PAID', payment_mode: 'UPI' } }];
  // Retry of the same click (same key): replayed, success.
  const a = await syncK(desk, 'sync-pay-0001', pay);
  const b = await syncK(desk, 'sync-pay-0001', pay);
  assert.equal(a.status, 200);
  assert.equal(b.status, 200);
  assert.equal(b.body.replayed, true);
  // A second, separate submission based on the old version is refused.
  const c = await syncK(desk, 'sync-pay-0002', pay);
  assert.equal(c.status, 409);
  const audit = await db.query("SELECT COUNT(*) AS n FROM crm_audit_log WHERE collection = 'invoices' AND record_id = ? AND action = 'UPDATE'", [inv]);
  assert.equal(audit[0].n, 1, 'one payment update in the audit trail');
  // Salary payout (a payment record) retried with the same key: one record.
  const payout = [{ op: 'upsert', collection: 'salaryPayouts', id: 'PAY-IDEM-1', version: 0, data: { id: 'PAY-IDEM-1', staff_id: 'S1', amount: 18000, month: '2026-12' } }];
  assert.equal((await syncK(owner, 'sync-payout-0001', payout)).status, 200);
  assert.equal((await syncK(owner, 'sync-payout-0001', payout)).body.replayed, true);
  assert.equal(await count('crm_salary_payouts', 'PAY-IDEM-1'), 1);
});

test('website booking submitted repeatedly (double click / retry): one booking, one lead, same reference', async () => {
  const body = {
    service_slug: 'ppf', date: '2027-02-10', time: '12:00',
    vehicle: { type: 'car', brand: 'Hyundai', model: 'Creta', registration: 'JK02DBL1' },
    customer: { name: 'Double Clicker', phone: '+91 98765 11111', email: '' }
  };
  const post = () => fetch(BASE + '/api/appointments', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const res = await Promise.all([post(), post(), post()]);
  const later = await post();
  const all = [...res, later];
  assert.deepEqual([...new Set(all.map((r) => r.status))], [201]);
  const refs = await Promise.all(all.map(async (r) => (await r.json()).data.ref));
  assert.equal(new Set(refs).size, 1, 'same reference returned every time');
  const rows = await db.query("SELECT ref FROM appointments WHERE date = '2027-02-10' AND time = '12:00:00'");
  assert.equal(rows.length, 1, 'one slot used, not four');
  assert.equal(await count('crm_leads', refs[0]), 1);
  // A different customer can still book the second place in that slot.
  const other = await fetch(BASE + '/api/appointments', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...body, customer: { name: 'Someone Else', phone: '9876522222' } }) });
  assert.equal(other.status, 201);
});

test('old idempotency keys are purged after the retention period', async () => {
  const { purgeIdempotencyKeys } = await import('../api/src/crm/idempotency.js');
  await db.query("UPDATE crm_idempotency_keys SET created_at = UTC_TIMESTAMP(3) - INTERVAL 8 DAY WHERE idem_key = 'sync-retry-test-0001'");
  assert.ok((await purgeIdempotencyKeys()) >= 1);
  const left = await db.query("SELECT COUNT(*) AS n FROM crm_idempotency_keys WHERE idem_key = 'sync-retry-test-0001'");
  assert.equal(left[0].n, 0);
});
