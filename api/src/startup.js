/**
 * Start-up tasks shared by every entry point (index.js, api/server.js).
 *
 * The HTTP server starts listening first (Hostinger loads the entry file with
 * require(), so the entry file must not use top-level await); these tasks then
 * run in the background. Until they finish, the readiness guard
 * (middleware/readiness.middleware.js) answers database-dependent API calls
 * with 503, while the website pages and /api/health keep working.
 *
 * Phases:
 *   initializing          first attempt still running
 *   waiting_for_database  database not reachable; retried every 15 s
 *   migrations_pending    AUTO_MIGRATE is off and migrations are pending; re-checked every 15 s
 *   failed                a migration failed or an applied migration was modified;
 *                         CRM API stays off until the cause is fixed and the app restarted
 *   ready                 schema up to date; CRM API on
 */
import { env } from './config/env.js';
import db from './db.js';
import { migrateUp, migrationStatus } from './db/migrator.js';
import { bootstrapOwnerFromEnv, purgeExpiredSessions } from './crm/auth.js';
import { purgeIdempotencyKeys } from './crm/idempotency.js';

const RETRY_MS = 15000;
const PURGE_MS = 6 * 3600 * 1000;

const state = { phase: 'initializing', since: new Date().toISOString() };
let running = null;
let purgeTimer = null;

function setPhase(phase) {
  if (state.phase !== phase) {
    state.phase = phase;
    state.since = new Date().toISOString();
  }
}

/** Current start-up phase (no error details: those go to the log only). */
export function crmState() {
  return { phase: state.phase, since: state.since };
}

export function isCrmReady() {
  return state.phase === 'ready';
}

const sleep = (ms) =>
  new Promise((resolve) => {
    const t = setTimeout(resolve, ms);
    if (t.unref) t.unref();
  });

function startPurge(log) {
  if (purgeTimer) return;
  const purge = () => Promise.all([purgeExpiredSessions().catch(() => 0), purgeIdempotencyKeys().catch(() => 0)]);
  purge().catch((err) => log('[crm] session clean-up failed:', err));
  purgeTimer = setInterval(() => purge().catch(() => {}), PURGE_MS);
  purgeTimer.unref();
}

/** One start-up attempt. Returns 'ready' or 'retry'; throws on a migration failure. */
async function attempt(log) {
  if (!(await db.checkConnection())) {
    setPhase('waiting_for_database');
    log(`[crm] WARNING: database not reachable — CRM API unavailable until it is. Retrying in ${RETRY_MS / 1000} s.`);
    return 'retry';
  }
  if (env.AUTO_MIGRATE) {
    await migrateUp({ log });
  }
  const status = await migrationStatus();
  const modified = status.filter((m) => m.applied && !m.checksum_ok).map((m) => m.name);
  if (modified.length) {
    throw new Error(`Applied migration(s) modified after they ran (checksum mismatch): ${modified.join(', ')}`);
  }
  const pending = status.filter((m) => !m.applied).map((m) => m.name);
  if (pending.length) {
    setPhase('migrations_pending');
    log(`[crm] WARNING: pending migrations: ${pending.join(', ')} (run: npm run migrate, or set AUTO_MIGRATE=true). Re-checking in ${RETRY_MS / 1000} s.`);
    return 'retry';
  }
  setPhase('ready');
  log('[crm] start-up complete: database connected, schema up to date.');
  try {
    await bootstrapOwnerFromEnv(log);
  } catch (err) {
    // Does not block the CRM: other accounts keep working. Full error for diagnosis.
    log('[crm] owner account was NOT created:', err);
  }
  startPurge(log);
  return 'ready';
}

/**
 * Runs the start-up tasks, retrying while the database is unreachable or
 * migrations are pending. Never rejects. Repeated calls share one run.
 */
export function initCrm(log = console.log) {
  if (running) return running;
  running = (async () => {
    for (;;) {
      try {
        if ((await attempt(log)) === 'ready') return crmState();
      } catch (err) {
        setPhase('failed');
        // Full error object (message, code, SQL state, stack) for the runtime log.
        log('[crm] START-UP FAILED — CRM API disabled until the cause is fixed and the app restarted:', err);
        return crmState();
      }
      await sleep(RETRY_MS);
    }
  })();
  return running;
}
