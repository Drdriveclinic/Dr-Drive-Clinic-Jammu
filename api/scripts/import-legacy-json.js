#!/usr/bin/env node
/**
 * Imports the server-side JSON files used before the database existed
 * (api/data/leads.json, api/data/appointments.json) into crm_leads.
 *
 * Safe by design:
 *  - read-only on the JSON files (they are kept untouched as a backup);
 *  - a lead whose id already exists in the database is skipped, never overwritten;
 *  - an appointment is imported as a lead only if no lead with the same ref exists;
 *  - prints a reconciliation report. Use --dry-run to only report.
 *
 *   node api/scripts/import-legacy-json.js [--dry-run] [dir]
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import db, { closePool } from '../src/db.js';
import { insertLeadInTx } from '../src/crm/website.service.js';
import { env } from '../src/config/env.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');
const dir = args.find((a) => !a.startsWith('--')) || path.resolve(__dirname, '../data');

const readJson = (f) => {
  const p = path.join(dir, f);
  if (!fs.existsSync(p)) return [];
  const raw = fs.readFileSync(p, 'utf8').trim();
  return raw ? JSON.parse(raw) : [];
};

const leads = readJson('leads.json');
const appts = readJson('appointments.json');
const report = { leads_in_file: leads.length, appointments_in_file: appts.length, imported: [], skipped_existing: [], errors: [] };

function apptToLead(a) {
  const ref = a.ref;
  return {
    id: ref,
    ref,
    name: a.customer_name,
    customer_name: a.customer_name,
    phone: a.customer_phone || a.phone || '',
    email: a.customer_email || a.email || '',
    vehicle_model: `${a.vehicle_brand || ''} ${a.vehicle_model || ''}`.trim() || 'Vehicle',
    vehicle_reg: a.vehicle_registration || 'N/A',
    service_slug: a.service_slug,
    service_name: a.service_name,
    preferred_date: a.date,
    preferred_time: String(a.time || '').slice(0, 5),
    source: 'ONLINE_BOOKING',
    message: a.notes || 'Online booking (imported from legacy JSON store)',
    stage: 'NEW',
    created_at: String(a.created_at || '').replace('T', ' ').slice(0, 16)
  };
}

const candidates = [
  ...leads.map((l) => ({ ...l, id: String(l.ref && String(l.ref).startsWith('DRC-') ? l.ref : l.id ?? l.ref) })),
  ...appts.filter((a) => a.ref).map(apptToLead)
];

try {
  for (const lead of candidates) {
    const id = String(lead.id);
    const existing = await db.query(
      'SELECT id FROM crm_leads WHERE studio_id = ? AND (id = ? OR (ref IS NOT NULL AND ref = ?)) LIMIT 1',
      [env.DEFAULT_STUDIO_ID, id, String(lead.ref || id)]
    );
    if (existing.length) {
      report.skipped_existing.push(id);
      continue;
    }
    if (dryRun) {
      report.imported.push(id + ' (dry-run)');
      continue;
    }
    try {
      await db.withTransaction((conn) => insertLeadInTx(conn, { ...lead, id, _imported_from: 'legacy-json' }));
      report.imported.push(id);
    } catch (err) {
      report.errors.push({ id, error: err.message });
    }
  }
  console.log(JSON.stringify(report, null, 2));
  process.exitCode = report.errors.length ? 1 : 0;
} finally {
  await closePool();
}
