#!/usr/bin/env node
/**
 * Usage:
 *   node api/scripts/migrate.js status
 *   node api/scripts/migrate.js up
 *   node api/scripts/migrate.js down [steps] [--i-have-a-verified-backup]
 *
 * "down" DROPS tables. It refuses to run when any CRM/business table holds
 * records, and always in production, unless --i-have-a-verified-backup is given.
 */
import { migrateUp, migrateDown, migrationStatus } from '../src/db/migrator.js';
import db from '../src/db.js';
import { env } from '../src/config/env.js';

const args = process.argv.slice(2);
const confirmed = args.includes('--i-have-a-verified-backup');
const [cmd = 'status', arg] = args.filter((a) => !a.startsWith('--'));

async function recordsAtRisk() {
  const tables = await db.query(
    `SELECT table_name AS t FROM information_schema.tables
      WHERE table_schema = DATABASE() AND (table_name LIKE 'crm\\_%' OR table_name IN ('appointments', 'users')) AND table_name <> 'crm_counters'`
  );
  let total = 0;
  for (const { t } of tables) {
    const [{ n }] = await db.query(`SELECT COUNT(*) AS n FROM \`${t}\``);
    total += Number(n);
  }
  return total;
}

try {
  if (cmd === 'up') {
    await migrateUp();
  } else if (cmd === 'down') {
    const steps = Math.max(1, parseInt(arg || '1', 10));
    if (!confirmed) {
      const atRisk = await recordsAtRisk();
      if (env.NODE_ENV === 'production' || atRisk > 0) {
        console.error(
          `[migrate] REFUSED: "down" drops tables. ${atRisk} record(s) would be at risk` +
            (env.NODE_ENV === 'production' ? ' and NODE_ENV=production' : '') +
            '. Take and verify a backup first, then re-run with --i-have-a-verified-backup.'
        );
        process.exit(3);
      }
    }
    const reverted = await migrateDown(steps);
    console.log(`[migrate] reverted: ${reverted.join(', ') || '(none)'}`);
  } else if (cmd === 'status') {
    const rows = await migrationStatus();
    for (const r of rows) {
      const flag = r.applied ? (r.checksum_ok ? 'applied ' : 'MODIFIED') : 'pending ';
      console.log(`${flag}  ${r.name}${r.applied_at ? '  (' + r.applied_at + ')' : ''}`);
    }
  } else {
    console.error('Unknown command. Use: status | up | down [steps]');
    process.exit(2);
  }
  process.exit(0);
} catch (err) {
  console.error('[migrate] FAILED:', err.message);
  process.exit(1);
}
