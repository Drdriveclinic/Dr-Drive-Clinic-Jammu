/**
 * Authenticated CRM API, mounted at /api/crm (same origin only — no CORS).
 */
import express, { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import db from '../db.js';
import {
  HttpError,
  login,
  logout,
  requireAuth,
  requireCsrfHeader,
  setSessionCookie,
  clearSessionCookie,
  publicUser,
  listUsers,
  createUser,
  deleteUser,
  changePassword
} from '../crm/auth.js';
import { getState, getChanges, applySync, nextNumber, getStockMovements } from '../crm/store.service.js';
import { readIdempotencyKey, requestHash } from '../crm/idempotency.js';
import { createUpload, listUploads, listItems, resolveItem, importAllNew } from '../crm/recovery.service.js';
import { COLLECTION_NAMES, canManageUsers, isPrivileged } from '../crm/collections.js';

const router = Router();

// No caching of CRM responses anywhere (browser, CDN, proxies).
router.use((req, res, next) => {
  res.setHeader('Cache-Control', 'no-store, private');
  res.setHeader('Pragma', 'no-cache');
  next();
});

router.use('/recovery/upload', express.json({ limit: '26mb' }));
router.use(express.json({ limit: '2mb' }));
router.use(requireCsrfHeader);

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { ok: false, error: { code: 'RATE_LIMITED', message: 'Too many sign-in attempts. Please wait 15 minutes.' } }
});

const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

function parse(schema, value) {
  const r = schema.safeParse(value);
  if (!r.success) {
    const first = r.error.issues[0];
    throw new HttpError(400, 'VALIDATION', `${first.path.join('.') || 'input'}: ${first.message}`);
  }
  return r.data;
}

// ------------------------------------------------------------------ auth ---

router.post(
  '/auth/login',
  loginLimiter,
  wrap(async (req, res) => {
    const body = parse(z.object({ email: z.string().max(190), password: z.string().max(200) }), req.body);
    const { token, user } = await login({ ...body, ip: req.ip, userAgent: req.headers['user-agent'] });
    setSessionCookie(res, token);
    res.json({ ok: true, data: { user } });
  })
);

router.post(
  '/auth/logout',
  wrap(async (req, res) => {
    await logout(req);
    clearSessionCookie(res);
    res.json({ ok: true });
  })
);

router.use(requireAuth);

router.get('/auth/me', (req, res) => {
  res.json({ ok: true, data: { user: publicUser(req.auth.user) } });
});

router.post(
  '/auth/change-password',
  wrap(async (req, res) => {
    const body = parse(z.object({ current_password: z.string().max(200), new_password: z.string().max(200) }), req.body);
    await changePassword(req.auth.user, body);
    res.json({ ok: true });
  })
);

// ----------------------------------------------------------------- data ----

router.get(
  '/state',
  wrap(async (req, res) => {
    const state = await getState(req.auth.user, req.auth.studioId);
    const users = await listUsers(req.auth.studioId);
    res.json({ ok: true, data: { ...state, users, me: publicUser(req.auth.user) } });
  })
);

router.get(
  '/changes',
  wrap(async (req, res) => {
    const since = parse(z.coerce.number().int().min(0), req.query.since ?? 0);
    const data = await getChanges(req.auth.user, req.auth.studioId, since);
    res.json({ ok: true, data });
  })
);

const recordId = z.union([z.string().min(1).max(80), z.number()]).transform((v) => String(v));
const opSchema = z.discriminatedUnion('op', [
  z.object({ op: z.literal('upsert'), collection: z.enum(COLLECTION_NAMES), id: recordId, version: z.number().int().min(0).optional(), data: z.record(z.any()) }),
  z.object({ op: z.literal('delete'), collection: z.enum(COLLECTION_NAMES), id: recordId, version: z.number().int().min(1) }),
  z.object({
    op: z.literal('adjust_stock'),
    id: recordId,
    delta: z.number().int(),
    reason: z.string().max(32).optional(),
    ref_type: z.string().max(32).optional(),
    ref_id: z.string().max(80).optional(),
    note: z.string().max(255).optional()
  }),
  z.object({ op: z.literal('set_stock'), id: recordId, value: z.number().int().min(0), reason: z.string().max(32).optional(), note: z.string().max(255).optional() })
]);

router.post(
  '/sync',
  wrap(async (req, res) => {
    const { ops } = parse(z.object({ ops: z.array(opSchema).min(1).max(500) }), req.body);
    const key = readIdempotencyKey(req);
    const hash = key ? requestHash('sync', ops) : null;
    const { data, replayed } = await applySync(req.auth.user, req.auth.studioId, ops, req.ip, { key, hash });
    if (replayed) res.set('Idempotent-Replayed', 'true');
    res.json({ ok: true, data, replayed });
  })
);

router.post(
  '/numbers/:kind',
  wrap(async (req, res) => {
    const kind = parse(z.enum(['invoice', 'job_card', 'warranty', 'membership']), req.params.kind);
    const key = readIdempotencyKey(req);
    const { number, replayed } = await nextNumber(req.auth.user, req.auth.studioId, kind, { key, hash: key ? requestHash('numbers:' + kind, null) : null });
    if (replayed) res.set('Idempotent-Replayed', 'true');
    res.json({ ok: true, data: { number }, replayed });
  })
);

router.get(
  '/inventory/:id/movements',
  wrap(async (req, res) => {
    const rows = await getStockMovements(req.auth.user, req.auth.studioId, req.params.id, req.query.limit);
    res.json({ ok: true, data: rows });
  })
);

// Website bookings (read-only, staff only).
router.get(
  '/appointments',
  wrap(async (req, res) => {
    const rows = await db.query(
      `SELECT ref, lead_id, date, time, status, source, service_slug, service_name, customer_name, customer_phone, customer_email,
              vehicle_brand, vehicle_model, vehicle_registration, notes, created_at
         FROM appointments WHERE studio_id = ? ORDER BY date DESC, time ASC LIMIT 1000`,
      [req.auth.studioId]
    );
    res.json({ ok: true, data: rows });
  })
);

// ---------------------------------------------------------------- users ----

router.get(
  '/users',
  wrap(async (req, res) => {
    res.json({ ok: true, data: await listUsers(req.auth.studioId) });
  })
);

router.post(
  '/users',
  wrap(async (req, res) => {
    const body = parse(z.object({ name: z.string().max(160), email: z.string().max(190), password: z.string().max(200), role: z.string().max(64) }), req.body);
    const user = await createUser(req.auth.user, body);
    res.status(201).json({ ok: true, data: user });
  })
);

router.delete(
  '/users/:id',
  wrap(async (req, res) => {
    const id = parse(z.coerce.number().int().positive(), req.params.id);
    res.json({ ok: true, data: await deleteUser(req.auth.user, id) });
  })
);

// ---------------------------------------------------------------- audit ----

router.get(
  '/audit',
  wrap(async (req, res) => {
    if (!canManageUsers(req.auth.user)) throw new HttpError(403, 'FORBIDDEN', 'Owner only.');
    const params = [req.auth.studioId];
    let where = 'a.studio_id = ?';
    if (req.query.collection) {
      where += ' AND a.collection = ?';
      params.push(String(req.query.collection));
    }
    if (req.query.record_id) {
      where += ' AND a.record_id = ?';
      params.push(String(req.query.record_id));
    }
    const rows = await db.query(
      `SELECT a.id, a.action, a.collection, a.record_id, a.before_data, a.after_data, a.meta, a.ip, a.created_at, u.name AS user_name
         FROM crm_audit_log a LEFT JOIN users u ON u.id = a.user_id WHERE ${where} ORDER BY a.id DESC LIMIT 500`,
      params
    );
    res.json({ ok: true, data: rows });
  })
);

// -------------------------------------------------------------- recovery ---

router.post(
  '/recovery/upload',
  wrap(async (req, res) => {
    const body = parse(z.object({ raw: z.string().min(2), device_label: z.string().max(120).optional() }), req.body);
    const data = await createUpload(req.auth.user, req.auth.studioId, { ...body, user_agent: req.headers['user-agent'] }, req.ip);
    res.status(201).json({ ok: true, data });
  })
);

router.get(
  '/recovery/uploads',
  wrap(async (req, res) => {
    res.json({ ok: true, data: await listUploads(req.auth.user, req.auth.studioId) });
  })
);

router.get(
  '/recovery/uploads/:id/items',
  wrap(async (req, res) => {
    const id = parse(z.coerce.number().int().positive(), req.params.id);
    const status = req.query.status ? parse(z.enum(['PENDING', 'RESOLVED']), req.query.status) : undefined;
    res.json({ ok: true, data: await listItems(req.auth.user, req.auth.studioId, id, { status }) });
  })
);

router.post(
  '/recovery/items/:id/resolve',
  wrap(async (req, res) => {
    const id = parse(z.coerce.number().int().positive(), req.params.id);
    const { action } = parse(z.object({ action: z.enum(['import', 'import_copy', 'replace_server', 'keep_server', 'discard']) }), req.body);
    res.json({ ok: true, data: await resolveItem(req.auth.user, req.auth.studioId, id, action, req.ip) });
  })
);

router.post(
  '/recovery/uploads/:id/import-new',
  wrap(async (req, res) => {
    const id = parse(z.coerce.number().int().positive(), req.params.id);
    res.json({ ok: true, data: await importAllNew(req.auth.user, req.auth.studioId, id, req.ip) });
  })
);

// ------------------------------------------------------------ errors -------

router.use((req, res) => {
  res.status(404).json({ ok: false, error: { code: 'NOT_FOUND', message: `Endpoint ${req.method} ${req.originalUrl} not found` } });
});

// eslint-disable-next-line no-unused-vars
router.use((err, req, res, next) => {
  const status = err.statusCode || (err.type === 'entity.too.large' ? 413 : err.type === 'entity.parse.failed' ? 400 : 500);
  if (status >= 500) console.error('[crm] error:', err.code || '', err.message);
  res.status(status).json({
    ok: false,
    error: {
      code: err.code || (status === 500 ? 'SERVER_ERROR' : 'ERROR'),
      message: status === 500 ? 'Server error — the change was not saved.' : err.message,
      details: err.details || undefined
    }
  });
});

export { isPrivileged };
export default router;
