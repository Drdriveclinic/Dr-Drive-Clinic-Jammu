/**
 * Idempotency for CRM writes.
 *
 * A client sends `Idempotency-Key: <key>` with a write. The key is claimed as
 * the FIRST statement of the write transaction (INSERT on a primary key):
 *  - first request: the claim succeeds, the write runs, the response is stored
 *    in the same transaction, then everything commits together;
 *  - simultaneous duplicate: its INSERT waits on the first one's row lock and
 *    fails with a duplicate-key error once the first commits;
 *  - later retry: the INSERT fails immediately.
 * In both duplicate cases the stored response is returned and nothing is
 * written again. If the first request fails, its transaction (including the
 * claim) rolls back, so a retry runs normally.
 *
 * The same key with a different body, endpoint or user is refused (422), so
 * a key can never replay someone else's result.
 */
import crypto from 'node:crypto';
import db from '../db.js';
import { HttpError } from './auth.js';

const KEY_RE = /^[A-Za-z0-9:_.-]{8,120}$/;
const RETAIN_DAYS = 7;

class Replay extends Error {}

export function readIdempotencyKey(req) {
  const key = req.get('Idempotency-Key');
  if (key === undefined || key === '') return null;
  if (!KEY_RE.test(key)) throw new HttpError(400, 'VALIDATION', 'Invalid Idempotency-Key header.');
  return key;
}

export function requestHash(endpoint, body) {
  return crypto.createHash('sha256').update(endpoint + '\n' + JSON.stringify(body ?? null)).digest('hex');
}

/**
 * Runs `work(conn)` in a transaction, at most once per key.
 * Returns { data, replayed }.
 */
export async function runIdempotent({ key, studioId, userId, endpoint, hash }, work) {
  if (!key) {
    return { data: await db.withTransaction((conn) => work(conn)), replayed: false };
  }
  try {
    const data = await db.withTransaction(async (conn) => {
      try {
        await conn.execute(
          'INSERT INTO crm_idempotency_keys (studio_id, idem_key, user_id, endpoint, request_hash) VALUES (?, ?, ?, ?, ?)',
          [studioId, key, userId, endpoint, hash]
        );
      } catch (err) {
        if (err && err.errno === 1062) throw new Replay();
        throw err;
      }
      const result = await work(conn);
      await conn.execute('UPDATE crm_idempotency_keys SET response = ? WHERE studio_id = ? AND idem_key = ?', [
        JSON.stringify(result ?? null),
        studioId,
        key
      ]);
      return result;
    });
    return { data, replayed: false };
  } catch (err) {
    if (!(err instanceof Replay)) throw err;
  }
  // Duplicate: the original has committed. Read it outside any transaction.
  const [row] = await db.query(
    'SELECT user_id, endpoint, request_hash, response FROM crm_idempotency_keys WHERE studio_id = ? AND idem_key = ?',
    [studioId, key]
  );
  if (!row || row.response === null) {
    throw new HttpError(409, 'IDEMPOTENCY_IN_PROGRESS', 'The same request is still being processed. Please wait.');
  }
  if (Number(row.user_id) !== Number(userId) || row.endpoint !== endpoint || row.request_hash !== hash) {
    throw new HttpError(422, 'IDEMPOTENCY_MISMATCH', 'This Idempotency-Key was already used for a different request.');
  }
  return { data: JSON.parse(row.response), replayed: true };
}

export async function purgeIdempotencyKeys() {
  const res = await db.query(`DELETE FROM crm_idempotency_keys WHERE created_at < (UTC_TIMESTAMP(3) - INTERVAL ${RETAIN_DAYS} DAY)`);
  return res.affectedRows || 0;
}
