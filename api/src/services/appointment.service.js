import crypto from 'crypto';
import db from '../db.js';
import { env } from '../config/env.js';
import { notify } from './notify.service.js';
import { insertLeadInTx, nowLabel } from '../crm/website.service.js';
import { normalizePhone } from '../crm/collections.js';

const CAPACITY_PER_SLOT = 2;
const DUPLICATE_WINDOW_MIN = 30;

function slugToName(slug) {
  return String(slug || 'studio-detailing').replace(/-/g, ' ').toUpperCase();
}

/**
 * Website booking → appointments row + CRM lead, in ONE transaction.
 * If the database is unavailable the booking fails with 503 (the studio is
 * still e-mailed as a safety net) — success is only reported after commit.
 */
export async function bookAppointment(payload) {
  const {
    service_slug,
    date = new Date().toISOString().slice(0, 10),
    time = '10:00',
    vehicle = {},
    customer,
    is_recurring = false,
    recurring_weeks = null,
    notes = '',
    source = 'booking_flow'
  } = payload;

  const cleanTime = time && time.length === 5 ? `${time}:00` : time || '10:00:00';
  const studioId = env.DEFAULT_STUDIO_ID;

  let result;
  try {
    result = await db.withTransaction(async (conn) => {
      // Serialise bookings per studio on one known row (the studio's change
      // counter, which the lead insert below needs anyway). Locking an empty
      // slot range alone takes InnoDB gap locks that deadlock under concurrency.
      // This must be the FIRST statement: MariaDB 11.8 snapshot isolation
      // rejects locking a row that changed after the transaction's first read.
      await conn.execute("SELECT value FROM crm_counters WHERE studio_id = ? AND name = 'change_seq' FOR UPDATE", [studioId]);
      const [svc] = await conn.execute('SELECT name FROM services WHERE slug = ? AND is_active = 1', [service_slug]);
      const serviceName = svc.length ? svc[0].name : slugToName(service_slug);

      const [slot] = await conn.execute(
        `SELECT id, ref, service_slug, service_name, customer_name, customer_phone,
                (created_at >= UTC_TIMESTAMP(3) - INTERVAL ${DUPLICATE_WINDOW_MIN} MINUTE) AS recent
           FROM appointments WHERE studio_id = ? AND date = ? AND time = ? AND status <> 'CANCELLED' FOR UPDATE`,
        [studioId, date, cleanTime]
      );
      // Same visitor submitting the same booking again (double click, retry,
      // back button): return the existing booking instead of taking a second slot.
      const phoneKey = normalizePhone(customer.phone);
      const same = slot.find((a) => Number(a.recent) === 1 && a.service_slug === service_slug && phoneKey && normalizePhone(a.customer_phone) === phoneKey);
      if (same) {
        return {
          ref: same.ref, date, time: cleanTime, service_slug, service_name: same.service_name,
          customer_name: same.customer_name, customer_phone: same.customer_phone, duplicate: true
        };
      }
      if (slot.length >= CAPACITY_PER_SLOT) {
        const err = new Error(`Selected slot on ${date} at ${cleanTime.substring(0, 5)} is no longer available.`);
        err.statusCode = 409;
        err.code = 'SLOT_UNAVAILABLE';
        throw err;
      }

      let ref;
      for (let i = 0; i < 10; i++) {
        const candidate = `DRC-${crypto.randomInt(10000, 100000)}`;
        const [taken] = await conn.execute('SELECT 1 FROM appointments WHERE ref = ?', [candidate]);
        if (!taken.length) {
          ref = candidate;
          break;
        }
      }
      if (!ref) throw new Error('Could not allocate a booking reference');

      const vehicleModel = `${vehicle.brand || ''} ${vehicle.model || ''}`.trim() || 'Vehicle';
      await conn.execute(
        `INSERT INTO appointments (studio_id, ref, lead_id, service_slug, service_name, customer_name, customer_phone, customer_email,
                                   vehicle_type, vehicle_brand, vehicle_model, vehicle_registration, date, time, status,
                                   is_recurring, recurring_weeks, notes, source)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'CONFIRMED', ?, ?, ?, ?)`,
        [
          studioId, ref, ref, service_slug, serviceName, customer.name, customer.phone, customer.email || null,
          vehicle.type || 'car', vehicle.brand || null, vehicle.model || null, vehicle.registration || null,
          date, cleanTime, is_recurring ? 1 : 0, recurring_weeks || null, notes || null, String(source).slice(0, 32)
        ]
      );

      await insertLeadInTx(
        conn,
        {
          id: ref,
          ref,
          name: customer.name,
          customer_name: customer.name,
          phone: customer.phone,
          email: customer.email || '',
          vehicle_type: vehicle.type || 'car',
          vehicle_model: vehicleModel,
          vehicle_reg: vehicle.registration || 'N/A',
          service_slug,
          service_name: serviceName,
          preferred_date: date,
          preferred_time: cleanTime.slice(0, 5),
          source: 'ONLINE_BOOKING',
          message: notes ? `${notes} (Online Booking ${date} ${cleanTime.slice(0, 5)})` : `Online booking for ${date} at ${cleanTime.slice(0, 5)}`,
          notes: notes || '',
          quote_total: '',
          manual_quote_set: false,
          stage: 'NEW',
          created_at: nowLabel()
        },
        { studioId }
      );

      return { ref, date, time: cleanTime, service_slug, service_name: serviceName, customer_name: customer.name, customer_phone: customer.phone };
    });
  } catch (err) {
    if (err.statusCode === 409) throw err;
    console.error('[booking] database write failed:', err.message);
    await notify({
      type: 'booking',
      ref: 'NOT SAVED IN CRM',
      customer,
      vehicle,
      service: { name: slugToName(service_slug) },
      message: notes,
      source,
      date,
      time: cleanTime
    }).catch(() => {});
    const e = new Error('We could not confirm your booking right now. Please call or WhatsApp us on +91 70061 34729.');
    e.statusCode = 503;
    e.code = 'SAVE_FAILED';
    throw e;
  }

  if (result.duplicate) return result; // already confirmed and notified the first time

  notify({
    type: 'booking',
    ref: result.ref,
    customer,
    vehicle,
    service: { name: result.service_name },
    message: notes,
    source,
    date,
    time: cleanTime
  }).catch((e) => console.error('[booking] notification failed:', e.message));

  return result;
}

/** Public (ICS download): returns only non-personal booking details. */
export async function getAppointmentByRef(ref) {
  const rows = await db.query('SELECT ref, date, time, status, service_name FROM appointments WHERE ref = ? LIMIT 1', [ref]);
  return rows.length ? rows[0] : null;
}
