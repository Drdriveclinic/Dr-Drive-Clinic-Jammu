/**
 * One-time device data recovery.
 *
 * 1. A signed-in device uploads its old browser storage verbatim. The raw text
 *    is stored with its SHA-256 (returned so the device can verify it).
 * 2. Every record is classified against the live database:
 *      NEW        – no record with this id and no duplicate match
 *      IDENTICAL  – same id, same content (auto-resolved, nothing to do)
 *      CONFLICT   – same id, different content (or deleted on the server)
 *      DUPLICATE  – different id but same phone (customers) / SKU (inventory) / ref (leads)
 * 3. Nothing touches live tables until an owner/manager resolves an item:
 *      import | import_copy | replace_server (owner only) | keep_server | discard
 *    Server records are never overwritten automatically.
 */
import crypto from 'crypto';
import db from '../db.js';
import { audit } from './audit.js';
import { HttpError } from './auth.js';
import { COLLECTIONS, COLLECTION_NAMES, isPrivileged, canManageUsers } from './collections.js';
import { upsertInTx, adjustStockInTx } from './store.service.js';

const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;

function stableStringify(v) {
  if (Array.isArray(v)) return '[' + v.map(stableStringify).join(',') + ']';
  if (v && typeof v === 'object') {
    return '{' + Object.keys(v).sort().map((k) => JSON.stringify(k) + ':' + stableStringify(v[k])).join(',') + '}';
  }
  return JSON.stringify(v ?? null);
}

function parseMaybe(v) {
  if (typeof v !== 'string') return v;
  try {
    return JSON.parse(v);
  } catch {
    return null;
  }
}

/** Extracts { collection: [records] } from the raw browser storage snapshot. */
export function extractRecords(raw) {
  const snapshot = parseMaybe(raw) || {};
  const master = parseMaybe(snapshot.tdc_crm_master_state) || {};
  const out = {};
  for (const name of COLLECTION_NAMES) out[name] = Array.isArray(master[name]) ? master[name].filter((r) => r && typeof r === 'object') : [];
  const extraLeads = parseMaybe(snapshot.tdc_crm_leads);
  if (Array.isArray(extraLeads)) out.leads.push(...extraLeads.filter((r) => r && typeof r === 'object'));
  const extraMembers = parseMaybe(snapshot.tdc_crm_memberships);
  if (Array.isArray(extraMembers)) out.memberships.push(...extraMembers.filter((r) => r && typeof r === 'object'));
  // Legacy staff logins: keep name/email/role only. Passwords are never imported.
  const users = Array.isArray(master.users) ? master.users.filter((u) => u && !u.isMaster).map((u) => ({ name: u.name, email: u.email, role: u.role, status: u.status })) : [];
  return { records: out, legacyUsers: users };
}

// The browser keys the old CRM used. contentSha256() must match the browser's
// CrmRecovery.contentHash(): same keys, same order, values kept as stored strings.
const DEVICE_KEYS = ['tdc_crm_master_state', 'tdc_crm_leads', 'tdc_crm_memberships'];
export function contentSha256(raw) {
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== 'object') return null;
  const snap = {};
  for (const k of DEVICE_KEYS) if (typeof parsed[k] === 'string') snap[k] = parsed[k];
  return crypto.createHash('sha256').update(JSON.stringify(snap), 'utf8').digest('hex');
}

export async function createUpload(user, studioId, { raw, device_label, user_agent }, ip) {
  if (!isPrivileged(user)) throw new HttpError(403, 'FORBIDDEN', 'Only the owner or a studio manager can upload device data.');
  if (typeof raw !== 'string' || !raw.length) throw new HttpError(400, 'VALIDATION', 'Nothing to upload.');
  if (Buffer.byteLength(raw) > MAX_UPLOAD_BYTES) throw new HttpError(413, 'TOO_LARGE', 'Upload is too large.');
  const sha256 = crypto.createHash('sha256').update(raw, 'utf8').digest('hex');

  const existing = await db.query('SELECT id FROM crm_device_uploads WHERE studio_id = ? AND sha256 = ?', [studioId, sha256]);
  if (existing.length) return { upload_id: existing[0].id, sha256, duplicate_upload: true, ...(await getUploadSummary(studioId, existing[0].id)) };

  const { records, legacyUsers } = extractRecords(raw);
  const counts = Object.fromEntries(Object.entries(records).map(([k, v]) => [k, v.length]));
  counts.legacyUsers = legacyUsers.length;

  const uploadId = await db.withTransaction(async (conn) => {
    const [res] = await conn.execute(
      `INSERT INTO crm_device_uploads (studio_id, user_id, device_label, user_agent, raw_payload, sha256, content_sha256, record_counts)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [studioId, user.id, String(device_label || '').slice(0, 120) || null, String(user_agent || '').slice(0, 255) || null, raw, sha256, contentSha256(raw), JSON.stringify(counts)]
    );
    const id = res.insertId;

    for (const [collection, list] of Object.entries(records)) {
      const cfg = COLLECTIONS[collection];
      const seen = new Map(); // record id -> [{ fp, rec }] of the DIFFERENT records using that id
      for (let i = 0; i < list.length; i++) {
        const rec = { ...list[i] };
        if (rec.id === undefined || rec.id === null || rec.id === '') rec.id = `DEV${id}-${collection}-${i + 1}`;
        const recId = String(rec.id).slice(0, 80);
        const fp = stableStringify(rec);
        const sameId = seen.get(recId) || [];
        if (sameId.some((x) => x.fp === fp)) continue; // the exact same record stored twice: nothing new
        sameId.push({ fp, rec });
        seen.set(recId, sameId);
        if (sameId.length > 1) {
          // The old CRM picked numbers at random per device (e.g. INV-YYYY-100..999), so one
          // device can hold two DIFFERENT records with the same number. Never drop one:
          // put it up for review next to the first one; it can be imported as a copy.
          await conn.execute(
            `INSERT INTO crm_reconciliation_items (studio_id, upload_id, collection, record_id, classification, reason, device_data, server_data, match_id, status)
             VALUES (?, ?, ?, ?, 'DUPLICATE', ?, ?, ?, ?, 'PENDING')`,
            [
              studioId, id, collection, recId,
              `This device holds ${sameId.length} different records numbered ${recId} (the old CRM picked numbers at random). Import this one as a copy, or discard it.`,
              JSON.stringify(rec), JSON.stringify(sameId[0].rec), recId
            ]
          );
          continue;
        }

        const stockCol = collection === 'inventory' ? ', stock' : '';
        const [rows] = await conn.execute(`SELECT id, version, data, deleted_at${stockCol} FROM ${cfg.table} WHERE studio_id = ? AND id = ?`, [studioId, recId]);
        let classification;
        let reason = null;
        let serverData = null;
        let matchId = null;
        if (rows.length) {
          const row = rows[0];
          const sd = JSON.parse(row.data);
          if (collection === 'inventory') sd.stock = row.stock;
          serverData = sd;
          matchId = row.id;
          if (row.deleted_at) {
            classification = 'CONFLICT';
            reason = 'A record with this id was deleted on the server.';
          } else if (stableStringify({ ...sd, id: String(sd.id) }) === stableStringify({ ...rec, id: String(rec.id) })) {
            classification = 'IDENTICAL';
          } else {
            classification = 'CONFLICT';
            reason = 'Same id exists on the server with different details.';
          }
        } else {
          classification = 'NEW';
          const dup = await findDuplicate(conn, studioId, collection, rec);
          if (dup) {
            classification = 'DUPLICATE';
            reason = dup.reason;
            matchId = dup.row.id;
            serverData = JSON.parse(dup.row.data);
          }
        }
        await conn.execute(
          `INSERT INTO crm_reconciliation_items (studio_id, upload_id, collection, record_id, classification, reason, device_data, server_data, match_id, status, resolution, resolved_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            studioId, id, collection, recId, classification, reason, JSON.stringify(rec),
            serverData ? JSON.stringify(serverData) : null, matchId,
            classification === 'IDENTICAL' ? 'RESOLVED' : 'PENDING',
            classification === 'IDENTICAL' ? 'ALREADY_ON_SERVER' : null,
            classification === 'IDENTICAL' ? new Date().toISOString().slice(0, 23).replace('T', ' ') : null
          ]
        );
      }
    }
    await audit(user, { studio_id: studioId, action: 'DEVICE_UPLOAD', collection: 'recovery', record_id: String(id), meta: { sha256, counts, device_label, legacyUsers }, ip }, conn);
    return id;
  });

  return { upload_id: uploadId, sha256, duplicate_upload: false, ...(await getUploadSummary(studioId, uploadId)) };
}

async function findDuplicate(conn, studioId, collection, rec) {
  const cfg = COLLECTIONS[collection];
  if (cfg.duplicateKey) {
    const key = cfg.duplicateKey(rec);
    if (key) {
      const [rows] = await conn.execute(
        `SELECT id, data FROM ${cfg.table} WHERE studio_id = ? AND deleted_at IS NULL AND ${key.column} = ? LIMIT 1`,
        [studioId, key.value]
      );
      if (rows.length) return { row: rows[0], reason: `Another ${collection === 'customers' ? 'customer' : 'product'} already uses this ${key.label}.` };
    }
  }
  if (collection === 'leads' && (rec.ref || rec.lead_no)) {
    const [rows] = await conn.execute(`SELECT id, data FROM crm_leads WHERE studio_id = ? AND deleted_at IS NULL AND ref = ? LIMIT 1`, [studioId, String(rec.ref || rec.lead_no).slice(0, 64)]);
    if (rows.length) return { row: rows[0], reason: 'A lead with the same reference already exists.' };
  }
  return null;
}

export async function getUploadSummary(studioId, uploadId) {
  const rows = await db.query(
    `SELECT classification, status, COUNT(*) AS n FROM crm_reconciliation_items WHERE studio_id = ? AND upload_id = ? GROUP BY classification, status`,
    [studioId, uploadId]
  );
  const summary = { NEW: 0, IDENTICAL: 0, CONFLICT: 0, DUPLICATE: 0, pending: 0, resolved: 0 };
  for (const r of rows) {
    summary[r.classification] += Number(r.n);
    summary[r.status === 'PENDING' ? 'pending' : 'resolved'] += Number(r.n);
  }
  return { summary };
}

export async function listUploads(user, studioId) {
  if (!isPrivileged(user)) throw new HttpError(403, 'FORBIDDEN', 'Not allowed.');
  const rows = await db.query(
    `SELECT u.id, u.device_label, u.user_agent, u.sha256, u.content_sha256, u.record_counts, u.status, u.created_at, us.name AS uploaded_by
       FROM crm_device_uploads u LEFT JOIN users us ON us.id = u.user_id
      WHERE u.studio_id = ? ORDER BY u.id DESC`,
    [studioId]
  );
  const out = [];
  for (const r of rows) {
    out.push({ ...r, record_counts: JSON.parse(r.record_counts || '{}'), ...(await getUploadSummary(studioId, r.id)) });
  }
  return out;
}

export async function listItems(user, studioId, uploadId, { status } = {}) {
  if (!isPrivileged(user)) throw new HttpError(403, 'FORBIDDEN', 'Not allowed.');
  const params = [studioId, uploadId];
  let where = 'studio_id = ? AND upload_id = ?';
  if (status) {
    where += ' AND status = ?';
    params.push(status);
  }
  const rows = await db.query(
    `SELECT id, collection, record_id, classification, reason, device_data, server_data, match_id, status, resolution, resolved_at
       FROM crm_reconciliation_items WHERE ${where} ORDER BY FIELD(classification,'CONFLICT','DUPLICATE','NEW','IDENTICAL'), collection, id`,
    params
  );
  return rows.map((r) => ({ ...r, device_data: JSON.parse(r.device_data), server_data: r.server_data ? JSON.parse(r.server_data) : null }));
}

const ALLOWED = {
  NEW: ['import', 'discard'],
  CONFLICT: ['import_copy', 'replace_server', 'keep_server'],
  DUPLICATE: ['import', 'import_copy', 'keep_server', 'discard']
};

async function nextSeq(conn, studioId) {
  await conn.execute("UPDATE crm_counters SET value = LAST_INSERT_ID(value + 1) WHERE studio_id = ? AND name = 'change_seq'", [studioId]);
  const [[{ seq }]] = await conn.query('SELECT LAST_INSERT_ID() AS seq');
  return Number(seq);
}

async function resolveInTx(conn, user, studioId, item, action, ip, seq) {
  if (item.status !== 'PENDING') throw new HttpError(409, 'ALREADY_RESOLVED', 'This item has already been resolved.');
  if (!(ALLOWED[item.classification] || []).includes(action)) {
    throw new HttpError(400, 'VALIDATION', `Action "${action}" is not available for a ${item.classification} record.`);
  }
  if (action === 'replace_server' && !canManageUsers(user)) throw new HttpError(403, 'FORBIDDEN', 'Only the owner can replace a server record with device data.');

  const device = JSON.parse(item.device_data);
  const ctx = { user, studioId, seq, ip };
  let writtenId = null;

  if (action === 'import') {
    const [twins] = await conn.execute(
      'SELECT id FROM crm_reconciliation_items WHERE studio_id = ? AND upload_id = ? AND collection = ? AND record_id = ? AND id < ?',
      [studioId, item.upload_id, item.collection, item.record_id, item.id]
    );
    if (twins.length) {
      throw new HttpError(409, 'USE_COPY', `Another record from this device already uses ${item.record_id}. Choose "Import as copy" so both are kept.`);
    }
    const r = await upsertInTx(conn, ctx, { op: 'upsert', collection: item.collection, id: item.record_id, version: 0, data: { ...device, id: device.id ?? item.record_id }, stockReason: 'RECOVERY_IMPORT' });
    writtenId = r.id;
  } else if (action === 'import_copy') {
    let suffix = `-D${item.upload_id}`;
    const cfgCopy = COLLECTIONS[item.collection];
    const [taken] = await conn.execute(`SELECT 1 FROM ${cfgCopy.table} WHERE studio_id = ? AND id = ?`, [studioId, `${item.record_id}${suffix}`.slice(0, 80)]);
    if (taken.length) suffix += `-${item.id}`; // a second copy of the same number from the same upload
    const newId = `${item.record_id}${suffix}`.slice(0, 80);
    const data = { ...device, id: newId, _recovered_from: { upload_id: item.upload_id, original_id: item.record_id } };
    // Copies must not collide on unique keys: blank the SKU / keep phone (customers) out of the unique index.
    if (item.collection === 'inventory' && data.sku) data.sku = `${data.sku}${suffix}`;
    if (item.collection === 'customers' && data.phone) {
      throw new HttpError(400, 'VALIDATION', 'A customer copy would duplicate the phone number. Choose "keep server" and update the existing customer instead.');
    }
    const r = await upsertInTx(conn, ctx, { op: 'upsert', collection: item.collection, id: newId, version: 0, data, stockReason: 'RECOVERY_IMPORT' });
    writtenId = r.id;
  } else if (action === 'replace_server') {
    const cfg = COLLECTIONS[item.collection];
    const [rows] = await conn.execute(`SELECT version, deleted_at FROM ${cfg.table} WHERE studio_id = ? AND id = ? FOR UPDATE`, [studioId, item.record_id]);
    if (!rows.length) throw new HttpError(404, 'NOT_FOUND', 'Server record not found.');
    const version = rows[0].deleted_at ? 0 : rows[0].version;
    const data = { ...device, id: device.id ?? item.record_id };
    const r = await upsertInTx(conn, ctx, { op: 'upsert', collection: item.collection, id: item.record_id, version, data });
    if (item.collection === 'inventory' && Number.isFinite(Number(device.stock))) {
      await adjustStockInTx(conn, ctx, { op: 'set_stock', id: item.record_id, value: Math.max(0, Math.round(Number(device.stock))), reason: 'RECOVERY_REPLACE' });
    }
    writtenId = r.id;
  }

  await conn.execute(
    `UPDATE crm_reconciliation_items SET status = 'RESOLVED', resolution = ?, resolved_by = ?, resolved_at = UTC_TIMESTAMP(3) WHERE id = ?`,
    [action.toUpperCase(), user.id, item.id]
  );
  await audit(user, { studio_id: studioId, action: 'RECOVERY_' + action.toUpperCase(), collection: item.collection, record_id: writtenId || item.record_id, meta: { item_id: item.id, upload_id: item.upload_id }, ip }, conn);
}

async function refreshUploadStatus(conn, studioId, uploadId) {
  const [[{ n }]] = await conn.execute(`SELECT COUNT(*) AS n FROM crm_reconciliation_items WHERE upload_id = ? AND status = 'PENDING'`, [uploadId]);
  await conn.execute(`UPDATE crm_device_uploads SET status = ? WHERE id = ? AND studio_id = ?`, [Number(n) === 0 ? 'RECONCILED' : 'PENDING_REVIEW', uploadId, studioId]);
}

export async function resolveItem(user, studioId, itemId, action, ip) {
  if (!isPrivileged(user)) throw new HttpError(403, 'FORBIDDEN', 'Not allowed.');
  return db.withTransaction(async (conn) => {
    const [rows] = await conn.execute('SELECT * FROM crm_reconciliation_items WHERE id = ? AND studio_id = ? FOR UPDATE', [itemId, studioId]);
    if (!rows.length) throw new HttpError(404, 'NOT_FOUND', 'Item not found.');
    const seq = await nextSeq(conn, studioId);
    await resolveInTx(conn, user, studioId, rows[0], action, ip, seq);
    await refreshUploadStatus(conn, studioId, rows[0].upload_id);
    return { ok: true };
  });
}

/** Imports every pending NEW item of an upload (safe: NEW never overwrites anything). */
export async function importAllNew(user, studioId, uploadId, ip) {
  if (!isPrivileged(user)) throw new HttpError(403, 'FORBIDDEN', 'Not allowed.');
  return db.withTransaction(async (conn) => {
    const [items] = await conn.execute(
      `SELECT * FROM crm_reconciliation_items WHERE studio_id = ? AND upload_id = ? AND status = 'PENDING' AND classification = 'NEW' ORDER BY id FOR UPDATE`,
      [studioId, uploadId]
    );
    const seq = await nextSeq(conn, studioId);
    let imported = 0;
    const failed = [];
    for (const item of items) {
      await conn.query('SAVEPOINT recovery_item');
      try {
        await resolveInTx(conn, user, studioId, item, 'import', ip, seq);
        await conn.query('RELEASE SAVEPOINT recovery_item');
        imported++;
      } catch (err) {
        await conn.query('ROLLBACK TO SAVEPOINT recovery_item');
        failed.push({ item_id: item.id, collection: item.collection, record_id: item.record_id, error: err.sqlMessage ? 'Duplicate of an existing record (phone/SKU).' : err.message });
      }
    }
    await refreshUploadStatus(conn, studioId, uploadId);
    return { imported, failed };
  });
}
