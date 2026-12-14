/**
 * Registry of CRM collections (the keys the CRM front end uses in `state`)
 * and the table + indexed columns each one is stored in.
 */

export function normalizePhone(phone) {
  const digits = String(phone ?? '').replace(/[^0-9]/g, '');
  if (digits.length < 6) return null;
  return digits.length > 10 ? digits.slice(-10) : digits;
}

const str = (max) => (v) => {
  if (v === undefined || v === null) return null;
  const s = String(v).trim();
  return s === '' ? null : s.slice(0, max);
};

const money = (v) => {
  if (v === undefined || v === null || v === '') return null;
  const n = Number(String(v).replace(/[^0-9.\-]/g, ''));
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : null;
};

const first = (...vals) => vals.find((v) => v !== undefined && v !== null && v !== '');

/** Finance data is restricted to the owner and studio managers. */
export const FINANCE_COLLECTIONS = new Set(['expenses', 'staff', 'salaryPayouts']);

export const COLLECTIONS = {
  leads: {
    table: 'crm_leads',
    order: 'DESC',
    columns: (d) => ({
      ref: str(64)(first(d.ref, d.lead_no)),
      customer_name: str(160)(first(d.customer_name, d.name)),
      phone_norm: normalizePhone(d.phone),
      stage: str(32)(d.stage),
      source: str(40)(d.source)
    })
  },
  customers: {
    table: 'crm_customers',
    order: 'DESC',
    columns: (d) => ({
      name: str(160)(first(d.name, d.customer_name)),
      phone_norm: normalizePhone(d.phone)
    }),
    duplicateKey: (d) => (normalizePhone(d.phone) ? { column: 'phone_norm', value: normalizePhone(d.phone), label: 'phone number' } : null)
  },
  jobCards: {
    table: 'crm_job_cards',
    order: 'DESC',
    columns: (d) => ({
      customer_name: str(160)(d.customer_name),
      phone_norm: normalizePhone(d.phone),
      service_status: str(32)(d.service_status),
      payment_status: str(32)(d.payment_status),
      total_amount: money(d.total_amount)
    })
  },
  invoices: {
    table: 'crm_invoices',
    order: 'DESC',
    columns: (d) => ({
      job_id: str(80)(d.job_id),
      customer_name: str(160)(d.customer_name),
      phone_norm: normalizePhone(d.phone),
      status: str(32)(d.status),
      amount: money(d.amount),
      invoice_date: str(32)(d.date)
    })
  },
  inventory: {
    table: 'crm_inventory_items',
    order: 'ASC',
    columns: (d) => ({
      sku: str(64)(d.sku),
      name: str(190)(d.name),
      category: str(64)(d.category),
      unit_cost: money(d.cost),
      price: money(d.price)
    }),
    duplicateKey: (d) => (str(64)(d.sku) ? { column: 'sku', value: str(64)(d.sku), label: 'SKU' } : null)
  },
  membershipPlans: {
    table: 'crm_membership_plans',
    order: 'ASC',
    columns: (d) => ({ name: str(160)(d.name), price: money(d.price) })
  },
  memberships: {
    table: 'crm_memberships',
    order: 'DESC',
    columns: (d) => ({
      member_no: str(64)(d.member_no),
      customer_name: str(160)(d.customer_name),
      phone_norm: normalizePhone(d.phone),
      status: str(32)(d.status),
      expiry_date: str(32)(d.expiry_date)
    })
  },
  warranties: {
    table: 'crm_warranties',
    order: 'DESC',
    columns: (d) => ({
      cert_no: str(64)(d.cert_no),
      customer_name: str(160)(d.customer_name),
      phone_norm: normalizePhone(d.phone),
      status: str(32)(d.status)
    })
  },
  expenses: {
    table: 'crm_expenses',
    order: 'DESC',
    columns: (d) => ({ category: str(64)(d.category), amount: money(d.amount), expense_date: str(32)(d.date) })
  },
  staff: {
    table: 'crm_staff',
    order: 'ASC',
    columns: (d) => ({ name: str(160)(d.name), role: str(80)(d.role) })
  },
  salaryPayouts: {
    table: 'crm_salary_payouts',
    order: 'DESC',
    columns: (d) => ({ staff_name: str(160)(d.staff_name), month: str(32)(d.month), net_salary: money(d.net_salary) })
  },
  campaigns: {
    table: 'crm_campaigns',
    order: 'DESC',
    columns: (d) => ({ name: str(160)(first(d.name, d.title)), status: str(32)(d.status) })
  }
};

export const COLLECTION_NAMES = Object.keys(COLLECTIONS);

export const OWNER_ROLE = 'Master Administrator';
export const MANAGER_ROLE = 'Studio Manager';
export const STAFF_ROLES = ['Studio Manager', 'Senior Detailer', 'Front Desk Executive', 'Inventory Officer'];

export function isPrivileged(user) {
  return !!user && (user.is_owner || user.role === OWNER_ROLE || user.role === MANAGER_ROLE);
}

/** Server-side authorization: can this user read/write this collection? */
export function canAccess(user, collection) {
  if (!user || !COLLECTIONS[collection]) return false;
  if (FINANCE_COLLECTIONS.has(collection)) return isPrivileged(user);
  return true;
}

export function canManageUsers(user) {
  return !!user && (user.is_owner || user.role === OWNER_ROLE);
}
