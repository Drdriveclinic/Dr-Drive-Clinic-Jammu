/**
 * Public website → CRM. Website enquiries, bookings and membership requests
 * are written straight into the CRM leads table (same database, same studio),
 * so every staff device sees them on its next sync. No JSON-file fallback:
 * if the database write fails the caller gets an error, never a fake success.
 */
import crypto from 'crypto';
import db from '../db.js';
import { env } from '../config/env.js';
import { upsertInTx } from './store.service.js';

const SYSTEM_ACTOR = { id: null, role: 'SYSTEM', is_owner: 0, studio_id: null };

export function newLeadId(prefix = 'LEAD') {
  return `${prefix}-${Date.now().toString(36).toUpperCase()}${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
}

async function nextSeq(conn, studioId) {
  const [res] = await conn.execute(
    "UPDATE crm_counters SET value = LAST_INSERT_ID(value + 1) WHERE studio_id = ? AND name = 'change_seq'",
    [studioId]
  );
  if (res.affectedRows !== 1) throw new Error('change_seq counter missing');
  const [[{ seq }]] = await conn.query('SELECT LAST_INSERT_ID() AS seq');
  return Number(seq);
}

/** Inserts a CRM lead inside the caller's transaction. */
export async function insertLeadInTx(conn, lead, { studioId = env.DEFAULT_STUDIO_ID, ip } = {}) {
  const seq = await nextSeq(conn, studioId);
  return upsertInTx(conn, { user: { ...SYSTEM_ACTOR, studio_id: studioId }, studioId, seq, ip }, { op: 'upsert', collection: 'leads', id: String(lead.id), version: 0, data: lead });
}

export async function insertLead(lead, opts = {}) {
  return db.withTransaction((conn) => insertLeadInTx(conn, lead, opts));
}

export function nowLabel() {
  // Same "YYYY-MM-DD HH:MM" format the CRM uses, in studio local time (IST).
  const d = new Date(Date.now() + 5.5 * 3600 * 1000);
  return d.toISOString().slice(0, 16).replace('T', ' ');
}
