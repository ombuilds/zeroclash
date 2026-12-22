import request from 'supertest';
import { Booking } from '../../src/models/Booking';
import {
  ALL_WEEK_9_TO_5,
  app,
  auth,
  bookSlot,
  createProvider,
  futureSlot,
  registerCustomer,
  registerProviderAccount,
} from '../helpers/api';
import { clearTestDatabase, closeTestDatabase, connectTestDatabase } from '../helpers/db';

beforeAll(async () => {
  await connectTestDatabase();
});

afterEach(async () => {
  await clearTestDatabase();
});

afterAll(async () => {
  await closeTestDatabase();
});

function profilePayload(overrides: Record<string, unknown> = {}) {
  return {
    specialty: 'Cardiologist',
    bio: 'A careful listener with a clear plan.',
    timezone: 'UTC',
    slotDurationMinutes: 30,
    bufferMinutes: 0,
    minNoticeMinutes: 0,
    ...overrides,
  };
}

describe('provider onboarding and directory', () => {
  it('hides an incomplete provider from the directory until profile and availability are set', async () => {
    const provider = await registerProviderAccount();

    const emptyDirectory = await request(app).get('/api/v1/providers');
    expect(emptyDirectory.status).toBe(200);
    expect(emptyDirectory.body.items).toEqual([]);

    const hiddenProfile = await request(app).get(`/api/v1/providers/${provider.profileId}`);
    expect(hiddenProfile.status).toBe(404);
    expect(hiddenProfile.body.error.code).toBe('PROVIDER_NOT_FOUND');

    const hiddenSlots = await request(app).get(`/api/v1/providers/${provider.profileId}/slots`);
    expect(hiddenSlots.status).toBe(404);

    const profileUpdate = await request(app)
      .put('/api/v1/providers/me/profile')
      .set(auth(provider.token))
      .send(profilePayload());
    expect(profileUpdate.status).toBe(200);
    expect(profileUpdate.body.profile.profileComplete).toBe(false);

    // Specialty alone is not enough; availability is still missing.
    const stillHidden = await request(app).get('/api/v1/providers');
    expect(stillHidden.body.items).toEqual([]);

    const availabilityUpdate = await request(app)
      .put('/api/v1/providers/me/availability')
      .set(auth(provider.token))
      .send({ weeklyAvailability: ALL_WEEK_9_TO_5 });
    expect(availabilityUpdate.status).toBe(200);
    expect(availabilityUpdate.body.profile.profileComplete).toBe(true);
    expect(availabilityUpdate.body.profile.weeklyAvailability).toHaveLength(7);

    const directory = await request(app).get('/api/v1/providers');
    expect(directory.status).toBe(200);
    expect(directory.body.items).toHaveLength(1);
    expect(directory.body.items[0]).toEqual({
      id: provider.profileId,
      name: 'Dr. Maya Chen',
      specialty: 'Cardiologist',
      bio: 'A careful listener with a clear plan.',
      timezone: 'UTC',
      slotDurationMinutes: 30,
      bufferMinutes: 0,
    });
    expect(directory.body.items[0].email).toBeUndefined();
    expect(directory.body.pagination).toEqual({ page: 1, limit: 12, total: 1, totalPages: 1 });
  });

  it('hides a provider again when every availability window is removed', async () => {
    const provider = await createProvider();

    const listed = await request(app).get('/api/v1/providers');
    expect(listed.body.items).toHaveLength(1);

    const cleared = await request(app)
      .put('/api/v1/providers/me/availability')
      .set(auth(provider.token))
      .send({ weeklyAvailability: [] });
    expect(cleared.status).toBe(200);
    expect(cleared.body.profile.profileComplete).toBe(false);

    const afterClear = await request(app).get('/api/v1/providers');
    expect(afterClear.body.items).toEqual([]);

    const publicProfile = await request(app).get(`/api/v1/providers/${provider.profileId}`);
    expect(publicProfile.status).toBe(404);
  });

  it('paginates the public directory and returns public fields only', async () => {
    const first = await createProvider({ name: 'Dr. Maya Chen' });
    const second = await createProvider({ name: 'Arjun Rao', specialty: 'Strategy consultant' });
    const third = await createProvider({ name: 'Elena García', specialty: 'Dermatologist' });

    const pageOne = await request(app).get('/api/v1/providers?page=1&limit=2');
    expect(pageOne.status).toBe(200);
    expect(pageOne.body.items).toHaveLength(2);
    expect(pageOne.body.pagination).toEqual({ page: 1, limit: 2, total: 3, totalPages: 2 });

    const pageTwo = await request(app).get('/api/v1/providers?page=2&limit=2');
    expect(pageTwo.body.items).toHaveLength(1);
    expect(pageTwo.body.pagination).toEqual({ page: 2, limit: 2, total: 3, totalPages: 2 });

    const names = [...pageOne.body.items, ...pageTwo.body.items].map(
      (item: { name: string }) => item.name,
    );
    expect(names).toEqual([first.name, second.name, third.name]);

    const publicProfile = await request(app).get(`/api/v1/providers/${second.profileId}`);
    expect(publicProfile.status).toBe(200);
    expect(publicProfile.body.provider).toEqual({
      id: second.profileId,
      name: 'Arjun Rao',
      specialty: 'Strategy consultant',
      bio: 'A careful listener with a clear plan.',
      timezone: 'UTC',
      slotDurationMinutes: 30,
      bufferMinutes: 0,
    });
    expect(Object.keys(publicProfile.body.provider)).not.toContain('email');
    expect(Object.keys(publicProfile.body.provider)).not.toContain('userId');
  });

  it('validates directory pagination and provider ids', async () => {
    const badPage = await request(app).get('/api/v1/providers?page=0');
    expect(badPage.status).toBe(400);
    expect(badPage.body.error.code).toBe('VALIDATION_ERROR');

    const badId = await request(app).get('/api/v1/providers/not-an-object-id');
    expect(badId.status).toBe(400);

    const missing = await request(app).get('/api/v1/providers/64b7f0c2a1b2c3d4e5f60718');
    expect(missing.status).toBe(404);
  });
});

describe('provider workspace access and validation', () => {
  it('restricts the workspace to providers', async () => {
    const customer = await registerCustomer();
    const provider = await registerProviderAccount();

    const unauthenticated = await request(app).get('/api/v1/providers/me/profile');
    expect(unauthenticated.status).toBe(401);

    const asCustomer = await request(app)
      .get('/api/v1/providers/me/profile')
      .set(auth(customer.token));
    expect(asCustomer.status).toBe(403);
    expect(asCustomer.body.error.code).toBe('FORBIDDEN');

    const asCustomerUpdate = await request(app)
      .put('/api/v1/providers/me/profile')
      .set(auth(customer.token))
      .send(profilePayload());
    expect(asCustomerUpdate.status).toBe(403);

    const asProvider = await request(app)
      .get('/api/v1/providers/me/profile')
      .set(auth(provider.token));
    expect(asProvider.status).toBe(200);
    expect(asProvider.body.profile).toMatchObject({
      id: provider.profileId,
      userId: provider.id,
      name: provider.name,
      email: provider.email,
      gridLocked: false,
      profileComplete: false,
    });
  });

  it('validates profile fields', async () => {
    const provider = await createProvider();

    const invalidTimezone = await request(app)
      .put('/api/v1/providers/me/profile')
      .set(auth(provider.token))
      .send(profilePayload({ timezone: 'Mars/Olympus' }));
    expect(invalidTimezone.status).toBe(400);
    expect(invalidTimezone.body.error.details).toEqual(
      expect.arrayContaining([expect.objectContaining({ path: 'timezone' })]),
    );

    const outOfRange = await request(app)
      .put('/api/v1/providers/me/profile')
      .set(auth(provider.token))
      .send(profilePayload({ slotDurationMinutes: 4, bufferMinutes: 121, minNoticeMinutes: -1 }));
    expect(outOfRange.status).toBe(400);
    const paths = outOfRange.body.error.details.map((detail: { path: string }) => detail.path);
    expect(paths).toEqual(
      expect.arrayContaining(['slotDurationMinutes', 'bufferMinutes', 'minNoticeMinutes']),
    );

    const unknownField = await request(app)
      .put('/api/v1/providers/me/profile')
      .set(auth(provider.token))
      .send({ ...profilePayload(), price: 50 });
    expect(unknownField.status).toBe(400);

    const shortSpecialty = await request(app)
      .put('/api/v1/providers/me/profile')
      .set(auth(provider.token))
      .send(profilePayload({ specialty: 'X' }));
    expect(shortSpecialty.status).toBe(400);

    const unchanged = await request(app)
      .get('/api/v1/providers/me/profile')
      .set(auth(provider.token));
    expect(unchanged.body.profile.specialty).toBe('Cardiologist');
    expect(unchanged.body.profile.timezone).toBe('UTC');
  });

  it('validates weekly availability windows', async () => {
    const provider = await createProvider();

    const putAvailability = (weeklyAvailability: unknown) =>
      request(app)
        .put('/api/v1/providers/me/availability')
        .set(auth(provider.token))
        .send({ weeklyAvailability });

    const overlapping = await putAvailability([
      { dayOfWeek: 1, startMinute: 540, endMinute: 720 },
      { dayOfWeek: 1, startMinute: 700, endMinute: 900 },
    ]);
    expect(overlapping.status).toBe(400);
    expect(overlapping.body.error.details).toEqual(
      expect.arrayContaining([expect.objectContaining({ path: 'weeklyAvailability.1.startMinute' })]),
    );

    const inverted = await putAvailability([{ dayOfWeek: 1, startMinute: 600, endMinute: 600 }]);
    expect(inverted.status).toBe(400);

    const badDay = await putAvailability([{ dayOfWeek: 7, startMinute: 540, endMinute: 600 }]);
    expect(badDay.status).toBe(400);

    const tooMany = await putAvailability(
      Array.from({ length: 29 }, (_, index) => ({
        dayOfWeek: index % 7,
        startMinute: 0,
        endMinute: 1,
      })),
    );
    expect(tooMany.status).toBe(400);

    const unknownField = await putAvailability([
      { dayOfWeek: 1, startMinute: 540, endMinute: 600, label: 'Morning' },
    ]);
    expect(unknownField.status).toBe(400);

    // Touching windows are allowed and the response is sorted by day then start.
    const touching = await putAvailability([
      { dayOfWeek: 3, startMinute: 780, endMinute: 960 },
      { dayOfWeek: 1, startMinute: 720, endMinute: 840 },
      { dayOfWeek: 1, startMinute: 540, endMinute: 720 },
    ]);
    expect(touching.status).toBe(200);
    expect(touching.body.profile.weeklyAvailability).toEqual([
      { dayOfWeek: 1, startMinute: 540, endMinute: 720 },
      { dayOfWeek: 1, startMinute: 720, endMinute: 840 },
      { dayOfWeek: 3, startMinute: 780, endMinute: 960 },
    ]);

    const availability = await request(app)
      .get('/api/v1/providers/me/availability')
      .set(auth(provider.token));
    expect(availability.status).toBe(200);
    expect(availability.body.timezone).toBe('UTC');
    expect(availability.body.weeklyAvailability).toEqual([
      { dayOfWeek: 1, startMinute: 540, endMinute: 720 },
      { dayOfWeek: 1, startMinute: 720, endMinute: 840 },
      { dayOfWeek: 3, startMinute: 780, endMinute: 960 },
    ]);
  });
});

describe('grid lock', () => {
  it('locks duration, buffer, and timezone while an upcoming booking exists', async () => {
    const provider = await createProvider();
    const customer = await registerCustomer();
    const startsAt = futureSlot(3, 10, 0);

    const booking = await bookSlot(customer, provider.profileId, startsAt);
    expect(booking.status).toBe(201);

    const profile = await request(app)
      .get('/api/v1/providers/me/profile')
      .set(auth(provider.token));
    expect(profile.body.profile.gridLocked).toBe(true);

    const changeDuration = await request(app)
      .put('/api/v1/providers/me/profile')
      .set(auth(provider.token))
      .send(profilePayload({ slotDurationMinutes: 60 }));
    expect(changeDuration.status).toBe(409);
    expect(changeDuration.body.error.code).toBe('PROFILE_LOCKED');

    const changeBuffer = await request(app)
      .put('/api/v1/providers/me/profile')
      .set(auth(provider.token))
      .send(profilePayload({ bufferMinutes: 15 }));
    expect(changeBuffer.status).toBe(409);

    const changeTimezone = await request(app)
      .put('/api/v1/providers/me/profile')
      .set(auth(provider.token))
      .send(profilePayload({ timezone: 'Asia/Kolkata' }));
    expect(changeTimezone.status).toBe(409);

    // Copy and notice changes do not alter the slot grid and stay allowed.
    const changeCopy = await request(app)
      .put('/api/v1/providers/me/profile')
      .set(auth(provider.token))
      .send(
        profilePayload({
          specialty: 'Preventive cardiologist',
          bio: 'Updated bio while bookings are on the calendar.',
          minNoticeMinutes: 120,
        }),
      );
    expect(changeCopy.status).toBe(200);
    expect(changeCopy.body.profile.specialty).toBe('Preventive cardiologist');
    expect(changeCopy.body.profile.minNoticeMinutes).toBe(120);
    expect(changeCopy.body.profile.gridLocked).toBe(true);

    // Availability can always be adjusted.
    const changeAvailability = await request(app)
      .put('/api/v1/providers/me/availability')
      .set(auth(provider.token))
      .send({ weeklyAvailability: ALL_WEEK_9_TO_5.slice(0, 5) });
    expect(changeAvailability.status).toBe(200);
    expect(changeAvailability.body.profile.weeklyAvailability).toHaveLength(5);
    expect(changeAvailability.body.profile.gridLocked).toBe(true);
  });

  it('unlocks the grid once the last upcoming booking is cancelled', async () => {
    const provider = await createProvider();
    const customer = await registerCustomer();

    const created = await bookSlot(customer, provider.profileId, futureSlot(3, 10, 0));
    expect(created.status).toBe(201);

    const blocked = await request(app)
      .put('/api/v1/providers/me/profile')
      .set(auth(provider.token))
      .send(profilePayload({ slotDurationMinutes: 60 }));
    expect(blocked.status).toBe(409);

    const cancelled = await request(app)
      .patch(`/api/v1/bookings/${created.body.booking.id}/cancel`)
      .set(auth(customer.token))
      .send({});
    expect(cancelled.status).toBe(200);

    const profile = await request(app)
      .get('/api/v1/providers/me/profile')
      .set(auth(provider.token));
    expect(profile.body.profile.gridLocked).toBe(false);

    const allowed = await request(app)
      .put('/api/v1/providers/me/profile')
      .set(auth(provider.token))
      .send(profilePayload({ slotDurationMinutes: 60 }));
    expect(allowed.status).toBe(200);
    expect(allowed.body.profile.slotDurationMinutes).toBe(60);
    expect(allowed.body.profile.gridLocked).toBe(false);
  });

  it('unlocks the grid when the confirmed booking has already ended', async () => {
    const provider = await createProvider();
    const customer = await registerCustomer();

    const created = await bookSlot(customer, provider.profileId, futureSlot(3, 10, 0));
    expect(created.status).toBe(201);

    const past = new Date(Date.now() - 60 * 60 * 1000);
    await Booking.updateOne(
      { _id: created.body.booking.id },
      { $set: { startsAt: past, endsAt: new Date(past.getTime() + 30 * 60 * 1000) } },
    );

    const profile = await request(app)
      .get('/api/v1/providers/me/profile')
      .set(auth(provider.token));
    expect(profile.body.profile.gridLocked).toBe(false);

    const allowed = await request(app)
      .put('/api/v1/providers/me/profile')
      .set(auth(provider.token))
      .send(profilePayload({ bufferMinutes: 15, timezone: 'Europe/London' }));
    expect(allowed.status).toBe(200);
    expect(allowed.body.profile.bufferMinutes).toBe(15);
    expect(allowed.body.profile.timezone).toBe('Europe/London');
  });
});
