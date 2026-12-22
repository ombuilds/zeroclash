import type { Request, Response } from 'express';
import { asyncHandler } from '../../utils/asyncHandler';
import type {
  SlotsQuery,
  UpdateAvailabilityInput,
  UpdateProfileInput,
} from './providers.schemas';
import {
  getOwnAvailability,
  getOwnProfile,
  getPublicProvider,
  listPublicProviders,
  updateOwnAvailability,
  updateOwnProfile,
} from './providers.service';

export const listProviders = asyncHandler(async (req: Request, res: Response) => {
  const query = req.validated?.query as { page: number; limit: number };
  const result = await listPublicProviders(query.page, query.limit);
  res.status(200).json(result);
});

export const getProvider = asyncHandler(async (req: Request, res: Response) => {
  const params = req.validated?.params as { id: string };
  const provider = await getPublicProvider(params.id);
  res.status(200).json({ provider });
});

export const getMyProfile = asyncHandler(async (req: Request, res: Response) => {
  const profile = await getOwnProfile(req.user!);
  res.status(200).json({ profile });
});

export const updateMyProfile = asyncHandler(async (req: Request, res: Response) => {
  const input = req.validated?.body as UpdateProfileInput;
  const profile = await updateOwnProfile(req.user!, input);
  res.status(200).json({ profile });
});

export const getMyAvailability = asyncHandler(async (req: Request, res: Response) => {
  const availability = await getOwnAvailability(req.user!);
  res.status(200).json(availability);
});

export const updateMyAvailability = asyncHandler(async (req: Request, res: Response) => {
  const input = req.validated?.body as UpdateAvailabilityInput;
  const profile = await updateOwnAvailability(req.user!, input);
  res.status(200).json({ profile });
});

export type { SlotsQuery };
