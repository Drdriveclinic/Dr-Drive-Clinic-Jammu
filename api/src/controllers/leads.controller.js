import { notify } from '../services/notify.service.js';
import { insertLead, newLeadId, nowLabel } from '../crm/website.service.js';

/**
 * Public website enquiry → CRM lead (database only).
 * Listing, editing, importing and deleting leads is done inside the
 * authenticated CRM (/api/crm/*); those operations are no longer public.
 */
export async function createLead(req, res, next) {
  const body = req.validatedBody;
  const source = (body.source || 'contact').toString().slice(0, 40);
  const id = newLeadId('LEAD');
  const leadRecord = {
    id,
    ref: id,
    name: body.name,
    customer_name: body.customer_name || body.name,
    phone: body.phone,
    email: body.email || '',
    vehicle_type: body.vehicle_type || 'car',
    vehicle_model: body.vehicle_model || (body.vehicle_type === 'bike' ? 'Superbike' : 'Car'),
    vehicle_reg: body.vehicle_reg || 'N/A',
    service_slug: body.service_slug || null,
    service_name: body.service_name,
    source: source.toUpperCase(),
    message: body.message || `Direct ${source} submission from website`,
    notes: body.message || '',
    quote_total: '',
    manual_quote_set: false,
    stage: 'NEW',
    created_at: nowLabel()
  };
  const customer = {
    name: leadRecord.customer_name,
    phone: leadRecord.phone,
    email: body.email || null,
    vehicle_type: leadRecord.vehicle_type,
    vehicle_model: leadRecord.vehicle_model,
    vehicle_reg: body.vehicle_reg || null
  };

  try {
    await insertLead(leadRecord, { ip: req.ip });
  } catch (err) {
    console.error('[lead] database write failed:', err.message);
    // Safety net: still e-mail the studio so the enquiry is not lost, but tell the visitor the truth.
    await notify({
      type: 'lead',
      ref: `${id} (NOT SAVED IN CRM)`,
      customer,
      service: leadRecord.service_name,
      message: leadRecord.message,
      source,
      date: new Date().toISOString().split('T')[0],
      time: new Date().toLocaleTimeString('en-GB')
    }).catch(() => {});
    return next(Object.assign(new Error('We could not save your enquiry right now. Please call or WhatsApp us on +91 70061 34729.'), { statusCode: 503, code: 'SAVE_FAILED' }));
  }

  notify({
    type: 'lead',
    ref: id,
    customer,
    service: leadRecord.service_name,
    message: leadRecord.message,
    source,
    date: new Date().toISOString().split('T')[0],
    time: new Date().toLocaleTimeString('en-GB')
  }).catch((e) => console.error('[lead] notification failed:', e.message));

  res.status(201).json({
    ok: true,
    data: {
      lead_id: id,
      ref: id,
      message: 'Your enquiry has been received. Our studio team will get in touch shortly via WhatsApp.'
    }
  });
}
