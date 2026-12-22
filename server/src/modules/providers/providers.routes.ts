import { Router } from 'express';
import { requireAuth, requireRole } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import {
  getMyAvailability,
  getMyProfile,
  getProvider,
  listProviders,
  updateMyAvailability,
  updateMyProfile,
} from './providers.controller';
import {
  listProvidersQuerySchema,
  providerIdParamSchema,
  updateAvailabilitySchema,
  updateProfileSchema,
} from './providers.schemas';

export const providersRouter = Router();

providersRouter.get('/', validate({ query: listProvidersQuerySchema }), listProviders);

const providerOnly = [requireAuth, requireRole('provider')];

providersRouter.get('/me/profile', ...providerOnly, getMyProfile);
providersRouter.put(
  '/me/profile',
  ...providerOnly,
  validate({ body: updateProfileSchema }),
  updateMyProfile,
);
providersRouter.get('/me/availability', ...providerOnly, getMyAvailability);
providersRouter.put(
  '/me/availability',
  ...providerOnly,
  validate({ body: updateAvailabilitySchema }),
  updateMyAvailability,
);

providersRouter.get('/:id', validate({ params: providerIdParamSchema }), getProvider);
