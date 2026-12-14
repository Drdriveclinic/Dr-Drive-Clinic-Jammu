/**
 * Minimal, reviewable SQL migration runner.
 *
 * - Migrations live in api/migrations as NNN_name.up.sql / NNN_name.down.sql.
 * - Applied migrations are tracked in schema_migrations with a SHA-256 checksum;
 *   an applied file that is later edited is reported and blocks further runs.
 * - A named lock (GET_LOCK) prevents two app instances migrating at once.
 * - Note: MySQL/MariaDB DDL auto-commits, so each migration is written to be
 *   reversible with its down file (all DROPs use IF EXISTS).
 */
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import mysql from 'mysql2/promise';
import { env } from '../config/env.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const MIGRATIONS_DIR = path.resolve(__dirname, '../../migrations');

function listMigrations() {
  return fs
    .readdirSync(MIGRATIONS_DIR)
    .filter((f) => /^\d{3}_.+\.up\.sql$/.test(f))
    .sort()
    .map((f) => {
      const name = f.replace(/\.up\.sql$/, '');
      const upSql = fs.readFileSync(path.join(MIGRATIONS_DIR, f), 'utf8');
      const downFile = path.join(MIGRATIONS_DIR, `${name}.down.sql`);
      return {
        name,
        upSql,
        downSql: fs.existsSync(downFile) ? fs.readFileSync(downFile, 'utf8') : null,
        checksum: crypto.createHash('sha256').update(upSql).digest('hex')
      };
    });
}

async function connect(overrides = {}) {
  return mysql.createConnection({
    host: env.DB_HOST,
    port: env.DB_PORT,
    user: env.DB_USER,
    password: env.DB_PASS,
    database: env.DB_NAME,
    charset: 'utf8mb4',
    multipleStatements: true,
    ...overrides
  });
}

async function ensureTable(conn) {
  await conn.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
    name       VARCHAR(190) NOT NULL PRIMARY KEY,
    checksum   CHAR(64)     NOT NULL,
    applied_at DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
}

async function withLock(conn, fn) {
  const [[{ got }]] = await conn.query("SELECT GET_LOCK('tdc_schema_migrations', 30) AS got");
  if (got !== 1) throw new Error('Could not acquire migration lock (another instance is migrating).');
  try {
    return await fn();
  } finally {
    await conn.query("SELECT RELEASE_LOCK('tdc_schema_migrations')");
  }
}

export async function migrationStatus(opts = {}) {
  const conn = await connect(opts.connection);
  try {
    await ensureTable(conn);
    const [rows] = await conn.query('SELECT name, checksum, applied_at FROM schema_migrations ORDER BY name');
    const applied = new Map(rows.map((r) => [r.name, r]));
    return listMigrations().map((m) => ({
      name: m.name,
      applied: applied.has(m.name),
      applied_at: applied.get(m.name)?.applied_at || null,
      checksum_ok: applied.has(m.name) ? applied.get(m.name).checksum === m.checksum : null
    }));
  } finally {
    await conn.end();
  }
}

export async function migrateUp(opts = {}) {
  const log = opts.log || console.log;
  const conn = await connect(opts.connection);
  const ran = [];
  try {
    await ensureTable(conn);
    await withLock(conn, async () => {
      const [rows] = await conn.query('SELECT name, checksum FROM schema_migrations');
      const applied = new Map(rows.map((r) => [r.name, r.checksum]));
      for (const m of listMigrations()) {
        if (applied.has(m.name)) {
          if (applied.get(m.name) !== m.checksum) {
            throw new Error(`Applied migration ${m.name} was modified after it ran (checksum mismatch). Refusing to continue.`);
          }
          continue;
        }
        log(`[migrate] applying ${m.name}`);
        await conn.query(m.upSql);
        await conn.query('INSERT INTO schema_migrations (name, checksum) VALUES (?, ?)', [m.name, m.checksum]);
        ran.push(m.name);
      }
    });
    log(ran.length ? `[migrate] applied ${ran.length} migration(s)` : '[migrate] database is up to date');
    return ran;
  } finally {
    await conn.end();
  }
}

/** Reverts the most recent `steps` migrations (default 1). */
export async function migrateDown(steps = 1, opts = {}) {
  const log = opts.log || console.log;
  const conn = await connect(opts.connection);
  const reverted = [];
  try {
    await ensureTable(conn);
    await withLock(conn, async () => {
      const [rows] = await conn.query('SELECT name FROM schema_migrations ORDER BY name DESC LIMIT ?', [steps]);
      const byName = new Map(listMigrations().map((m) => [m.name, m]));
      for (const { name } of rows) {
        const m = byName.get(name);
        if (!m || !m.downSql) throw new Error(`No down migration available for ${name}`);
        log(`[migrate] reverting ${name}`);
        await conn.query(m.downSql);
        await conn.query('DELETE FROM schema_migrations WHERE name = ?', [name]);
        reverted.push(name);
      }
    });
    return reverted;
  } finally {
    await conn.end();
  }
}
