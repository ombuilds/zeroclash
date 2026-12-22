import type { QueryFilter, Types } from 'mongoose';
import type { AuthUser } from '../../middleware/auth';
import { Booking, type BookingDocument, type BookingStatus, type IBooking } from '../../models/Booking';
import { ProviderProfile } from '../../models/ProviderProfile';
import { User } from '../../models/User';
import type { AppointmentEmailData } from '../../services/notification.service';
import { findOfferedSlot, generateSlots } from '../../services/slots.service';
import { addMinutes } from '../../services/time.service';
import { AppError } from '../../utils/httpError';
import {
  findBookableProvider,
  isProfileComplete,
  toSlotSettings,
} from '../providers/providers.service';
import type {
  CancelBookingInput,
  CreateBookingInput,
  ListBookingsQuery,
  RescheduleBookingInput,
} from './bookings.schemas';

type BookingLike = IBooking & { _id: unknown };

export interface BookingProviderSummary {
  id: string;
  name: string;
  specialty: string;
  timezone: string;
  slotDurationMinutes: number;
}

export interface BookingCustomerSummary {
  id: string;
  name: string;
  email: string;
}

export interface BookingView {
  id: string;
  startsAt: string;
  endsAt: string;
  status: BookingStatus;
  providerTimezone: string;
  provider: BookingProviderSummary;
  customer?: BookingCustomerSummary;
  canModify: boolean;
  createdAt: string;
  updatedAt: string;
  cancelledAt: string | null;
  cancellationReason: string | null;
  reminderSentAt: string | null;
  completedAt: string | null;
}

export interface Pagination {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

function isDuplicateSlotError(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false;
  const candidate = error as { code?: unknown; keyPattern?: Record<string, unknown> };
  if (candidate.code !== 11000) return false;
  if (!candidate.keyPattern) return true;
  return candidate.keyPattern.providerId !== undefined && candidate.keyPattern.startsAt !== undefined;
}

function iso(date: Date | null | undefined): string | null {
  return date ? date.toISOString() : null;
}

async function serializeBookings(
  bookings: BookingLike[],
  viewerRole: 'customer' | 'provider',
  now: Date,
): Promise<BookingView[]> {
  if (bookings.length === 0) return [];

  const providerIds = [...new Set(bookings.map((booking) => String(booking.providerId)))];
  const profiles = await ProviderProfile.find({ _id: { $in: providerIds } })
    .select('userId specialty timezone slotDurationMinutes')
    .lean();

  const providerUsers = await User.find({
    _id: { $in: profiles.map((profile) => profile.userId) },
  })
    .select('name')
    .lean();

  const namesById = new Map(providerUsers.map((user) => [String(user._id), user.name]));
  const providersById = new Map<string, BookingProviderSummary>();

  for (const profile of profiles) {
    providersById.set(String(profile._id), {
      id: String(profile._id),
      name: namesById.get(String(profile.userId)) ?? 'Provider',
      specialty: profile.specialty,
      timezone: profile.timezone,
      slotDurationMinutes: profile.slotDurationMinutes,
    });
  }

  let customersById = new Map<string, BookingCustomerSummary>();
  if (viewerRole === 'provider') {
    const customerIds = [...new Set(bookings.map((booking) => String(booking.customerId)))];
    const customers = await User.find({ _id: { $in: customerIds } })
      .select('name email')
      .lean();
    customersById = new Map(
      customers.map((customer) => [
        String(customer._id),
        { id: String(customer._id), name: customer.name, email: customer.email },
      ]),
    );
  }

  return bookings.map((booking) => {
    const provider = providersById.get(String(booking.providerId)) ?? {
      id: String(booking.providerId),
      name: 'Provider',
      specialty: '',
      timezone: booking.providerTimezone,
      slotDurationMinutes: 0,
    };

    const view: BookingView = {
      id: String(booking._id),
      startsAt: booking.startsAt.toISOString(),
      endsAt: booking.endsAt.toISOString(),
      status: booking.status,
      providerTimezone: booking.providerTimezone,
      provider,
      canModify:
        booking.status === 'confirmed' && booking.startsAt.getTime() > now.getTime(),
      createdAt: booking.createdAt.toISOString(),
      updatedAt: booking.updatedAt.toISOString(),
      cancelledAt: iso(booking.cancelledAt),
      cancellationReason: booking.cancellationReason ?? null,
      reminderSentAt: iso(booking.reminderSentAt),
      completedAt: iso(booking.completedAt),
    };

    if (viewerRole === 'provider') {
      const customer = customersById.get(String(booking.customerId));
      if (customer) view.customer = customer;
    }

    return view;
  });
}

async function serializeOne(
  booking: BookingLike,
  viewerRole: 'customer' | 'provider',
  now: Date,
): Promise<BookingView> {
  const [view] = await serializeBookings([booking], viewerRole, now);
  if (!view) throw new AppError(500, 'SERIALIZATION_ERROR', 'Unable to read the booking.');
  return view;
}

async function getOwnProviderId(userId: string): Promise<Types.ObjectId | null> {
  const profile = await ProviderProfile.findOne({ userId }).select('_id').lean();
  return profile?._id ?? null;
}

export async function createBooking(
  user: AuthUser,
  input: CreateBookingInput,
): Promise<{ booking: BookingDocument; view: BookingView }> {
  const now = new Date();
  const { profile } = await findBookableProvider(input.providerId);
  const slot = findOfferedSlot(toSlotSettings(profile), input.startsAt, now);

  if (!slot) {
    throw new AppError(
      422,
      'SLOT_NOT_AVAILABLE',
      'That time is not open for booking. Please choose another slot.',
    );
  }

  let booking: BookingDocument;
  try {
    booking = await Booking.create({
      customerId: user.id,
      providerId: profile._id,
      startsAt: slot.startsAt,
      endsAt: slot.endsAt,
      status: 'confirmed',
      providerTimezone: profile.timezone,
    });
  } catch (error) {
    if (isDuplicateSlotError(error)) {
      throw new AppError(
        409,
        'SLOT_UNAVAILABLE',
        'That time was just taken. Please choose another slot.',
      );
    }
    throw error;
  }

  const view = await serializeOne(booking, 'customer', now);
  return { booking, view };
}

async function explainUnavailableMutation(
  bookingId: string,
  userId: string,
  now: Date,
  action: 'cancel' | 'reschedule',
): Promise<never> {
  const existing = await Booking.findOne({ _id: bookingId, customerId: userId }).lean();

  if (!existing) {
    throw new AppError(404, 'BOOKING_NOT_FOUND', 'That booking could not be found.');
  }

  if (existing.status === 'cancelled') {
    throw new AppError(
      409,
      'BOOKING_ALREADY_CANCELLED',
      action === 'cancel'
        ? 'This appointment is already cancelled.'
        : 'Cancelled appointments cannot be rescheduled.',
    );
  }

  if (existing.status === 'completed' || existing.startsAt.getTime() <= now.getTime()) {
    throw new AppError(
      409,
      'BOOKING_NOT_MODIFIABLE',
      'This appointment has already started or finished and can no longer be changed.',
    );
  }

  throw new AppError(
    409,
    'BOOKING_NOT_MODIFIABLE',
    'This appointment can no longer be changed.',
  );
}

export async function cancelBooking(
  user: AuthUser,
  bookingId: string,
  input: CancelBookingInput,
): Promise<{ booking: BookingDocument; view: BookingView }> {
  const now = new Date();
  const reason = input.reason?.trim() ? input.reason.trim() : null;

  const booking = await Booking.findOneAndUpdate(
    { _id: bookingId, customerId: user.id, status: 'confirmed', startsAt: { $gt: now } },
    { $set: { status: 'cancelled', cancelledAt: now, cancellationReason: reason } },
    { returnDocument: 'after' },
  );

  if (!booking) {
    return explainUnavailableMutation(bookingId, user.id, now, 'cancel');
  }

  const view = await serializeOne(booking, 'customer', now);
  return { booking, view };
}

export async function rescheduleBooking(
  user: AuthUser,
  bookingId: string,
  input: RescheduleBookingInput,
): Promise<{ booking: BookingDocument; view: BookingView }> {
  const now = new Date();
  const existing = await Booking.findOne({ _id: bookingId, customerId: user.id });

  if (!existing) {
    throw new AppError(404, 'BOOKING_NOT_FOUND', 'That booking could not be found.');
  }
  if (existing.status === 'cancelled') {
    throw new AppError(
      409,
      'BOOKING_ALREADY_CANCELLED',
      'Cancelled appointments cannot be rescheduled.',
    );
  }
  if (existing.status !== 'confirmed' || existing.startsAt.getTime() <= now.getTime()) {
    throw new AppError(
      409,
      'BOOKING_NOT_MODIFIABLE',
      'This appointment has already started or finished and can no longer be changed.',
    );
  }
  if (existing.startsAt.getTime() === input.startsAt.getTime()) {
    throw new AppError(
      422,
      'SLOT_NOT_AVAILABLE',
      'That is already the time of this appointment. Choose a different slot.',
    );
  }

  const profile = await ProviderProfile.findById(existing.providerId);
  if (!profile || !isProfileComplete(profile)) {
    throw new AppError(
      422,
      'SLOT_NOT_AVAILABLE',
      'This provider has no open times available right now.',
    );
  }

  const slot = findOfferedSlot(toSlotSettings(profile), input.startsAt, now);
  if (!slot) {
    throw new AppError(
      422,
      'SLOT_NOT_AVAILABLE',
      'That time is not open for booking. Please choose another slot.',
    );
  }

  let updated: BookingDocument | null;
  try {
    updated = await Booking.findOneAndUpdate(
      { _id: bookingId, customerId: user.id, status: 'confirmed', startsAt: { $gt: now } },
      {
        $set: {
          startsAt: slot.startsAt,
          endsAt: slot.endsAt,
          providerTimezone: profile.timezone,
        },
      },
      { returnDocument: 'after' },
    );
  } catch (error) {
    if (isDuplicateSlotError(error)) {
      throw new AppError(
        409,
        'SLOT_UNAVAILABLE',
        'That time was just taken. Please choose another slot.',
      );
    }
    throw error;
  }

  if (!updated) {
    return explainUnavailableMutation(bookingId, user.id, now, 'reschedule');
  }

  const view = await serializeOne(updated, 'customer', now);
  return { booking: updated, view };
}

export async function getBookingForUser(
  user: AuthUser,
  bookingId: string,
): Promise<BookingView> {
  const filter: QueryFilter<IBooking> = { _id: bookingId };

  if (user.role === 'customer') {
    filter.customerId = user.id;
  } else {
    const providerId = await getOwnProviderId(user.id);
    if (!providerId) {
      throw new AppError(404, 'BOOKING_NOT_FOUND', 'That booking could not be found.');
    }
    filter.providerId = providerId;
  }

  const booking = await Booking.findOne(filter).lean();
  if (!booking) {
    throw new AppError(404, 'BOOKING_NOT_FOUND', 'That booking could not be found.');
  }

  return serializeOne(booking, user.role, new Date());
}

export async function listBookingsForUser(
  user: AuthUser,
  query: ListBookingsQuery,
): Promise<{ items: BookingView[]; pagination: Pagination }> {
  const now = new Date();
  const filter: QueryFilter<IBooking> = {};

  if (user.role === 'customer') {
    filter.customerId = user.id;
  } else {
    const providerId = await getOwnProviderId(user.id);
    if (!providerId) {
      return {
        items: [],
        pagination: { page: query.page, limit: query.limit, total: 0, totalPages: 0 },
      };
    }
    filter.providerId = providerId;
  }

  if (query.scope === 'upcoming') {
    filter.status = 'confirmed';
    filter.startsAt = { $gte: now };
  } else if (query.scope === 'past') {
    filter.status = { $ne: 'cancelled' };
    filter.startsAt = { $lt: now };
  } else if (query.scope === 'cancelled') {
    filter.status = 'cancelled';
  }

  const sortDirection = query.scope === 'upcoming' ? 1 : -1;

  const [total, bookings] = await Promise.all([
    Booking.countDocuments(filter),
    Booking.find(filter)
      .sort({ startsAt: sortDirection, _id: sortDirection })
      .skip((query.page - 1) * query.limit)
      .limit(query.limit)
      .lean(),
  ]);

  const items = await serializeBookings(bookings, user.role, now);

  return {
    items,
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.ceil(total / query.limit),
    },
  };
}

export interface SlotView {
  startsAt: string;
  endsAt: string;
  time: string;
  endTime: string;
}

export interface SlotDayView {
  date: string;
  slots: SlotView[];
}

export async function listProviderSlots(
  providerId: string,
  fromInput: Date | undefined,
  toInput: Date | undefined,
): Promise<{
  providerId: string;
  timezone: string;
  durationMinutes: number;
  bufferMinutes: number;
  from: string;
  to: string;
  days: SlotDayView[];
}> {
  const now = new Date();
  const from = fromInput ?? now;
  const to = toInput ?? addMinutes(from, 14 * 24 * 60);

  if (to.getTime() <= from.getTime()) {
    throw new AppError(
      400,
      'INVALID_DATE_RANGE',
      'The end of the range must be after the start.',
    );
  }
  if (to.getTime() - from.getTime() > 31 * 24 * 60 * 60 * 1000) {
    throw new AppError(400, 'DATE_RANGE_TOO_LARGE', 'Choose a range of 31 days or less.');
  }

  const { profile, provider } = await findBookableProvider(providerId);

  const occupied = await Booking.find({
    providerId: profile._id,
    status: 'confirmed',
    startsAt: { $gte: from, $lt: to },
  })
    .select('startsAt')
    .lean();

  const slots = generateSlots(
    toSlotSettings(profile),
    from,
    to,
    now,
    occupied.map((booking) => booking.startsAt.getTime()),
  );

  const daysByDate = new Map<string, SlotDayView>();
  for (const slot of slots) {
    const day = daysByDate.get(slot.localDate) ?? { date: slot.localDate, slots: [] };
    day.slots.push({
      startsAt: slot.startsAt.toISOString(),
      endsAt: slot.endsAt.toISOString(),
      time: slot.localTime,
      endTime: slot.endTime,
    });
    daysByDate.set(slot.localDate, day);
  }

  return {
    providerId: provider.id,
    timezone: provider.timezone,
    durationMinutes: profile.slotDurationMinutes,
    bufferMinutes: profile.bufferMinutes,
    from: from.toISOString(),
    to: to.toISOString(),
    days: [...daysByDate.values()],
  };
}

export async function getAppointmentEmailData(
  booking: Pick<
    IBooking,
    'customerId' | 'providerId' | 'startsAt' | 'endsAt' | 'providerTimezone' | 'cancellationReason'
  > & { _id?: unknown },
): Promise<AppointmentEmailData | null> {
  const [customer, profile] = await Promise.all([
    User.findById(booking.customerId).select('name email').lean(),
    ProviderProfile.findById(booking.providerId).lean(),
  ]);

  if (!customer || !profile) return null;

  const providerUser = await User.findById(profile.userId).select('name email').lean();
  if (!providerUser) return null;

  return {
    bookingId: String(booking._id ?? ''),
    customerName: customer.name,
    customerEmail: customer.email,
    providerName: providerUser.name,
    providerEmail: providerUser.email,
    providerSpecialty: profile.specialty,
    providerTimezone: booking.providerTimezone || profile.timezone,
    startsAt: booking.startsAt,
    endsAt: booking.endsAt,
    cancellationReason: booking.cancellationReason ?? null,
  };
}
