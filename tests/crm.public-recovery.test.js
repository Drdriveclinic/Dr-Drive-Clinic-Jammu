import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'crypto';
import { execFileSync } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { resetDatabase, seedUsers, startServer, stopServer, client, OWNER, db, BASE } from './helpers.js';

let owner, desk;

before(async () => {
  await resetDatabase();
  await seedUsers();
  await startServer();
  owner = client();
  desk = client();
  await owner.login(OWNER.email, OWNER.password);
  await desk.login('desk@test.local', 'StaffPass12345');
});
after(async () => {
  await stopServer();
});

test('website enquiry → CRM lead in the database, visible to staff', async () => {
  const start = (await desk.state()).body.data.cursor;
  const res = await fetch(BASE + '/api/leads', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Website Visitor', phone: '9797431931', email: 'v@example.com', service_slug: 'ppf', message: 'Quote for PPF' })
  });
  assert.equal(res.status, 201);
  const { data } = await res.json();
  const ch = (await desk.changes(start)).body.data.changes;
  const lead = ch.leads.find((l) => l.id === data.lead_id);
  assert.ok(lead, 'lead synced to CRM');
  assert.equal(lead.data.stage, 'NEW');
  assert.equal(lead.data.phone, '9797431931');
});

test('website booking → appointment + CRM lead in one transaction; slot capacity enforced', async () => {
  const body = (n) => ({
    service_slug: 'ppf', date: '2027-01-15', time: '11:00',
    vehicle: { type: 'car', brand: 'Toyota', model: 'Fortuner', registration: 'JK02AB' + n },
    customer: { name: 'Booker ' + n, phone: '98765432' + String(10 + n), email: '' }
  });
  const results = await Promise.all([1, 2, 3].map((n) => fetch(BASE + '/api/appointments', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body(n)) })));
  const statuses = results.map((r) => r.status).sort();
  assert.deepEqual(statuses, [201, 201, 409], 'capacity 2 per slot even under concurrency');
  const appts = await db.query("SELECT ref, lead_id FROM appointments WHERE date = '2027-01-15'");
  assert.equal(appts.length, 2);
  const leads = (await owner.state()).body.data.collections.leads;
  for (const a of appts) assert.ok(leads.some((l) => l.id === a.lead_id && l.data.source === 'ONLINE_BOOKING'));
  // Public ICS shows no personal data
  const ics = await (await fetch(`${BASE}/api/appointments/${appts[0].ref}/ics`)).text();
  assert.match(ics, /BEGIN:VCALENDAR/);
  assert.ok(!ics.includes('98765432'));
});

test('website membership request → CRM lead', async () => {
  const res = await fetch(BASE + '/crm/api/memberships/create', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ customer_name: 'Club Member', phone: '9419000000', plan_name: 'Signature Wash Club', billing_cycle: 'Monthly', price: 2999 })
  });
  assert.equal(res.status, 200);
  const j = await res.json();
  const leads = (await owner.state()).body.data.collections.leads;
  assert.ok(leads.some((l) => l.id === j.member_no && l.data.source === 'VIP_MEMBERSHIP'));
});

function legacySnapshot() {
  const master = {
    _migration_v2026_12_08_purge_all_dummy: true,
    inventory: [
      { id: 1733000000001, sku: 'WX-001', name: 'WaveX tyre polish', category: 'Tyre Care', stock: 7, unit: 'Units', cost: 120, price: 250 },
      { id: 1733000000002, sku: 'WX-002', name: 'WaveX Brush', category: 'Tools', stock: 3, unit: 'Units', cost: 80, price: 150 },
      { id: 1733000000099, sku: 'SRV-1', name: 'Same SKU as server', stock: 1 }
    ],
    customers: [
      { id: 'CUST-OLD-1', name: 'Old Customer', phone: '9000000001', vehicles: [] },
      { id: 'CUST-OLD-2', name: 'Same phone as server', phone: '+91 90000 00099', vehicles: [] }
    ],
    invoices: [{ id: 'INV-2026-999', customer_name: 'Synthetic Test Client', phone: '9000000001', amount: 11800, status: 'PAID', date: '2026-11-20', items: [{ name: 'Ceramic Wash', price: 11800, qty: 1 }] }],
    jobCards: [{ id: 'JC-2026-041', customer_name: 'Synthetic Test Client', total_amount: 11800, payment_status: 'PAID' }],
    leads: [{ id: 'SRV-LEAD', customer_name: 'Changed on device', phone: '9000000002', stage: 'WON' }],
    users: [{ id: 'master-owner', isMaster: true, email: 'care@thedriveclinic.com' }, { id: 5, name: 'Old Staff', email: 'old@x.com', password: 'plaintext123', role: 'Front Desk Executive', status: 'ACTIVE' }]
  };
  return JSON.stringify({ captured_at: '2026-12-12T00:00:00Z', device_label: 'Front desk laptop', tdc_crm_master_state: JSON.stringify(master), tdc_crm_leads: JSON.stringify([{ id: 'SRV-LEAD-IDENT', customer_name: 'Identical', phone: '9000000003', stage: 'NEW' }]) });
}

test('recovery: device upload is stored verbatim with matching SHA-256 and classified without touching live data', async () => {
  // Server already has: a product with SKU SRV-1, a customer with phone 9000000099, a lead SRV-LEAD (different), a lead SRV-LEAD-IDENT (identical)
  await owner.sync([
    { op: 'upsert', collection: 'inventory', id: 'PRD-SRV', version: 0, data: { id: 'PRD-SRV', sku: 'SRV-1', name: 'Server product', stock: 5 } },
    { op: 'upsert', collection: 'customers', id: 'CUST-SRV', version: 0, data: { id: 'CUST-SRV', name: 'Server customer', phone: '9000000099' } },
    { op: 'upsert', collection: 'leads', id: 'SRV-LEAD', version: 0, data: { id: 'SRV-LEAD', customer_name: 'Server version', phone: '9000000002', stage: 'CONTACTED' } },
    { op: 'upsert', collection: 'leads', id: 'SRV-LEAD-IDENT', version: 0, data: { id: 'SRV-LEAD-IDENT', customer_name: 'Identical', phone: '9000000003', stage: 'NEW' } }
  ]);
  const before = (await owner.state()).body.data;

  const raw = legacySnapshot();
  assert.equal((await desk.req('POST', '/api/crm/recovery/upload', { raw })).status, 403, 'staff cannot upload');
  const up = await owner.req('POST', '/api/crm/recovery/upload', { raw, device_label: 'Front desk laptop' });
  assert.equal(up.status, 201, JSON.stringify(up.body));
  assert.equal(up.body.data.sha256, crypto.createHash('sha256').update(raw, 'utf8').digest('hex'));
  const [stored] = await db.query('SELECT raw_payload, sha256 FROM crm_device_uploads WHERE id = ?', [up.body.data.upload_id]);
  assert.equal(stored.raw_payload, raw, 'raw upload kept verbatim');
  assert.ok(!stored.raw_payload.includes('"password_hash"'));
  // Device fingerprint = what the browser computes from its own storage keys (used before removal).
  const parsedRaw = JSON.parse(raw);
  const deviceSnap = { tdc_crm_master_state: parsedRaw.tdc_crm_master_state, tdc_crm_leads: parsedRaw.tdc_crm_leads };
  const uploadsList = (await owner.req('GET', '/api/crm/recovery/uploads')).body.data;
  const listed = uploadsList.find((u) => u.id === up.body.data.upload_id);
  assert.equal(listed.content_sha256, crypto.createHash('sha256').update(JSON.stringify(deviceSnap), 'utf8').digest('hex'));
  assert.ok(listed.summary.pending > 0, 'reconciliation not complete yet');
  // Re-uploading the same data is idempotent
  const again = await owner.req('POST', '/api/crm/recovery/upload', { raw });
  assert.equal(again.body.data.upload_id, up.body.data.upload_id);
  assert.equal(again.body.data.duplicate_upload, true);

  const items = (await owner.req('GET', `/api/crm/recovery/uploads/${up.body.data.upload_id}/items`)).body.data;
  const cls = Object.fromEntries(items.map((i) => [`${i.collection}:${i.record_id}`, i.classification]));
  assert.equal(cls['inventory:1733000000001'], 'NEW');
  assert.equal(cls['inventory:1733000000099'], 'DUPLICATE'); // same SKU
  assert.equal(cls['customers:CUST-OLD-2'], 'DUPLICATE'); // same phone
  assert.equal(cls['leads:SRV-LEAD'], 'CONFLICT');
  assert.equal(cls['leads:SRV-LEAD-IDENT'], 'IDENTICAL');
  assert.equal(cls['invoices:INV-2026-999'], 'NEW');

  // Nothing written to live tables yet
  const mid = (await owner.state()).body.data;
  assert.equal(JSON.stringify(mid.collections), JSON.stringify(before.collections));

  // Import all NEW
  const imp = await owner.req('POST', `/api/crm/recovery/uploads/${up.body.data.upload_id}/import-new`, {});
  assert.equal(imp.status, 200);
  assert.equal(imp.body.data.imported, 5); // 2 products, 1 customer, 1 invoice, 1 job card
  const afterImport = (await owner.state()).body.data.collections;
  const hist = afterImport.invoices.find((i) => i.id === 'INV-2026-999');
  assert.equal(hist.data.amount, 11800, 'historical invoice preserved exactly');
  assert.equal(hist.data.status, 'PAID');
  const polish = afterImport.inventory.find((i) => String(i.id) === '1733000000001');
  assert.equal(polish.data.stock, 7);
  const [mv] = await db.query("SELECT reason, delta FROM crm_inventory_movements WHERE item_id = '1733000000001'");
  assert.equal(mv.reason, 'RECOVERY_IMPORT');
  assert.equal(mv.delta, 7);

  // Conflict: keep server → server unchanged
  const conflictItem = items.find((i) => i.record_id === 'SRV-LEAD');
  assert.equal((await owner.req('POST', `/api/crm/recovery/items/${conflictItem.id}/resolve`, { action: 'import' })).status, 400, 'cannot plain-import a conflict');
  assert.equal((await owner.req('POST', `/api/crm/recovery/items/${conflictItem.id}/resolve`, { action: 'keep_server' })).status, 200);
  const lead = (await owner.state()).body.data.collections.leads.find((l) => l.id === 'SRV-LEAD');
  assert.equal(lead.data.customer_name, 'Server version');

  // Duplicate product: import as copy (gets suffixed id + sku), original untouched
  const dupItem = items.find((i) => i.record_id === '1733000000099');
  assert.equal((await owner.req('POST', `/api/crm/recovery/items/${dupItem.id}/resolve`, { action: 'import_copy' })).status, 200);
  const inv = (await owner.state()).body.data.collections.inventory;
  assert.ok(inv.some((i) => i.id === `1733000000099-D${up.body.data.upload_id}`));
  assert.equal(inv.find((i) => i.id === 'PRD-SRV').data.name, 'Server product');

  // Upload stays PENDING_REVIEW until everything is decided; raw kept
  const ups = (await owner.req('GET', '/api/crm/recovery/uploads')).body.data;
  assert.equal(ups[0].status, 'PENDING_REVIEW');
  assert.equal(ups[0].summary.pending, 1); // CUST-OLD-2 duplicate still awaiting a decision
});

test('recovery: two DIFFERENT records with the same old number on one device are both kept for review', async () => {
  const a = { id: 'INV-2026-555', customer_name: 'First Client', amount: 323, status: 'PAID', date: '2026-11-02' };
  const b = { id: 'INV-2026-555', customer_name: 'Second Client', amount: 11800, status: 'UNPAID', date: '2026-11-09' };
  const master = { invoices: [a, b, { ...a }] }; // a is also stored twice, identically
  const raw = JSON.stringify({ captured_at: '2026-12-14T00:00:00Z', device_label: 'Same-number device', tdc_crm_master_state: JSON.stringify(master) });
  const up = await owner.req('POST', '/api/crm/recovery/upload', { raw, device_label: 'Same-number device' });
  assert.equal(up.status, 201);
  const uid = up.body.data.upload_id;
  const items = (await owner.req('GET', `/api/crm/recovery/uploads/${uid}/items`)).body.data.filter((i) => i.record_id === 'INV-2026-555');
  assert.equal(items.length, 2, 'both different records listed; the identical repeat is not listed twice');
  const first = items.find((i) => i.classification === 'NEW');
  const second = items.find((i) => i.classification === 'DUPLICATE');
  assert.equal(first.device_data.amount, 323);
  assert.equal(second.device_data.amount, 11800);
  assert.match(second.reason, /2 different records numbered INV-2026-555/);
  assert.equal((await owner.req('POST', `/api/crm/recovery/uploads/${uid}/import-new`)).status, 200);
  const imp = await owner.req('POST', `/api/crm/recovery/items/${second.id}/resolve`, { action: 'import' });
  assert.equal(imp.status, 409, 'cannot take the number already used by the first record');
  assert.equal((await owner.req('POST', `/api/crm/recovery/items/${second.id}/resolve`, { action: 'import_copy' })).status, 200);
  const inv = (await owner.state()).body.data.collections.invoices;
  const kept1 = inv.find((i) => i.id === 'INV-2026-555');
  const kept2 = inv.find((i) => i.id === `INV-2026-555-D${uid}`);
  assert.equal(kept1.data.amount, 323);
  assert.equal(kept1.data.customer_name, 'First Client');
  assert.equal(kept2.data.amount, 11800);
  assert.equal(kept2.data._recovered_from.original_id, 'INV-2026-555');
  const list = (await owner.req('GET', '/api/crm/recovery/uploads')).body.data.find((u) => u.id === uid);
  assert.equal(list.summary.pending, 0, 'reconciliation complete');
});

test('recovery: the same old invoice number on DIFFERENT devices is never overwritten; both invoices are kept', async () => {
  const dev = (label, inv) => JSON.stringify({ captured_at: '2026-12-15T00:00:00Z', device_label: label, tdc_crm_master_state: JSON.stringify({ invoices: [inv] }) });
  const onA = { id: 'INV-2026-777', customer_name: 'Laptop Client', amount: 323, status: 'PAID', date: '2026-11-03', items: [{ name: 'Foam Wash', price: 323, qty: 1 }] };
  const onB = { id: 'INV-2026-777', customer_name: 'Phone Client', amount: 11800, status: 'PAID', date: '2026-11-21', items: [{ name: 'Ceramic', price: 11800, qty: 1 }] };
  // Device A first: new, imported as-is (original number kept).
  const upA = (await owner.req('POST', '/api/crm/recovery/upload', { raw: dev('Laptop A', onA), device_label: 'Laptop A' })).body.data;
  await owner.req('POST', `/api/crm/recovery/uploads/${upA.upload_id}/import-new`);
  // Device B: same number, different invoice -> CONFLICT, nothing written yet.
  const upB = (await owner.req('POST', '/api/crm/recovery/upload', { raw: dev('Phone B', onB), device_label: 'Phone B' })).body.data;
  const itemB = (await owner.req('GET', `/api/crm/recovery/uploads/${upB.upload_id}/items`)).body.data.find((i) => i.record_id === 'INV-2026-777');
  assert.equal(itemB.classification, 'CONFLICT');
  assert.equal(itemB.server_data.amount, 323, 'reviewer sees the server version');
  assert.equal(itemB.device_data.amount, 11800, 'and the device version side by side');
  let live = (await owner.state()).body.data.collections.invoices.find((i) => i.id === 'INV-2026-777');
  assert.equal(live.data.amount, 323, 'upload alone never overwrites');
  // Import-all-new must not touch a conflict.
  await owner.req('POST', `/api/crm/recovery/uploads/${upB.upload_id}/import-new`);
  live = (await owner.state()).body.data.collections.invoices.find((i) => i.id === 'INV-2026-777');
  assert.equal(live.data.amount, 323);
  // Staff cannot decide; a manager cannot replace; the copy keeps both.
  assert.equal((await desk.req('POST', `/api/crm/recovery/items/${itemB.id}/resolve`, { action: 'import_copy' })).status, 403);
  assert.equal((await owner.req('POST', `/api/crm/recovery/items/${itemB.id}/resolve`, { action: 'import' })).status, 400, '"import" is not offered for a conflict');
  assert.equal((await owner.req('POST', `/api/crm/recovery/items/${itemB.id}/resolve`, { action: 'import_copy' })).status, 200);
  const all = (await owner.state()).body.data.collections.invoices;
  const a = all.find((i) => i.id === 'INV-2026-777');
  const b = all.find((i) => i.id === `INV-2026-777-D${upB.upload_id}`);
  assert.equal(a.data.amount, 323);
  assert.equal(a.data.customer_name, 'Laptop Client');
  assert.deepEqual(a.data.items, onA.items);
  assert.equal(b.data.amount, 11800);
  assert.equal(b.data.customer_name, 'Phone Client');
  assert.deepEqual(b.data.items, onB.items);
  assert.equal(b.data._recovered_from.original_id, 'INV-2026-777');
  // A third device holding an exact copy of A's invoice: recognised, nothing to do.
  const upC = (await owner.req('POST', '/api/crm/recovery/upload', { raw: dev('Tablet C', onA), device_label: 'Tablet C' })).body.data;
  const itemC = (await owner.req('GET', `/api/crm/recovery/uploads/${upC.upload_id}/items`)).body.data.find((i) => i.record_id === 'INV-2026-777');
  assert.equal(itemC.classification, 'IDENTICAL');
  assert.equal(itemC.status, 'RESOLVED');
  // Every decision is in the audit log.
  const auditRows = await db.query("SELECT action FROM crm_audit_log WHERE action LIKE 'RECOVERY_%' AND record_id LIKE 'INV-2026-777%'");
  assert.ok(auditRows.some((r) => r.action === 'RECOVERY_IMPORT_COPY'));
});

test('legacy server JSON import: idempotent, never overwrites, keeps files', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tdc-legacy-'));
  const leads = [{ id: 55500, ref: 'DRC-55500', customer_name: 'Jasbir Singh', phone: '9797431931', service_name: 'PPF', source: 'ONLINE_BOOKING', stage: 'BAY_SCHEDULED', created_at: '2026-12-11 08:00:00' }];
  const appts = [
    { ref: 'DRC-55500', date: '2026-12-11', time: '10:00:00', service_slug: 'ppf', service_name: 'PPF', customer_name: 'Jasbir Singh', customer_phone: '9797431931' },
    { ref: 'DRC-33185', date: '2026-12-12', time: '12:00:00', service_slug: 'ceramic-coating', service_name: 'CERAMIC', customer_name: 'Another', customer_phone: '9797000000' }
  ];
  fs.writeFileSync(path.join(dir, 'leads.json'), JSON.stringify(leads));
  fs.writeFileSync(path.join(dir, 'appointments.json'), JSON.stringify(appts));
  const run = () => JSON.parse(execFileSync(process.execPath, ['api/scripts/import-legacy-json.js', dir], { env: process.env, encoding: 'utf8' }));
  const first = run();
  assert.deepEqual(first.imported.sort(), ['DRC-33185', 'DRC-55500']);
  const second = run();
  assert.equal(second.imported.length, 0);
  assert.equal(second.skipped_existing.length, 3);
  assert.ok(fs.existsSync(path.join(dir, 'leads.json')));
  const crmLeads = (await owner.state()).body.data.collections.leads;
  assert.equal(crmLeads.find((l) => l.id === 'DRC-55500').data.stage, 'BAY_SCHEDULED');
});
