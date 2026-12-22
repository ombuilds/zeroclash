import { Router } from 'express';
import { requireAuth, requireRole } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import {
  cancelBookingHandler,
  createBookingHandler,
  getBookingHandler,
  listBookingsHandler,
  rescheduleBookingHandler,
} from './bookings.controller';
import {
  bookingIdParamSchema,
  cancelBookingSchema,
  createBookingSchema,
  listBookingsQuerySchema,
  rescheduleBookingSchema,
} from './bookings.schemas';

export const bookingsRouter = Router();

bookingsRouter.use(requireAuth);

bookingsRouter.post(
  '/',
  requireRole('customer'),
  validate({ body: createBookingSchema }),
  createBookingHandler,
);
bookingsRouter.get('/', validate({ query: listBookingsQuerySchema }), listBookingsHandler);
bookingsRouter.get('/:id', validate({ params: bookingIdParamSchema }), getBookingHandler);
bookingsRouter.patch(
  '/:id/cancel',
  requireRole('customer'),
  validate({ params: bookingIdParamSchema, body: cancelBookingSchema }),
  cancelBookingHandler,
);
bookingsRouter.patch(
  '/:id/reschedule',
  requireRole('customer'),
  validate({ params: bookingIdParamSchema, body: rescheduleBookingSchema }),
  rescheduleBookingHandler,
);
