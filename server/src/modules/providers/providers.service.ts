import type { Types } from 'mongoose';
import { Booking } from '../../models/Booking';
import { ProviderProfile, type IProviderProfile, type ProviderProfileDocument } from '../../models/ProviderProfile';
import { User } from '../../models/User';
import type { AuthUser } from '../../middleware/auth';
import type { SlotSettings } from '../../services/slots.service';
import { AppError } from '../../utils/httpError';
import { ensureProviderProfile } from '../auth/auth.service';
import type {
  UpdateAvailabilityInput,
  UpdateProfileInput,
} from './providers.schemas';

export interface ProviderPublic {
  id: string;
  name: string;
  specialty: string;
  bio: string;
  timezone: string;
  slotDurationMinutes: number;
  bufferMinutes: number;
}

export interface ProviderProfileView extends ProviderPublic {
  userId: string;
  email: string;
  minNoticeMinutes: number;
  weeklyAvailability: IProviderProfile['weeklyAvailability'];
  gridLocked: boolean;
  profileComplete: boolean;
}

export function isProfileComplete(
  profile: Pick<IProviderProfile, 'specialty' | 'weeklyAvailability'>,
): boolean {
  return profile.specialty.trim().length > 0 && profile.weeklyAvailability.length > 0;
}

export function toSlotSettings(profile: IProviderProfile): SlotSettings {
  return {
    timezone: profile.timezone,
    slotDurationMinutes: profile.slotDurationMinutes,
    bufferMinutes: profile.bufferMinutes,
    minNoticeMinutes: profile.minNoticeMinutes,
    weeklyAvailability: profile.weeklyAvailability.map((window) => ({
      dayOfWeek: window.dayOfWeek,
      startMinute: window.startMinute,
      endMinute: window.endMinute,
    })),
  };
}

function normalizeAvailability(
  windows: IProviderProfile['weeklyAvailability'],
): IProviderProfile['weeklyAvailability'] {
  return windows
    .map((window) => ({
      dayOfWeek: window.dayOfWeek,
      startMinute: window.startMinute,
      endMinute: window.endMinute,
    }))
    .sort((a, b) => a.dayOfWeek - b.dayOfWeek || a.startMinute - b.startMinute);
}

function toProfileView(
  profile: ProviderProfileDocument,
  user: { id: string; name: string; email: string },
  gridLocked: boolean,
): ProviderProfileView {
  return {
    id: String(profile._id),
    userId: user.id,
    name: user.name,
    email: user.email,
    specialty: profile.specialty,
    bio: profile.bio,
    timezone: profile.timezone,
    slotDurationMinutes: profile.slotDurationMinutes,
    bufferMinutes: profile.bufferMinutes,
    minNoticeMinutes: profile.minNoticeMinutes,
    weeklyAvailability: normalizeAvailability(profile.weeklyAvailability),
    gridLocked,
    profileComplete: isProfileComplete(profile),
  };
}

async function hasGridLock(
  providerId: Types.ObjectId | string,
  now: Date = new Date(),
): Promise<boolean> {
  const blocking = await Booking.exists({
    providerId,
    status: 'confirmed',
    endsAt: { $gt: now },
  });
  return blocking !== null;
}

export async function getOwnProfile(user: AuthUser): Promise<ProviderProfileView> {
  const profile = await ensureProviderProfile(user.id);
  const gridLocked = await hasGridLock(profile._id);
  return toProfileView(profile, user, gridLocked);
}

export async function updateOwnProfile(
  user: AuthUser,
  input: UpdateProfileInput,
): Promise<ProviderProfileView> {
  const profile = await ensureProviderProfile(user.id);
  const gridChanged =
    input.timezone !== profile.timezone ||
    input.slotDurationMinutes !== profile.slotDurationMinutes ||
    input.bufferMinutes !== profile.bufferMinutes;

  if (gridChanged && (await hasGridLock(profile._id))) {
    throw new AppError(
      409,
      'PROFILE_LOCKED',
      'Appointment length, buffer, and timezone cannot change while you have upcoming appointments.',
    );
  }

  profile.specialty = input.specialty;
  profile.bio = input.bio;
  profile.timezone = input.timezone;
  profile.slotDurationMinutes = input.slotDurationMinutes;
  profile.bufferMinutes = input.bufferMinutes;
  profile.minNoticeMinutes = input.minNoticeMinutes;
  await profile.save();

  return toProfileView(profile, user, await hasGridLock(profile._id));
}

export async function getOwnAvailability(user: AuthUser): Promise<{
  timezone: string;
  weeklyAvailability: IProviderProfile['weeklyAvailability'];
}> {
  const profile = await ensureProviderProfile(user.id);
  return {
    timezone: profile.timezone,
    weeklyAvailability: normalizeAvailability(profile.weeklyAvailability),
  };
}

export async function updateOwnAvailability(
  user: AuthUser,
  input: UpdateAvailabilityInput,
): Promise<ProviderProfileView> {
  const profile = await ensureProviderProfile(user.id);
  profile.weeklyAvailability = normalizeAvailability(input.weeklyAvailability);
  await profile.save();
  return toProfileView(profile, user, await hasGridLock(profile._id));
}

export async function listPublicProviders(page: number, limit: number): Promise<{
  items: ProviderPublic[];
  pagination: { page: number; limit: number; total: number; totalPages: number };
}> {
  const filter = {
    specialty: { $nin: ['', null] },
    'weeklyAvailability.0': { $exists: true },
  };

  const [total, profiles] = await Promise.all([
    ProviderProfile.countDocuments(filter),
    ProviderProfile.find(filter)
      .sort({ createdAt: 1, _id: 1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
  ]);

  const users = await User.find({
    _id: { $in: profiles.map((profile) => profile.userId) },
    role: 'provider',
  })
    .select('name')
    .lean();

  const namesById = new Map(users.map((user) => [String(user._id), user.name]));

  const items: ProviderPublic[] = [];
  for (const profile of profiles) {
    const name = namesById.get(String(profile.userId));
    if (!name) continue;

    items.push({
      id: String(profile._id),
      name,
      specialty: profile.specialty,
      bio: profile.bio,
      timezone: profile.timezone,
      slotDurationMinutes: profile.slotDurationMinutes,
      bufferMinutes: profile.bufferMinutes,
    });
  }

  return {
    items,
    pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
  };
}

export async function findBookableProvider(providerId: string): Promise<{
  profile: ProviderProfileDocument;
  provider: ProviderPublic;
}> {
  const profile = await ProviderProfile.findById(providerId);
  if (!profile || !isProfileComplete(profile)) {
    throw new AppError(404, 'PROVIDER_NOT_FOUND', 'That provider could not be found.');
  }

  const user = await User.findOne({ _id: profile.userId, role: 'provider' })
    .select('name')
    .lean();

  if (!user) {
    throw new AppError(404, 'PROVIDER_NOT_FOUND', 'That provider could not be found.');
  }

  return {
    profile,
    provider: {
      id: String(profile._id),
      name: user.name,
      specialty: profile.specialty,
      bio: profile.bio,
      timezone: profile.timezone,
      slotDurationMinutes: profile.slotDurationMinutes,
      bufferMinutes: profile.bufferMinutes,
    },
  };
}

export async function getPublicProvider(providerId: string): Promise<ProviderPublic> {
  const { provider } = await findBookableProvider(providerId);
  return provider;
}
