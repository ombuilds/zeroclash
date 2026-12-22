import { Router } from 'express';
import { validate } from '../../middleware/validate';
import { providerIdParamSchema, slotsQuerySchema } from '../providers/providers.schemas';
import { listSlotsHandler } from './bookings.controller';

export const slotsRouter = Router();

slotsRouter.get(
  '/:id/slots',
  validate({ params: providerIdParamSchema, query: slotsQuerySchema }),
  listSlotsHandler,
);
