import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import fs from 'fs';
import path from 'path';
import rateLimit from 'express-rate-limit';
import { fileURLToPath } from 'url';
import { env } from './config/env.js';
import routes from './routes/index.js';
import crmRoutes from './routes/crm.routes.js';
import { errorHandler } from './middleware/error.middleware.js';
import { requireCrmReady, requireCrmReadyExceptHealth } from './middleware/readiness.middleware.js';
import { generalLimiter, writeLimiter } from './middleware/rateLimiter.middleware.js';
import { notify } from './services/notify.service.js';
import { insertLead, newLeadId, nowLabel } from './crm/website.service.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DIST_DIR = path.resolve(__dirname, '../../dist');

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', /^\d+$/.test(env.TRUST_PROXY) ? Number(env.TRUST_PROXY) : env.TRUST_PROXY);

// Security headers (CSP relaxed: the site uses Google Fonts and CDN scripts)
app.use(
  helmet({
    contentSecurityPolicy: false,
    crossOriginEmbedderPolicy: false
  })
);

// ---------------------------------------------------------------------------
// Authenticated CRM API — same-origin only (no CORS), own body limits and a
// rate limit sized for several staff devices polling from one studio IP.
// ---------------------------------------------------------------------------
const crmLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 3000, standardHeaders: 'draft-7', legacyHeaders: false });
// Until start-up (database check + migrations) is complete, every API call except
// /api/health gets 503; website pages are unaffected.
app.use('/api', requireCrmReadyExceptHealth);
app.use('/api/crm', crmLimiter, crmRoutes);

// ---------------------------------------------------------------------------
// Public website API
// ---------------------------------------------------------------------------
const allowedOrigins = env.CORS_ORIGIN.split(',').map((s) => s.trim()).filter(Boolean);
if (env.NODE_ENV === 'development') allowedOrigins.push('http://localhost:8000', 'http://127.0.0.1:8000');
const publicCors = cors({
  origin: allowedOrigins.includes('*') ? true : allowedOrigins,
  methods: ['GET', 'POST', 'OPTIONS'],
  allowedHeaders: ['Content-Type'],
  credentials: false
});
app.use('/api', publicCors);
app.use(express.json({ limit: '10kb' }));
app.use(express.urlencoded({ extended: true, limit: '10kb' }));
app.use('/api', generalLimiter);
app.use('/api', routes);

// Website membership enquiry form (public page posts here) → CRM lead.
app.post('/crm/api/memberships/create', publicCors, requireCrmReady, writeLimiter, async (req, res) => {
  const body = req.body || {};
  const name = String(body.customer_name || body.name || '').trim().slice(0, 160);
  const phone = String(body.phone || '').replace(/[^0-9+]/g, '').slice(0, 20);
  if (!name || phone.replace(/\D/g, '').length < 10) {
    return res.status(400).json({ success: false, ok: false, error: 'Please enter your name and a valid phone number.' });
  }
  const email = String(body.email || '').trim().slice(0, 190);
  const vehicleModel = String(body.vehicle_model || 'Vehicle').trim().slice(0, 120);
  const vehicleReg = String(body.vehicle_reg || '').trim().slice(0, 32);
  const planName = String(body.plan_name || 'Signature Wash Club').trim().slice(0, 120);
  const billingCycle = String(body.billing_cycle || 'Monthly').trim().slice(0, 32);
  const price = Number(body.price) || '';
  const id = newLeadId('VIP');
  const message = `VIP Club Pass request: ${planName} (${billingCycle}${price ? ' - ₹' + price : ''}) for ${vehicleModel}${vehicleReg ? ' [' + vehicleReg + ']' : ''}`;
  try {
    await insertLead(
      {
        id,
        ref: id,
        name,
        customer_name: name,
        phone,
        email,
        vehicle_model: vehicleModel,
        vehicle_reg: vehicleReg || 'N/A',
        service_name: `VIP Membership: ${planName}`,
        source: 'VIP_MEMBERSHIP',
        message,
        notes: message,
        quote_total: price || '',
        manual_quote_set: !!price,
        stage: 'NEW',
        created_at: nowLabel()
      },
      { ip: req.ip }
    );
  } catch (err) {
    console.error('[membership] database write failed:', err.message);
    return res.status(503).json({ success: false, ok: false, error: 'We could not save your request right now. Please call or WhatsApp +91 70061 34729.' });
  }
  notify({
    type: 'membership_lead',
    ref: id,
    customer: { name, phone, email, vehicle_model: vehicleModel, vehicle_reg: vehicleReg },
    service: `VIP Membership: ${planName} (${billingCycle}${price ? ' - ₹' + price : ''})`,
    message,
    source: 'VIP_MEMBERSHIP',
    date: new Date().toISOString().slice(0, 10),
    time: new Date().toLocaleTimeString('en-GB')
  }).catch((e) => console.error('[membership] notification failed:', e.message));
  // The pass itself is issued by staff inside the CRM; this is a request reference.
  res.json({ success: true, ok: true, member_no: id, message: `Membership request ${id} received for ${name}. Our team will confirm shortly.` });
});

// Any other /crm/api/* call is a retired endpoint from the old browser-storage CRM.
app.all('/crm/api/*', (req, res) => {
  res.status(410).json({ ok: false, error: { code: 'GONE', message: 'This endpoint was retired. The CRM now uses /api/crm.' } });
});

// 404 handler for unmatched API routes
app.all('/api/*', (req, res) => {
  res.status(404).json({
    ok: false,
    error: {
      message: `Endpoint ${req.method} ${req.originalUrl} not found`,
      code: 'NOT_FOUND'
    }
  });
});

// Centralized error handler for API
app.use(errorHandler);

// Static Website & CRM (Node.js production deployment)
if (fs.existsSync(DIST_DIR)) {
  // Never serve server-side source or package manifests as static files.
  app.use((req, res, next) => {
    if (/\.(js|json)$/i.test(req.path) && /^\/crm\/(server\.js|package\.json)$/i.test(req.path)) return res.status(404).end();
    if (/\/(package(-lock)?\.json|\.env.*)$/i.test(req.path)) return res.status(404).end();
    next();
  });

  // The CRM shell must always be fetched fresh so every device runs the same version.
  const sendCrm = (file) => (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.sendFile(path.join(DIST_DIR, 'crm', file));
  };
  app.get(['/crm', '/crm/', '/crm/index.html'], sendCrm('index.html'));
  app.get(['/crm/login', '/crm/login.html'], sendCrm('login.html'));

  app.use(express.static(DIST_DIR, { extensions: ['html'] }));

  app.get('/crm/*', sendCrm('index.html'));

  // Clean URL static routing
  app.get('*', (req, res) => {
    const cleanPath = req.path.replace(/^\/+|\/+$/g, '');
    const possibleIndex = path.join(DIST_DIR, cleanPath, 'index.html');
    if (cleanPath && !cleanPath.includes('..') && fs.existsSync(possibleIndex)) {
      return res.sendFile(possibleIndex);
    }
    const possibleHtml = path.join(DIST_DIR, `${cleanPath}.html`);
    if (cleanPath && !cleanPath.includes('..') && fs.existsSync(possibleHtml)) {
      return res.sendFile(possibleHtml);
    }
    res.sendFile(path.join(DIST_DIR, 'index.html'));
  });
}

export default app;
