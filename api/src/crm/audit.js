import db from '../db.js';

const MAX_JSON = 60000;

function toJson(v) {
  if (v === undefined || v === null) return null;
  const s = typeof v === 'string' ? v : JSON.stringify(v);
  return s.length > MAX_JSON ? s.slice(0, MAX_JSON) : s;
}

/**
 * Appends an audit entry. Pass `conn` to write inside the caller's
 * transaction (so the audit row commits/rolls back with the change).
 * Audit failures outside a transaction are logged, never thrown.
 */
export async function audit(actor, entry, conn = null) {
  const params = [
    entry.studio_id ?? actor?.studio_id ?? null,
    entry.user_id ?? actor?.id ?? null,
    entry.action,
    entry.collection ?? null,
    entry.record_id ?? null,
    toJson(entry.before),
    toJson(entry.after),
    toJson(entry.meta),
    entry.ip ? String(entry.ip).slice(0, 64) : null
  ];
  const sql = `INSERT INTO crm_audit_log (studio_id, user_id, action, collection, record_id, before_data, after_data, meta, ip)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`;
  if (conn) {
    await conn.execute(sql, params);
    return;
  }
  try {
    await db.query(sql, params);
  } catch (err) {
    console.error('[audit] write failed:', err.message);
  }
}
