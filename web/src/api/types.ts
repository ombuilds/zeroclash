export type Role = 'customer' | 'provider';

export interface User {
  id: string;
  name: string;
  email: string;
  role: Role;
  createdAt: string;
}

export interface AuthResponse {
  user: User;
  token: string;
}

export interface ProviderPublic {
  id: string;
  name: string;
  specialty: string;
  bio: string;
  timezone: string;
  slotDurationMinutes: number;
  bufferMinutes: number;
}

export interface AvailabilityWindow {
  dayOfWeek: number;
  startMinute: number;
  endMinute: number;
}

export interface ProviderProfile extends ProviderPublic {
  userId: string;
  email: string;
  minNoticeMinutes: number;
  weeklyAvailability: AvailabilityWindow[];
  gridLocked: boolean;
  profileComplete: boolean;
}

export interface Pagination {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface ProvidersListResponse {
  items: ProviderPublic[];
  pagination: Pagination;
}

export interface Slot {
  startsAt: string;
  endsAt: string;
  time: string;
  endTime: string;
}

export interface SlotDay {
  date: string;
  slots: Slot[];
}

export interface SlotsResponse {
  providerId: string;
  timezone: string;
  durationMinutes: number;
  bufferMinutes: number;
  from: string;
  to: string;
  days: SlotDay[];
}

export type BookingStatus = 'confirmed' | 'cancelled' | 'completed';

export interface BookingProvider {
  id: string;
  name: string;
  specialty: string;
  timezone: string;
  slotDurationMinutes: number;
}

export interface BookingCustomer {
  id: string;
  name: string;
  email: string;
}

export interface Booking {
  id: string;
  startsAt: string;
  endsAt: string;
  status: BookingStatus;
  providerTimezone: string;
  provider: BookingProvider;
  customer?: BookingCustomer;
  canModify: boolean;
  createdAt: string;
  updatedAt: string;
  cancelledAt: string | null;
  cancellationReason: string | null;
  reminderSentAt: string | null;
  completedAt: string | null;
}

export interface BookingsListResponse {
  items: Booking[];
  pagination: Pagination;
}

export interface ApiErrorDetail {
  path: string;
  message: string;
}

export interface ApiErrorPayload {
  error: {
    code: string;
    message: string;
    details?: ApiErrorDetail[];
  };
}

export type BookingScope = 'upcoming' | 'past' | 'cancelled' | 'all';
