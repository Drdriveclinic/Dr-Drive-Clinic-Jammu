import { Router } from 'express';
import { createLead } from '../controllers/leads.controller.js';
import { validateBody } from '../middleware/validate.middleware.js';
import { writeLimiter } from '../middleware/rateLimiter.middleware.js';
import { honeypotCheck } from '../middleware/honeypot.middleware.js';
import { leadSubmissionSchema } from '../validators/lead.validator.js';

const router = Router();

// Public: website enquiry form only. Reading, editing, bulk-importing and
// deleting leads moved behind authentication at /api/crm (sync API).
router.post('/leads', writeLimiter, honeypotCheck, validateBody(leadSubmissionSchema), createLead);

export default router;
