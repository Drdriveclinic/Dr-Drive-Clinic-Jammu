/**
 * Central CRM data service. Every read and write of CRM business data goes
 * through here, scoped to the authenticated user's studio.
 *
 * Concurrency model
 *  - Each record carries a `version`. Updates/deletes must quote the version
 *    they were based on; a mismatch is a conflict (HTTP 409) and nothing in
 *    the batch is written (one transaction per batch).
 *  - Stock is changed only by atomic delta operations (adjust_stock /
 *    set_stock) executed under a row lock, each writing a ledger row.
 *  - Every write transaction takes the next per-studio `change_seq`. The
 *    counter row stays locked until commit, so sequence order == commit order
 *    and devices polling `/changes?since=N` can never miss a committed write.
 */
import db from '../db.js';
import { audit } from './audit.js';
import { HttpError } from './auth.js';
import { COLLECTIONS, canAccess, isPrivileged } from './collections.js';
import { runIdempotent } from './idempotency.js';

const MAX_RECORD_BYTES = 200 * 1024;

export class ConflictError extends HttpError {
  constructor(details, message) {
    super(409, details.code || 'CONFLICT', message || 'This record was changed by someone else.');
    this.details = details;
  }
}

function parseData(raw) {
  if (raw && typeof raw === 'object') return raw;
  try {
    return JSON.parse(raw);
  } catch {
    return {};
  }
}

function rowToRecord(collection, row) {
  const data = parseData(row.data);
  data.id = coerceId(data.id, row.id);
  if (collection === 'inventory') data.stock = row.stock;
  return data;
}

/** Keep numeric ids numeric for the UI (it compares with String() anyway). */
function coerceId(original, rowId) {
  if (original !== undefined && original !== null && String(original) === rowId) return original;
  return rowId;
}

async function readCursor(conn, studioId) {
  const [rows] = await conn.execute("SELECT value FROM crm_counters WHERE studio_id = ? AND name = 'change_seq'", [studioId]);
  return rows.length ? Number(rows[0].value) : 0;
}

/** Allocates the next change sequence and locks the counter row until commit. */
async function nextChangeSeq(conn, studioId) {
  const [res] = await conn.execute(
    "UPDATE crm_counters SET value = LAST_INSERT_ID(value + 1) WHERE studio_id = ? AND name = 'change_seq'",
    [studioId]
  );
  if (res.affectedRows !== 1) throw new Error(`change_seq counter missing for studio ${studioId}`);
  const [[{ seq }]] = await conn.query('SELECT LAST_INSERT_ID() AS seq');
  return Number(seq);
}

// ------------------------------------------------------------------ reads --

export async function getState(user, studioId) {
  return db.withTransaction(async (conn) => {
    const cursor = await readCursor(conn, studioId);
    const collections = {};
    for (const [name, cfg] of Object.entries(COLLECTIONS)) {
      if (!canAccess(user, name)) continue;
      const stockCol = name === 'inventory' ? ', stock' : '';
      const [rows] = await conn.execute(
        `SELECT id, version, data${stockCol} FROM ${cfg.table}
          WHERE studio_id = ? AND deleted_at IS NULL AND change_seq <= ?
          ORDER BY created_at ${cfg.order}, id ${cfg.order}`,
        [studioId, cursor]
      );
      collections[name] = rows.map((r) => ({ id: r.id, version: r.version, data: rowToRecord(name, r) }));
    }
    return { cursor, collections };
  });
}

export async function getChanges(user, studioId, since) {
  const sinceSeq = Math.max(0, Number(since) || 0);
  return db.withTransaction(async (conn) => {
    const cursor = await readCursor(conn, studioId);
    const changes = {};
    if (cursor > sinceSeq) {
      for (const [name, cfg] of Object.entries(COLLECTIONS)) {
        if (!canAccess(user, name)) continue;
        const stockCol = name === 'inventory' ? ', stock' : '';
        const [rows] = await conn.execute(
          `SELECT id, version, data, deleted_at${stockCol} FROM ${cfg.table}
            WHERE studio_id = ? AND change_seq > ? AND change_seq <= ?
            ORDER BY change_seq ASC`,
          [studioId, sinceSeq, cursor]
        );
        if (rows.length) {
          changes[name] = rows.map((r) => ({
            id: r.id,
            version: r.version,
            deleted: !!r.deleted_at,
            data: r.deleted_at ? null : rowToRecord(name, r)
          }));
        }
      }
    }
    return { cursor, changes };
  });
}

// ----------------------------------------------------------------- writes --

function cleanRecord(op) {
  const data = op.data;
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new HttpError(400, 'VALIDATION', `Record ${op.collection}/${op.id} has no data.`);
  }
  const copy = { ...data, id: data.id ?? op.id };
  if (String(copy.id) !== String(op.id)) throw new HttpError(400, 'VALIDATION', 'Record id does not match operation id.');
  const json = JSON.stringify(copy);
  if (Buffer.byteLength(json) > MAX_RECORD_BYTES) throw new HttpError(413, 'RECORD_TOO_LARGE', 'Record is too large.');
  return copy;
}

function colsFor(collection, data) {
  return COLLECTIONS[collection].columns(data);
}

async function lockRow(conn, cfg, studioId, id, extra = '') {
  const [rows] = await conn.execute(
    `SELECT id, version, data, deleted_at${extra} FROM ${cfg.table} WHERE studio_id = ? AND id = ? FOR UPDATE`,
    [studioId, id]
  );
  return rows[0] || null;
}

function conflict(collection, id, row, reason) {
  return new ConflictError(
    {
      code: 'CONFLICT',
      collection,
      id,
      reason,
      server: row && !row.deleted_at ? { version: row.version, data: rowToRecord(collection, row) } : null
    },
    reason
  );
}

const PROTECTED_INVOICE_FIELDS = ['amount', 'items', 'customer_name', 'phone', 'vehicle_reg', 'vehicle_model', 'date'];

function assertInvoiceEditAllowed(user, before, after, isDelete) {
  if (isPrivileged(user)) return;
  if (isDelete) throw new HttpError(403, 'FORBIDDEN', 'Only the owner or a studio manager can delete an invoice.');
  if (String(before.status || '').toUpperCase() !== 'PAID') return;
  for (const f of PROTECTED_INVOICE_FIELDS) {
    if (JSON.stringify(before[f] ?? null) !== JSON.stringify(after[f] ?? null)) {
      throw new HttpError(403, 'INVOICE_LOCKED', `Invoice ${before.id} is PAID. Only the owner or a studio manager can change its ${f}.`);
    }
  }
}

async function insertMovement(conn, { studioId, itemId, delta, before, after, reason, refType, refId, note, userId }) {
  await conn.execute(
    `INSERT INTO crm_inventory_movements (studio_id, item_id, delta, stock_before, stock_after, reason, ref_type, ref_id, note, user_id)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [studioId, itemId, delta, before, after, String(reason).slice(0, 32), refType ? String(refType).slice(0, 32) : null, refId ? String(refId).slice(0, 80) : null, note ? String(note).slice(0, 255) : null, userId]
  );
}

function wholeNonNegative(v) {
  const n = Math.round(Number(v));
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

// Field that holds the centrally issued document number, per collection.
const NUMBER_FIELD = { invoices: 'id', jobCards: 'id', warranties: 'cert_no', memberships: 'member_no' };

/**
 * A centrally issued number belongs to exactly one record. The first record
 * saved with it claims it; any other record using it is rejected (409).
 * Numbers not in the register (historical, device-generated) are not checked.
 */
async function bindDocumentNumber(conn, studioId, collection, id, data) {
  const field = NUMBER_FIELD[collection];
  if (!field) return;
  const number = field === 'id' ? id : data[field];
  if (number === undefined || number === null || number === '') return;
  const [rows] = await conn.execute(
    'SELECT collection, record_id FROM crm_document_numbers WHERE studio_id = ? AND number = ? FOR UPDATE',
    [studioId, String(number)]
  );
  if (!rows.length) return;
  const reg = rows[0];
  if (reg.collection !== collection) {
    throw new HttpError(409, 'DUPLICATE_NUMBER', `${number} was issued for ${reg.collection}, not ${collection}. Nothing was saved.`);
  }
  if (reg.record_id === null) {
    await conn.execute('UPDATE crm_document_numbers SET record_id = ?, bound_at = UTC_TIMESTAMP(3) WHERE studio_id = ? AND number = ?', [
      id,
      studioId,
      String(number)
    ]);
    return;
  }
  if (String(reg.record_id) !== id) {
    throw new HttpError(409, 'DUPLICATE_NUMBER', `${number} is already used by another ${collection} record. Nothing was saved.`);
  }
}

/**
 * Inserts or updates one record inside an open transaction.
 * Exposed for the recovery importer, which runs its own transaction.
 */
export async function upsertInTx(conn, { user, studioId, seq, ip }, op) {
  const cfg = COLLECTIONS[op.collection];
  const id = String(op.id);
  const isInventory = op.collection === 'inventory';
  const row = await lockRow(conn, cfg, studioId, id, isInventory ? ', stock' : '');
  const data = cleanRecord(op);
  const baseVersion = op.version ? Number(op.version) : 0;

  if (!baseVersion) {
    // CREATE (or re-create a previously deleted id)
    if (row && !row.deleted_at) throw conflict(op.collection, id, row, `${op.collection} record ${id} already exists.`);
    await bindDocumentNumber(conn, studioId, op.collection, id, data);
    if (isInventory) data.stock = wholeNonNegative(data.stock);
    const cols = colsFor(op.collection, data);
    if (isInventory) cols.stock = data.stock;
    const json = JSON.stringify(data);
    if (row) {
      const setCols = Object.keys(cols).map((c) => `${c} = ?`).join(', ');
      await conn.execute(
        `UPDATE ${cfg.table} SET data = ?, ${setCols}, version = version + 1, change_seq = ?, deleted_at = NULL, updated_by = ?
          WHERE studio_id = ? AND id = ?`,
        [json, ...Object.values(cols), seq, user.id, studioId, id]
      );
    } else {
      const names = Object.keys(cols);
      await conn.execute(
        `INSERT INTO ${cfg.table} (studio_id, id, version, change_seq, data, ${names.join(', ')}, created_by, updated_by)
         VALUES (?, ?, 1, ?, ?, ${names.map(() => '?').join(', ')}, ?, ?)`,
        [studioId, id, seq, json, ...Object.values(cols), user.id, user.id]
      );
    }
    if (isInventory && data.stock > 0) {
      await insertMovement(conn, { studioId, itemId: id, delta: data.stock, before: 0, after: data.stock, reason: op.stockReason || 'INITIAL', userId: user.id });
    }
    const version = row ? row.version + 1 : 1;
    await audit(user, { studio_id: studioId, action: row ? 'RECREATE' : 'CREATE', collection: op.collection, record_id: id, after: data, ip }, conn);
    return { collection: op.collection, id, version, data };
  }

  // UPDATE
  if (!row || row.deleted_at) throw conflict(op.collection, id, row, `${op.collection} record ${id} was deleted by another user.`);
  if (row.version !== baseVersion) throw conflict(op.collection, id, row, `${op.collection} record ${id} was changed by another user.`);
  const before = rowToRecord(op.collection, row);
  if (op.collection === 'invoices') assertInvoiceEditAllowed(user, before, data, false);
  await bindDocumentNumber(conn, studioId, op.collection, id, data);
  if (isInventory) data.stock = row.stock; // stock only moves through the ledger
  const cols = colsFor(op.collection, data);
  const setCols = Object.keys(cols).map((c) => `${c} = ?`).join(', ');
  await conn.execute(
    `UPDATE ${cfg.table} SET data = ?, ${setCols}, version = version + 1, change_seq = ?, updated_by = ?
      WHERE studio_id = ? AND id = ?`,
    [JSON.stringify(data), ...Object.values(cols), seq, user.id, studioId, id]
  );
  await audit(user, { studio_id: studioId, action: 'UPDATE', collection: op.collection, record_id: id, before, after: data, ip }, conn);
  return { collection: op.collection, id, version: row.version + 1, data };
}

async function deleteInTx(conn, ctx, op) {
  const { user, studioId, seq, ip } = ctx;
  const cfg = COLLECTIONS[op.collection];
  const id = String(op.id);
  const row = await lockRow(conn, cfg, studioId, id, op.collection === 'inventory' ? ', stock' : '');
  if (!row || row.deleted_at) {
    // Already gone: deleting twice is harmless.
    return { collection: op.collection, id, version: row ? row.version : 0, deleted: true };
  }
  if (row.version !== Number(op.version)) throw conflict(op.collection, id, row, `${op.collection} record ${id} was changed by another user before it could be deleted.`);
  const before = rowToRecord(op.collection, row);
  if (op.collection === 'invoices') assertInvoiceEditAllowed(user, before, null, true);
  await conn.execute(
    `UPDATE ${cfg.table} SET deleted_at = UTC_TIMESTAMP(3), version = version + 1, change_seq = ?, updated_by = ? WHERE studio_id = ? AND id = ?`,
    [seq, user.id, studioId, id]
  );
  await audit(user, { studio_id: studioId, action: 'DELETE', collection: op.collection, record_id: id, before, ip }, conn);
  return { collection: op.collection, id, version: row.version + 1, deleted: true };
}

export async function adjustStockInTx(conn, ctx, op) {
  const { user, studioId, seq, ip } = ctx;
  const cfg = COLLECTIONS.inventory;
  const id = String(op.id);
  const row = await lockRow(conn, cfg, studioId, id, ', stock');
  if (!row || row.deleted_at) throw conflict('inventory', id, row, `Inventory product ${id} no longer exists.`);
  const before = row.stock;
  let delta;
  let reason;
  if (op.op === 'set_stock') {
    const target = Math.round(Number(op.value));
    if (!Number.isFinite(target) || target < 0) throw new HttpError(400, 'VALIDATION', 'Stock must be a whole number of 0 or more.');
    delta = target - before;
    reason = op.reason || 'MANUAL_SET';
  } else {
    delta = Math.round(Number(op.delta));
    if (!Number.isFinite(delta) || delta === 0 || Math.abs(delta) > 1_000_000) throw new HttpError(400, 'VALIDATION', 'Invalid stock adjustment.');
    reason = op.reason || (delta > 0 ? 'STOCK_IN' : 'USE');
  }
  const after = before + delta;
  if (after < 0) {
    const name = parseData(row.data).name || id;
    throw new ConflictError(
      { code: 'INSUFFICIENT_STOCK', collection: 'inventory', id, server: { version: row.version, data: rowToRecord('inventory', row) } },
      `Not enough stock for "${name}": ${before} available, ${-delta} requested.`
    );
  }
  if (delta !== 0) {
    await conn.execute(
      `UPDATE ${cfg.table} SET stock = ?, data = JSON_SET(data, '$.stock', ?), change_seq = ?, updated_by = ? WHERE studio_id = ? AND id = ?`,
      [after, after, seq, user.id, studioId, id]
    );
    await insertMovement(conn, { studioId, itemId: id, delta, before, after, reason, refType: op.ref_type, refId: op.ref_id, note: op.note, userId: user.id });
    await audit(user, { studio_id: studioId, action: 'STOCK_' + (op.op === 'set_stock' ? 'SET' : 'ADJUST'), collection: 'inventory', record_id: id, before: { stock: before }, after: { stock: after }, meta: { reason, ref_type: op.ref_type, ref_id: op.ref_id }, ip }, conn);
  }
  const data = rowToRecord('inventory', { ...row, stock: after });
  return { collection: 'inventory', id, version: row.version, data };
}

function mapDbError(err) {
  if (err && err.code === 'ER_DUP_ENTRY') {
    const m = String(err.sqlMessage || '');
    if (m.includes('phone_live')) return new ConflictError({ code: 'DUPLICATE' }, 'A customer with this phone number already exists. Data has been refreshed — please search for the existing customer.');
    if (m.includes('sku_live')) return new ConflictError({ code: 'DUPLICATE' }, 'A product with this SKU already exists. Please use a different SKU.');
    return new ConflictError({ code: 'DUPLICATE' }, 'Duplicate record.');
  }
  if (err && (err.code === 'ER_CONSTRAINT_FAILED' || err.code === 'ER_CHECK_CONSTRAINT_VIOLATED')) {
    return new HttpError(400, 'CONSTRAINT', 'The change violates a data rule (for example, negative stock).');
  }
  return err;
}

/**
 * Applies a batch of operations atomically.
 * ops: [{ op: 'upsert'|'delete'|'adjust_stock'|'set_stock', collection, id, version?, data?, delta?, value?, reason?, ref_type?, ref_id? }]
 */
export async function applySync(user, studioId, ops, ip, idem = {}) {
  for (const op of ops) {
    const collection = op.op === 'adjust_stock' || op.op === 'set_stock' ? 'inventory' : op.collection;
    op.collection = collection;
    if (!COLLECTIONS[collection]) throw new HttpError(400, 'VALIDATION', `Unknown collection "${collection}".`);
    if (!canAccess(user, collection)) throw new HttpError(403, 'FORBIDDEN', `Your role (${user.role}) cannot change ${collection}.`);
  }
  try {
    const idemCtx = { key: idem.key, hash: idem.hash, studioId, userId: user.id, endpoint: 'sync' };
    return await runIdempotent(idemCtx, async (conn) => {
      const seq = await nextChangeSeq(conn, studioId);
      const ctx = { user, studioId, seq, ip };
      const results = [];
      for (const op of ops) {
        if (op.op === 'upsert') results.push(await upsertInTx(conn, ctx, op));
        else if (op.op === 'delete') results.push(await deleteInTx(conn, ctx, op));
        else if (op.op === 'adjust_stock' || op.op === 'set_stock') results.push(await adjustStockInTx(conn, ctx, op));
        else throw new HttpError(400, 'VALIDATION', `Unknown operation "${op.op}".`);
      }
      return { cursor: seq, results };
    });
  } catch (err) {
    throw mapDbError(err);
  }
}

// ------------------------------------------------------- document numbers --

const NUMBER_SERIES = {
  // Historical device-generated numbers were INV-YYYY-100..999 (random) and
  // JC-YYYY-0NN; the central series starts at 1001 so it can never collide.
  invoice: { prefix: (y) => `INV-${y}-`, start: 1000, collection: 'invoices', field: 'id' },
  job_card: { prefix: (y) => `JC-${y}-`, start: 1000, collection: 'jobCards', field: 'id' },
  warranty: { prefix: (y) => `TDC-WR-${y}-`, start: 10000, collection: 'warranties', field: 'cert_no' },
  membership: { prefix: () => 'TDC-VIP-', start: 10000, yearless: true, collection: 'memberships', field: 'member_no' }
};

function studioYear() {
  return new Date().toLocaleString('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric' });
}

/** Atomically allocates the next number in a series. Numbers are never reused. */
export async function nextNumber(user, studioId, kind, idem = {}) {
  const series = NUMBER_SERIES[kind];
  if (!series) throw new HttpError(400, 'VALIDATION', 'Unknown number series.');
  if (!canAccess(user, series.collection)) throw new HttpError(403, 'FORBIDDEN', 'Not allowed.');
  const year = studioYear();
  const counterName = series.yearless ? kind : `${kind}:${year}`;
  const cfg = COLLECTIONS[series.collection];
  const idemCtx = { key: idem.key, hash: idem.hash, studioId, userId: user.id, endpoint: 'numbers:' + kind };
  const { data, replayed } = await runIdempotent(idemCtx, async (conn) => {
    for (let attempt = 0; attempt < 100; attempt++) {
      await conn.execute(
        `INSERT INTO crm_counters (studio_id, name, value) VALUES (?, ?, LAST_INSERT_ID(?))
         ON DUPLICATE KEY UPDATE value = LAST_INSERT_ID(value + 1)`,
        [studioId, counterName, series.start + 1]
      );
      const [[{ n }]] = await conn.query('SELECT LAST_INSERT_ID() AS n');
      const number = series.prefix(year) + n;
      // Skip any number already present (e.g. restored from a device upload).
      const where = series.field === 'id' ? 'id = ?' : `JSON_UNQUOTE(JSON_EXTRACT(data, '$.${series.field}')) = ?`;
      const [taken] = await conn.execute(`SELECT 1 FROM ${cfg.table} WHERE studio_id = ? AND ${where} LIMIT 1`, [studioId, number]);
      if (!taken.length) {
        await conn.execute(
          'INSERT INTO crm_document_numbers (studio_id, number, kind, collection, allocated_by) VALUES (?, ?, ?, ?, ?)',
          [studioId, number, kind, series.collection, user.id]
        );
        await audit(user, { studio_id: studioId, action: 'NUMBER_ALLOCATED', collection: series.collection, record_id: number }, conn);
        return { number };
      }
    }
    throw new Error('Could not allocate a free document number.');
  });
  return { number: data.number, replayed };
}

export async function getStockMovements(user, studioId, itemId, limit = 200) {
  if (!canAccess(user, 'inventory')) throw new HttpError(403, 'FORBIDDEN', 'Not allowed.');
  return db.query(
    `SELECT m.id, m.item_id, m.delta, m.stock_before, m.stock_after, m.reason, m.ref_type, m.ref_id, m.note, m.created_at, u.name AS user_name
       FROM crm_inventory_movements m LEFT JOIN users u ON u.id = m.user_id
      WHERE m.studio_id = ? AND m.item_id = ?
      ORDER BY m.id DESC LIMIT ${Math.min(1000, Math.max(1, Number(limit) || 200))}`,
    [studioId, String(itemId)]
  );
}
