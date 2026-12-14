import { Router } from 'express';
import { createAppointment, downloadAppointmentIcs } from '../controllers/appointments.controller.js';
import { validateBody } from '../middleware/validate.middleware.js';
import { writeLimiter } from '../middleware/rateLimiter.middleware.js';
import { honeypotCheck } from '../middleware/honeypot.middleware.js';
import { appointmentBookingSchema } from '../validators/appointment.validator.js';

const router = Router();

// Public: create a booking, download its calendar file.
// The booking list (customer personal data) moved behind authentication: GET /api/crm/appointments.
router.post('/appointments', writeLimiter, honeypotCheck, validateBody(appointmentBookingSchema), createAppointment);

router.get('/appointments/:ref/ics', downloadAppointmentIcs);

export default router;
