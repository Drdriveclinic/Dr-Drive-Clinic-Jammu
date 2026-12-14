/**
 * Readiness guard: database-dependent API calls are answered with 503 until
 * start-up (database check and migrations) has completed. /api/health and the
 * website pages are not guarded.
 */
import { crmState } from '../startup.js';

const PHONE = '+91 70061 34729';

export function requireCrmReady(req, res, next) {
  const { phase } = crmState();
  if (phase === 'ready') return next();
  const failed = phase === 'failed';
  res.set('Retry-After', failed ? '300' : '15');
  res.status(503).json({
    ok: false,
    error: {
      code: failed ? 'SERVICE_UNAVAILABLE' : 'SERVICE_STARTING',
      message: failed
        ? `Our booking system is temporarily unavailable. Please call or WhatsApp us on ${PHONE}.`
        : 'The system is starting up. Please try again in a few seconds.'
    }
  });
}

/** Guard for everything under /api except the health check. */
export function requireCrmReadyExceptHealth(req, res, next) {
  if (req.path === '/health') return next();
  return requireCrmReady(req, res, next);
}
