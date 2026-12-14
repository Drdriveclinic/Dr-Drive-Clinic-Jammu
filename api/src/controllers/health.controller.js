import { checkConnection } from '../db.js';
import { migrationStatus } from '../db/migrator.js';

export async function getHealth(req, res, next) {
  try {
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
    res.json({
      ok: true,
      data: {
        status: isDbConnected ? 'healthy' : 'degraded',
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
