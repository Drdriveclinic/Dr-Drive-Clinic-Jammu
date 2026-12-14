/**
 * Start-up tasks shared by every entry point (index.js, api/server.js).
 * Never throws: the public website must keep serving even if the database
 * is temporarily unreachable (the CRM API then returns 5xx, never fake data).
 */
import { env } from './config/env.js';
import db from './db.js';
import { migrateUp, migrationStatus } from './db/migrator.js';
import { bootstrapOwnerFromEnv, purgeExpiredSessions } from './crm/auth.js';
import { purgeIdempotencyKeys } from './crm/idempotency.js';

export async function initCrm(log = console.log) {
  try {
    if (!(await db.checkConnection())) {
      log('[crm] WARNING: database not reachable — CRM API unavailable until it is.');
      return;
    }
    if (env.AUTO_MIGRATE) {
      await migrateUp({ log });
    } else {
      const pending = (await migrationStatus()).filter((m) => !m.applied).map((m) => m.name);
      if (pending.length) log(`[crm] WARNING: pending migrations: ${pending.join(', ')} (run: npm run migrate)`);
    }
    await bootstrapOwnerFromEnv(log);
    const purge = () => Promise.all([purgeExpiredSessions().catch(() => 0), purgeIdempotencyKeys().catch(() => 0)]);
    await purge();
    setInterval(() => purge().catch(() => {}), 6 * 3600 * 1000).unref();
  } catch (err) {
    log('[crm] start-up task failed:', err.message);
  }
}
