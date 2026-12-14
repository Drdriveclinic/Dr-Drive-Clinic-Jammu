#!/usr/bin/env node
/**
 * Sets a new password for an existing CRM account (including the owner) and
 * signs that account out on every device. Use it to rotate the owner
 * credential or recover a forgotten password from the server shell.
 *
 * The password is read from standard input (or CRM_NEW_PASSWORD), never from a
 * command-line argument, so it does not end up in shell history.
 *
 *   CRM_USER_EMAIL=owner@thedriveclinic.com node api/scripts/set-password.js < new-password.txt
 */
import db, { closePool } from '../src/db.js';
import { hashPassword, validatePasswordStrength } from '../src/crm/auth.js';
import { audit } from '../src/crm/audit.js';

async function readStdin() {
  if (process.stdin.isTTY) return '';
  const chunks = [];
  for await (const c of process.stdin) chunks.push(c);
  return Buffer.concat(chunks).toString('utf8').split(/\r?\n/)[0];
}

const email = String(process.env.CRM_USER_EMAIL || '').trim().toLowerCase();
const password = process.env.CRM_NEW_PASSWORD || (await readStdin());

try {
  if (!email) throw new Error('Set CRM_USER_EMAIL to the account to update.');
  const pwErr = validatePasswordStrength(password);
  if (pwErr) throw new Error(pwErr);
  const users = await db.query('SELECT id, studio_id, status FROM users WHERE email = ?', [email]);
  if (!users.length) throw new Error(`No account with email ${email}.`);
  const u = users[0];
  const hash = await hashPassword(password);
  await db.withTransaction(async (conn) => {
    await conn.execute(
      `UPDATE users SET password_hash = ?, password_changed_at = UTC_TIMESTAMP(3), failed_attempts = 0, locked_until = NULL WHERE id = ?`,
      [hash, u.id]
    );
    const [del] = await conn.execute('DELETE FROM sessions WHERE user_id = ?', [u.id]);
    await audit(null, { studio_id: u.studio_id, user_id: u.id, action: 'PASSWORD_RESET_BY_ADMIN_SCRIPT', collection: 'users', record_id: String(u.id), meta: { sessions_revoked: del.affectedRows } }, conn);
    console.log(`Password updated for ${email}; ${del.affectedRows} session(s) signed out.${u.status !== 'ACTIVE' ? ' NOTE: this account is ' + u.status + '.' : ''}`);
  });
  process.exitCode = 0;
} catch (err) {
  console.error('FAILED:', err.message);
  process.exitCode = 1;
} finally {
  await closePool();
}
