#!/usr/bin/env node
/**
 * Signs CRM users out by deleting their server sessions. Accounts are not changed.
 *
 *   node api/scripts/revoke-sessions.js --email staff@thedriveclinic.com   one user, every device
 *   node api/scripts/revoke-sessions.js --all                              everyone (e.g. after a security incident)
 */
import db, { closePool } from '../src/db.js';
import { audit } from '../src/crm/audit.js';

const args = process.argv.slice(2);
const emailIdx = args.indexOf('--email');
const email = emailIdx >= 0 ? String(args[emailIdx + 1] || '').trim().toLowerCase() : '';
const all = args.includes('--all');

try {
  if (!email && !all) throw new Error('Use --email <address> or --all.');
  let res;
  if (all) {
    res = await db.query('DELETE FROM sessions');
    await audit(null, { action: 'SESSIONS_REVOKED_ALL', meta: { sessions_revoked: res.affectedRows } });
    console.log(`Signed out everyone: ${res.affectedRows} session(s) removed.`);
  } else {
    const users = await db.query('SELECT id, studio_id FROM users WHERE email = ?', [email]);
    if (!users.length) throw new Error(`No account with email ${email}.`);
    res = await db.query('DELETE FROM sessions WHERE user_id = ?', [users[0].id]);
    await audit(null, { studio_id: users[0].studio_id, user_id: users[0].id, action: 'SESSIONS_REVOKED', collection: 'users', record_id: String(users[0].id), meta: { sessions_revoked: res.affectedRows } });
    console.log(`Signed out ${email}: ${res.affectedRows} session(s) removed.`);
  }
  process.exitCode = 0;
} catch (err) {
  console.error('FAILED:', err.message);
  process.exitCode = 1;
} finally {
  await closePool();
}
