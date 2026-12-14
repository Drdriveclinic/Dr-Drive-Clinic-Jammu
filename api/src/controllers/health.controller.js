import { checkConnection } from '../db.js';
import { migrationStatus } from '../db/migrator.js';
import { crmState } from '../startup.js';

/**
 * status:
 *   healthy   start-up complete, database connected, schema up to date
 *   starting  start-up still running (initializing / waiting_for_database / migrations_pending)
 *   failed    start-up failed (details in the runtime log only)
 *   degraded  start-up completed earlier but the database is not reachable now
 */
export async function getHealth(req, res, next) {
  try {
    const { phase } = crmState();
    const isDbConnected = await checkConnection();
    let schema = 'unknown';
    if (isDbConnected) {
      try {
        const rows = await migrationStatus();
        schema = rows.every((r) => r.applied && r.checksum_ok) ? 'up_to_date' : 'pending_migrations';
      } catch {
        schema = 'error';
      }
    }
    let status;
    if (phase === 'failed') status = 'failed';
    else if (phase !== 'ready') status = 'starting';
    else status = isDbConnected && schema === 'up_to_date' ? 'healthy' : 'degraded';
    res.json({
      ok: true,
      data: {
        status,
        startup: phase,
        timestamp: new Date().toISOString(),
        service: 'The Drive Clinic API',
        database: isDbConnected ? 'connected' : 'disconnected',
        schema
      }
    });
  } catch (err) {
    next(err);
  }
}
