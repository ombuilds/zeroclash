import request from 'supertest';
import { createApp } from '../../src/app';
import type { IAvailabilityWindow } from '../../src/models/ProviderProfile';

export const app = createApp();

let sequence = 0;

export function uniqueEmail(prefix: string): string {
  sequence += 1;
  return `${prefix}-${sequence}-${Date.now()}@example.com`;
}

export interface TestAccount {
  id: string;
  name: string;
  email: string;
  role: 'customer' | 'provider';
  token: string;
}

export function auth(token: string): { Authorization: string } {
  return { Authorization: `Bearer ${token}` };
}

export const ALL_WEEK_9_TO_5: IAvailabilityWindow[] = [0, 1, 2, 3, 4, 5, 6].map(
  (dayOfWeek) => ({ dayOfWeek, startMinute: 9 * 60, endMinute: 17 * 60 }),
);

export async function registerCustomer(
  overrides: Partial<{ name: string; email: string; password: string }> = {},
): Promise<TestAccount> {
  const email = overrides.email ?? uniqueEmail('customer');
  const response = await request(app).post('/api/v1/auth/register').send({
    name: overrides.name ?? 'Riya Sharma',
    email,
    password: overrides.password ?? 'Password123!',
    role: 'customer',
  });

  if (response.status !== 201) {
    throw new Error(`registerCustomer failed: ${response.status} ${JSON.stringify(response.body)}`);
  }

  return {
    id: response.body.user.id,
    name: response.body.user.name,
    email: response.body.user.email,
    role: response.body.user.role,
    token: response.body.token,
  };
}

export interface ProviderOverrides {
  name?: string;
  email?: string;
  specialty?: string;
  bio?: string;
  timezone?: string;
  slotDurationMinutes?: number;
  bufferMinutes?: number;
  minNoticeMinutes?: number;
  weeklyAvailability?: IAvailabilityWindow[];
}

export interface TestProvider extends TestAccount {
  profileId: string;
  profile: Record<string, unknown>;
}

export async function registerProviderAccount(
  overrides: Partial<ProviderOverrides> = {},
): Promise<TestProvider> {
  const email = overrides.email ?? uniqueEmail('provider');
  const response = await request(app).post('/api/v1/auth/register').send({
    name: overrides.name ?? 'Dr. Maya Chen',
    email,
    password: 'Password123!',
    role: 'provider',
  });

  if (response.status !== 201) {
    throw new Error(`registerProviderAccount failed: ${response.status} ${JSON.stringify(response.body)}`);
  }

  const me = await request(app)
    .get('/api/v1/providers/me/profile')
    .set(auth(response.body.token));

  if (me.status !== 200) {
    throw new Error(`provider profile fetch failed: ${me.status} ${JSON.stringify(me.body)}`);
  }

  return {
    id: response.body.user.id,
    name: response.body.user.name,
    email: response.body.user.email,
    role: response.body.user.role,
    token: response.body.token,
    profileId: me.body.profile.id,
    profile: me.body.profile,
  };
}

export async function createProvider(
  overrides: Partial<ProviderOverrides> = {},
): Promise<TestProvider> {
  const account = await registerProviderAccount(overrides);
  const weeklyAvailability = overrides.weeklyAvailability ?? ALL_WEEK_9_TO_5;

  const profileResponse = await request(app)
    .put('/api/v1/providers/me/profile')
    .set(auth(account.token))
    .send({
      specialty: overrides.specialty ?? 'Cardiologist',
      bio: overrides.bio ?? 'A careful listener with a clear plan.',
      timezone: overrides.timezone ?? 'UTC',
      slotDurationMinutes: overrides.slotDurationMinutes ?? 30,
      bufferMinutes: overrides.bufferMinutes ?? 0,
      minNoticeMinutes: overrides.minNoticeMinutes ?? 0,
    });

  if (profileResponse.status !== 200) {
    throw new Error(`profile update failed: ${profileResponse.status} ${JSON.stringify(profileResponse.body)}`);
  }

  const availabilityResponse = await request(app)
    .put('/api/v1/providers/me/availability')
    .set(auth(account.token))
    .send({ weeklyAvailability });

  if (availabilityResponse.status !== 200) {
    throw new Error(
      `availability update failed: ${availabilityResponse.status} ${JSON.stringify(availabilityResponse.body)}`,
    );
  }

  return {
    ...account,
    profileId: availabilityResponse.body.profile.id,
    profile: availabilityResponse.body.profile,
  };
}

/** A future instant on the UTC 30-minute grid, two days from now by default. */
export function futureSlot(daysAhead = 2, hour = 10, minute = 0): Date {
  const now = new Date();
  return new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + daysAhead, hour, minute, 0, 0),
  );
}

export async function bookSlot(
  customer: TestAccount,
  providerId: string,
  startsAt: Date,
): Promise<request.Response> {
  return request(app)
    .post('/api/v1/bookings')
    .set(auth(customer.token))
    .send({ providerId, startsAt: startsAt.toISOString() });
}
