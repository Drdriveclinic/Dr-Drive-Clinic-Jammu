/**
 * Server-side authentication for the CRM.
 *  - Passwords: bcrypt (bcryptjs), never stored or logged in plain text.
 *  - Sessions: 256-bit random token in an httpOnly, SameSite=Strict cookie;
 *    only the token's SHA-256 hash is stored in the database.
 *  - CSRF: SameSite=Strict + a required custom header on every write.
 *  - Brute force: per-account lockout plus per-IP rate limiting (routes).
 */
import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import db from '../db.js';
import { env } from '../config/env.js';
import { audit } from './audit.js';
import { OWNER_ROLE, STAFF_ROLES, canManageUsers } from './collections.js';

export const SESSION_COOKIE = 'tdc_crm_sid';
export const CSRF_HEADER = 'x-tdc-crm';

const MAX_FAILED = 8;
const LOCK_MINUTES = 15;
const MIN_PASSWORD_LENGTH = 10;
// Pre-computed hash used to keep timing uniform when the email does not exist.
const DUMMY_HASH = bcrypt.hashSync('timing-equaliser-not-a-password', 10);

export class HttpError extends Error {
  constructor(status, code, message) {
    super(message);
    this.statusCode = status;
    this.code = code;
  }
}

const sha256 = (v) => crypto.createHash('sha256').update(v).digest('hex');
/** DB DATETIME strings are UTC ('YYYY-MM-DD HH:MM:SS.mmm'). */
const utcMs = (s) => (s ? new Date(String(s).replace(' ', 'T') + 'Z').getTime() : 0);

export function validatePasswordStrength(pw) {
  if (typeof pw !== 'string' || pw.length < MIN_PASSWORD_LENGTH) {
    return `Password must be at least ${MIN_PASSWORD_LENGTH} characters.`;
  }
  if (pw.length > 128) return 'Password is too long (max 128 characters).';
  if (!/[A-Za-z]/.test(pw) || !/[0-9]/.test(pw)) return 'Password must contain letters and numbers.';
  return null;
}

export async function hashPassword(pw) {
  return bcrypt.hash(pw, env.BCRYPT_COST);
}

function parseCookies(header) {
  const out = {};
  String(header || '')
    .split(';')
    .forEach((part) => {
      const i = part.indexOf('=');
      if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
    });
  return out;
}

function cookieString(value, maxAgeSeconds) {
  const parts = [`${SESSION_COOKIE}=${value}`, 'Path=/', 'HttpOnly', 'SameSite=Strict', `Max-Age=${maxAgeSeconds}`];
  if (env.COOKIE_SECURE) parts.push('Secure');
  return parts.join('; ');
}

export function publicUser(u) {
  return {
    id: u.id,
    name: u.name,
    email: u.email,
    role: u.is_owner ? OWNER_ROLE : u.role,
    access_level: u.is_owner
      ? 'Full Superadmin Access'
      : u.role === 'Studio Manager'
        ? 'Full Operations'
        : u.role === 'Senior Detailer'
          ? 'Bay & Job Cards'
          : 'Standard',
    status: u.status,
    isMaster: !!u.is_owner,
    is_owner: !!u.is_owner,
    studio_id: u.studio_id,
    created_at: String(u.created_at || '').slice(0, 10),
    last_login_at: u.last_login_at || null
  };
}

export async function login({ email, password, ip, userAgent }) {
  const normEmail = String(email || '').trim().toLowerCase();
  const pw = String(password || '');
  const rows = normEmail ? await db.query('SELECT * FROM users WHERE email = ? LIMIT 1', [normEmail]) : [];
  const user = rows[0];

  if (!user) {
    await bcrypt.compare(pw, DUMMY_HASH);
    await audit(null, { action: 'LOGIN_FAILED', meta: { email: normEmail, reason: 'unknown_email' }, ip });
    throw new HttpError(401, 'INVALID_CREDENTIALS', 'Invalid email or password.');
  }
  if (user.locked_until && utcMs(user.locked_until) > Date.now()) {
    await audit(null, { studio_id: user.studio_id, user_id: user.id, action: 'LOGIN_BLOCKED', meta: { reason: 'locked' }, ip });
    throw new HttpError(429, 'ACCOUNT_LOCKED', `Too many failed attempts. Try again in ${LOCK_MINUTES} minutes.`);
  }
  const ok = await bcrypt.compare(pw, user.password_hash);
  if (!ok) {
    const fails = user.failed_attempts + 1;
    await db.query(
      `UPDATE users SET failed_attempts = ?, locked_until = IF(? >= ?, UTC_TIMESTAMP(3) + INTERVAL ? MINUTE, locked_until) WHERE id = ?`,
      [fails, fails, MAX_FAILED, LOCK_MINUTES, user.id]
    );
    await audit(null, { studio_id: user.studio_id, user_id: user.id, action: 'LOGIN_FAILED', meta: { reason: 'bad_password' }, ip });
    throw new HttpError(401, 'INVALID_CREDENTIALS', 'Invalid email or password.');
  }
  if (user.status !== 'ACTIVE') {
    await audit(null, { studio_id: user.studio_id, user_id: user.id, action: 'LOGIN_BLOCKED', meta: { reason: 'disabled' }, ip });
    throw new HttpError(403, 'ACCOUNT_DISABLED', 'This account has been disabled. Contact the studio owner.');
  }

  const token = crypto.randomBytes(32).toString('base64url');
  await db.query(
    `INSERT INTO sessions (token_hash, user_id, studio_id, expires_at, ip, user_agent)
     VALUES (?, ?, ?, UTC_TIMESTAMP(3) + INTERVAL ? HOUR, ?, ?)`,
    [sha256(token), user.id, user.studio_id, env.SESSION_IDLE_HOURS, String(ip || '').slice(0, 64), String(userAgent || '').slice(0, 255)]
  );
  await db.query('UPDATE users SET failed_attempts = 0, locked_until = NULL, last_login_at = UTC_TIMESTAMP(3) WHERE id = ?', [user.id]);
  await audit({ id: user.id, studio_id: user.studio_id }, { action: 'LOGIN', ip });
  return { token, user: publicUser(user) };
}

export function setSessionCookie(res, token) {
  res.setHeader('Set-Cookie', cookieString(token, env.SESSION_MAX_HOURS * 3600));
}

export function clearSessionCookie(res) {
  res.setHeader('Set-Cookie', cookieString('', 0));
}

export async function logout(req) {
  const token = parseCookies(req.headers.cookie)[SESSION_COOKIE];
  if (token) await db.query('DELETE FROM sessions WHERE token_hash = ?', [sha256(token)]);
}

/** Resolves the session cookie into req.auth = { user, studioId } or 401. */
export async function requireAuth(req, res, next) {
  try {
    const token = parseCookies(req.headers.cookie)[SESSION_COOKIE];
    if (!token || token.length > 100) throw new HttpError(401, 'NOT_AUTHENTICATED', 'Please sign in.');
    const rows = await db.query(
      `SELECT s.token_hash, s.created_at AS session_created, s.last_seen_at, u.*
         FROM sessions s JOIN users u ON u.id = s.user_id
        WHERE s.token_hash = ?
          AND s.expires_at > UTC_TIMESTAMP(3)
          AND s.created_at > UTC_TIMESTAMP(3) - INTERVAL ? HOUR
        LIMIT 1`,
      [sha256(token), env.SESSION_MAX_HOURS]
    );
    const row = rows[0];
    if (!row || row.status !== 'ACTIVE') {
      clearSessionCookie(res);
      throw new HttpError(401, 'NOT_AUTHENTICATED', 'Your session has expired. Please sign in again.');
    }
    // Sliding idle expiry, written at most once a minute.
    if (Date.now() - utcMs(row.last_seen_at) > 60_000) {
      await db.query(
        'UPDATE sessions SET last_seen_at = UTC_TIMESTAMP(3), expires_at = UTC_TIMESTAMP(3) + INTERVAL ? HOUR WHERE token_hash = ?',
        [env.SESSION_IDLE_HOURS, row.token_hash]
      );
    }
    req.auth = { user: row, studioId: row.studio_id, ip: req.ip };
    next();
  } catch (err) {
    next(err);
  }
}

/** CSRF defence in depth: browsers cannot add custom headers cross-site without CORS approval. */
export function requireCsrfHeader(req, res, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  if (req.headers[CSRF_HEADER] !== '1') {
    return next(new HttpError(403, 'CSRF_CHECK_FAILED', 'Request rejected (missing CRM header).'));
  }
  next();
}

// ---------------------------------------------------------------- users ----

export async function listUsers(studioId) {
  const rows = await db.query('SELECT * FROM users WHERE studio_id = ? ORDER BY is_owner DESC, id ASC', [studioId]);
  return rows.map(publicUser);
}

export async function createUser(actor, { name, email, password, role }) {
  if (!canManageUsers(actor)) throw new HttpError(403, 'FORBIDDEN', 'Only the studio owner can manage staff access.');
  const cleanName = String(name || '').trim().slice(0, 160);
  const cleanEmail = String(email || '').trim().toLowerCase();
  if (!cleanName) throw new HttpError(400, 'VALIDATION', 'Name is required.');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail) || cleanEmail.length > 190) {
    throw new HttpError(400, 'VALIDATION', 'A valid email address is required.');
  }
  if (!STAFF_ROLES.includes(role)) throw new HttpError(400, 'VALIDATION', 'Invalid role.');
  const pwErr = validatePasswordStrength(password);
  if (pwErr) throw new HttpError(400, 'WEAK_PASSWORD', pwErr);

  const existing = await db.query('SELECT id FROM users WHERE email = ?', [cleanEmail]);
  if (existing.length) throw new HttpError(409, 'EMAIL_EXISTS', 'A user with this email already exists.');

  const hash = await hashPassword(password);
  const result = await db.query(
    `INSERT INTO users (studio_id, email, name, role, is_owner, password_hash, status, created_by, password_changed_at)
     VALUES (?, ?, ?, ?, 0, ?, 'ACTIVE', ?, UTC_TIMESTAMP(3))`,
    [actor.studio_id, cleanEmail, cleanName, role, hash, actor.id]
  );
  await audit(actor, { action: 'USER_CREATED', collection: 'users', record_id: String(result.insertId), after: { email: cleanEmail, name: cleanName, role } });
  const [row] = await db.query('SELECT * FROM users WHERE id = ?', [result.insertId]);
  return publicUser(row);
}

export async function deleteUser(actor, userId) {
  if (!canManageUsers(actor)) throw new HttpError(403, 'FORBIDDEN', 'Only the studio owner can manage staff access.');
  const [target] = await db.query('SELECT * FROM users WHERE id = ? AND studio_id = ?', [userId, actor.studio_id]);
  if (!target) throw new HttpError(404, 'NOT_FOUND', 'User not found.');
  if (target.is_owner) throw new HttpError(400, 'PROTECTED', 'The owner account cannot be deleted.');
  // Keep the row (audit references) but disable it and kill every session.
  await db.withTransaction(async (conn) => {
    await conn.execute(`UPDATE users SET status = 'DISABLED' WHERE id = ?`, [target.id]);
    await conn.execute('DELETE FROM sessions WHERE user_id = ?', [target.id]);
  });
  await audit(actor, { action: 'USER_DISABLED', collection: 'users', record_id: String(target.id), before: { email: target.email, role: target.role } });
  return { id: target.id };
}

export async function changePassword(actor, { current_password, new_password }) {
  const [user] = await db.query('SELECT * FROM users WHERE id = ?', [actor.id]);
  if (!user || !(await bcrypt.compare(String(current_password || ''), user.password_hash))) {
    throw new HttpError(400, 'INVALID_CREDENTIALS', 'Current password is incorrect.');
  }
  const pwErr = validatePasswordStrength(new_password);
  if (pwErr) throw new HttpError(400, 'WEAK_PASSWORD', pwErr);
  const hash = await hashPassword(new_password);
  await db.withTransaction(async (conn) => {
    await conn.execute('UPDATE users SET password_hash = ?, password_changed_at = UTC_TIMESTAMP(3) WHERE id = ?', [hash, user.id]);
    // Sign out every other device.
    await conn.execute('DELETE FROM sessions WHERE user_id = ? AND token_hash <> ?', [user.id, actor.token_hash || '']);
  });
  await audit(actor, { action: 'PASSWORD_CHANGED', collection: 'users', record_id: String(user.id) });
}

/**
 * Creates the studio owner account. Used by the CLI script and by the
 * one-time environment bootstrap. Refuses if an owner already exists.
 */
export async function createOwner({ email, password, name, studioId = 1 }) {
  const cleanEmail = String(email || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) throw new Error('A valid owner email is required.');
  const pwErr = validatePasswordStrength(password);
  if (pwErr) throw new Error(pwErr);
  const owners = await db.query('SELECT id FROM users WHERE studio_id = ? AND is_owner = 1', [studioId]);
  if (owners.length) throw new Error('An owner account already exists for this studio.');
  const hash = await hashPassword(password);
  const result = await db.query(
    `INSERT INTO users (studio_id, email, name, role, is_owner, password_hash, status, password_changed_at)
     VALUES (?, ?, ?, ?, 1, ?, 'ACTIVE', UTC_TIMESTAMP(3))`,
    [studioId, cleanEmail, String(name || 'Studio Owner').slice(0, 160), OWNER_ROLE, hash]
  );
  await audit({ id: result.insertId, studio_id: studioId }, { action: 'OWNER_CREATED', collection: 'users', record_id: String(result.insertId) });
  return result.insertId;
}

export async function bootstrapOwnerFromEnv(log = console.log) {
  if (!env.CRM_OWNER_EMAIL || !env.CRM_OWNER_PASSWORD) return false;
  const [{ n }] = await db.query('SELECT COUNT(*) AS n FROM users WHERE studio_id = ?', [env.DEFAULT_STUDIO_ID]);
  if (n > 0) {
    log('[crm] CRM_OWNER_PASSWORD is still set but users already exist — remove it from the environment.');
    return false;
  }
  await createOwner({ email: env.CRM_OWNER_EMAIL, password: env.CRM_OWNER_PASSWORD, name: env.CRM_OWNER_NAME, studioId: env.DEFAULT_STUDIO_ID });
  log(`[crm] Owner account created for ${env.CRM_OWNER_EMAIL}. Remove CRM_OWNER_PASSWORD from the environment now.`);
  return true;
}

export async function purgeExpiredSessions() {
  await db.query('DELETE FROM sessions WHERE expires_at < UTC_TIMESTAMP(3)');
}
