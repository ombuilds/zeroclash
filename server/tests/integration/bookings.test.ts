import request from 'supertest';
import { Booking } from '../../src/models/Booking';
import * as emailService from '../../src/services/email.service';
import {
  app,
  auth,
  bookSlot,
  createProvider,
  futureSlot,
  registerCustomer,
  registerProviderAccount,
} from '../helpers/api';
import { clearTestDatabase, closeTestDatabase, connectTestDatabase } from '../helpers/db';

let sendMailSpy: jest.SpiedFunction<typeof emailService.sendMail>;

beforeAll(async () => {
  await connectTestDatabase();
});

beforeEach(() => {
  sendMailSpy = jest.spyOn(emailService, 'sendMail').mockResolvedValue(undefined);
});

afterEach(async () => {
  await clearTestDatabase();
});

afterAll(async () => {
  await closeTestDatabase();
});

function sentMessages(): Array<{ to: string; subject: string; text: string; html: string }> {
  return sendMailSpy.mock.calls.map(([message]) => message);
}

describe('POST /api/v1/bookings', () => {
  it('books an open slot for a customer and emails both parties', async () => {
    const provider = await createProvider({ timezone: 'Asia/Kolkata' });
    const customer = await registerCustomer({ name: 'Riya Sharma' });
    const startsAt = futureSlot(3, 10, 0);

    const response = await bookSlot(customer, provider.profileId, startsAt);

    expect(response.status).toBe(201);
    expect(response.body.booking).toMatchObject({
      startsAt: startsAt.toISOString(),
      endsAt: new Date(startsAt.getTime() + 30 * 60 * 1000).toISOString(),
      status: 'confirmed',
      providerTimezone: 'Asia/Kolkata',
      provider: {
        id: provider.profileId,
        name: provider.name,
        specialty: 'Cardiologist',
        timezone: 'Asia/Kolkata',
        slotDurationMinutes: 30,
      },
      canModify: true,
      cancelledAt: null,
      cancellationReason: null,
      reminderSentAt: null,
      completedAt: null,
    });
    expect(response.body.booking.id).toMatch(/^[a-f\d]{24}$/);
    expect(response.body.booking.customer).toBeUndefined();
    expect(response.body.booking.createdAt).toBeDefined();
    expect(response.body.booking.updatedAt).toBeDefined();

    const stored = await Booking.findById(response.body.booking.id).lean();
    expect(stored?.status).toBe('confirmed');
    expect(stored?.customerId.toString()).toBe(customer.id);
    expect(stored?.providerId.toString()).toBe(provider.profileId);

    const messages = sentMessages();
    expect(messages).toHaveLength(2);
    const customerMail = messages.find((message) => message.to === customer.email);
    const providerMail = messages.find((message) => message.to === provider.email);
    expect(customerMail?.subject).toContain('Appointment confirmed');
    expect(customerMail?.text).toContain('Riya Sharma');
    expect(providerMail?.subject).toContain('New appointment');
    expect(providerMail?.text).toContain('Riya Sharma');
    expect(providerMail?.text).toContain(customer.email);
  });

  it('allows only customers to book', async () => {
    const provider = await createProvider();
    const customer = await registerCustomer();
    const startsAt = futureSlot(3, 10, 0);

    const unauthenticated = await request(app)
      .post('/api/v1/bookings')
      .send({ providerId: provider.profileId, startsAt: startsAt.toISOString() });
    expect(unauthenticated.status).toBe(401);

    const asProvider = await bookSlot(provider, provider.profileId, startsAt);
    expect(asProvider.status).toBe(403);
    expect(asProvider.body.error.code).toBe('FORBIDDEN');

    // Nothing was stored and no emails went out.
    expect(await Booking.countDocuments({})).toBe(0);
    expect(sendMailSpy).not.toHaveBeenCalled();

    const ok = await bookSlot(customer, provider.profileId, startsAt);
    expect(ok.status).toBe(201);
  });

  it('rejects times that are not offered by the provider grid', async () => {
    const provider = await createProvider({
      minNoticeMinutes: 0,
      slotDurationMinutes: 30,
      bufferMinutes: 0,
    });
    const customer = await registerCustomer();

    const cases: Array<[string, Date]> = [
      ['off-grid', futureSlot(3, 10, 15)],
      ['outside hours', futureSlot(3, 20, 0)],
      ['in the past', new Date(Date.now() - 24 * 60 * 60 * 1000)],
    ];

    for (const [label, startsAt] of cases) {
      const response = await bookSlot(customer, provider.profileId, startsAt);
      expect({ label, status: response.status }).toEqual({ label, status: 422 });
      expect(response.body.error.code).toBe('SLOT_NOT_AVAILABLE');
    }

    const malformed = await request(app)
      .post('/api/v1/bookings')
      .set(auth(customer.token))
      .send({ providerId: provider.profileId, startsAt: 'next tuesday' });
    expect(malformed.status).toBe(400);

    const unknownProvider = await bookSlot(customer, '64b7f0c2a1b2c3d4e5f60718', futureSlot(3, 10, 0));
    expect(unknownProvider.status).toBe(404);
    expect(unknownProvider.body.error.code).toBe('PROVIDER_NOT_FOUND');

    expect(await Booking.countDocuments({})).toBe(0);
    expect(sendMailSpy).not.toHaveBeenCalled();
  });

  it('enforces the minimum notice period', async () => {
    const provider = await createProvider({
      timezone: 'UTC',
      slotDurationMinutes: 30,
      bufferMinutes: 0,
      minNoticeMinutes: 24 * 60,
      weeklyAvailability: [0, 1, 2, 3, 4, 5, 6].map((dayOfWeek) => ({
        dayOfWeek,
        startMinute: 0,
        endMinute: 1440,
      })),
    });
    const customer = await registerCustomer();

    const soon = new Date(Date.now() + 2 * 60 * 60 * 1000);
    soon.setUTCMinutes(0, 0, 0);
    const response = await bookSlot(customer, provider.profileId, soon);
    expect(response.status).toBe(422);
    expect(response.body.error.code).toBe('SLOT_NOT_AVAILABLE');
  });

  it('returns 409 SLOT_UNAVAILABLE when the slot already has a confirmed booking', async () => {
    const provider = await createProvider();
    const first = await registerCustomer({ name: 'First Customer' });
    const second = await registerCustomer({ name: 'Second Customer' });
    const startsAt = futureSlot(3, 10, 0);

    const created = await bookSlot(first, provider.profileId, startsAt);
    expect(created.status).toBe(201);
    sendMailSpy.mockClear();

    const conflict = await bookSlot(second, provider.profileId, startsAt);
    expect(conflict.status).toBe(409);
    expect(conflict.body.error.code).toBe('SLOT_UNAVAILABLE');
    expect(sendMailSpy).not.toHaveBeenCalled();

    expect(await Booking.countDocuments({ providerId: provider.profileId, status: 'confirmed' })).toBe(1);
  });

  it('lets exactly one of several simultaneous requests win the slot', async () => {
    const provider = await createProvider();
    const customers = await Promise.all(
      Array.from({ length: 5 }, (_, index) => registerCustomer({ name: `Racer ${index}` })),
    );
    const startsAt = futureSlot(4, 11, 0);

    const responses = await Promise.all(
      customers.map((customer) => bookSlot(customer, provider.profileId, startsAt)),
    );

    const statuses = responses.map((response) => response.status).sort((a, b) => a - b);
    expect(statuses).toEqual([201, 409, 409, 409, 409]);

    for (const response of responses.filter((candidate) => candidate.status === 409)) {
      expect(response.body.error.code).toBe('SLOT_UNAVAILABLE');
    }

    const confirmed = await Booking.find({
      providerId: provider.profileId,
      startsAt,
      status: 'confirmed',
    }).lean();
    expect(confirmed).toHaveLength(1);
    const winnerIndex = responses.findIndex((response) => response.status === 201);
    expect(winnerIndex).toBeGreaterThanOrEqual(0);
    expect(confirmed[0]?.customerId.toString()).toBe(customers[winnerIndex]?.id);

    // Only the winning booking triggered emails (two messages per booking).
    expect(sendMailSpy).toHaveBeenCalledTimes(2);
  });
});

describe('reading and listing bookings', () => {
  it('shows a booking to its customer and provider, and hides it from everyone else', async () => {
    const provider = await createProvider();
    const otherProvider = await createProvider({ name: 'Dr. Someone Else' });
    const customer = await registerCustomer({ name: 'Riya Sharma' });
    const otherCustomer = await registerCustomer({ name: 'Other Customer' });

    const created = await bookSlot(customer, provider.profileId, futureSlot(3, 10, 0));
    expect(created.status).toBe(201);
    const bookingId = created.body.booking.id;

    const unauthenticated = await request(app).get(`/api/v1/bookings/${bookingId}`);
    expect(unauthenticated.status).toBe(401);

    const owner = await request(app).get(`/api/v1/bookings/${bookingId}`).set(auth(customer.token));
    expect(owner.status).toBe(200);
    expect(owner.body.booking.id).toBe(bookingId);
    expect(owner.body.booking.customer).toBeUndefined();

    const providerView = await request(app)
      .get(`/api/v1/bookings/${bookingId}`)
      .set(auth(provider.token));
    expect(providerView.status).toBe(200);
    expect(providerView.body.booking.customer).toEqual({
      id: customer.id,
      name: 'Riya Sharma',
      email: customer.email,
    });

    const stranger = await request(app)
      .get(`/api/v1/bookings/${bookingId}`)
      .set(auth(otherCustomer.token));
    expect(stranger.status).toBe(404);
    expect(stranger.body.error.code).toBe('BOOKING_NOT_FOUND');

    const otherProviderView = await request(app)
      .get(`/api/v1/bookings/${bookingId}`)
      .set(auth(otherProvider.token));
    expect(otherProviderView.status).toBe(404);

    const malformed = await request(app).get('/api/v1/bookings/nope').set(auth(customer.token));
    expect(malformed.status).toBe(400);
  });

  it('filters bookings by scope, scopes them to the viewer, and paginates', async () => {
    const provider = await createProvider();
    const otherProvider = await createProvider({ name: 'Dr. Other' });
    const customer = await registerCustomer({ name: 'Riya Sharma' });
    const otherCustomer = await registerCustomer({ name: 'Other Customer' });

    const upcomingSlot = futureSlot(3, 10, 0);
    const upcoming = await bookSlot(customer, provider.profileId, upcomingSlot);
    expect(upcoming.status).toBe(201);

    const now = Date.now();
    const pastStart = new Date(now - 2 * 24 * 60 * 60 * 1000);
    const cancelledStart = futureSlot(4, 10, 0);

    await Booking.create([
      {
        customerId: customer.id,
        providerId: provider.profileId,
        startsAt: pastStart,
        endsAt: new Date(pastStart.getTime() + 30 * 60 * 1000),
        status: 'completed',
        providerTimezone: 'UTC',
        completedAt: new Date(pastStart.getTime() + 30 * 60 * 1000),
      },
      {
        customerId: customer.id,
        providerId: provider.profileId,
        startsAt: cancelledStart,
        endsAt: new Date(cancelledStart.getTime() + 30 * 60 * 1000),
        status: 'cancelled',
        providerTimezone: 'UTC',
        cancelledAt: new Date(now),
      },
    ]);

    const list = (token: string, query: string) =>
      request(app).get(`/api/v1/bookings${query}`).set(auth(token));

    const upcomingList = await list(customer.token, '?scope=upcoming');
    expect(upcomingList.status).toBe(200);
    expect(upcomingList.body.items).toHaveLength(1);
    expect(upcomingList.body.items[0].status).toBe('confirmed');
    expect(upcomingList.body.items[0].customer).toBeUndefined();
    expect(upcomingList.body.pagination).toEqual({ page: 1, limit: 20, total: 1, totalPages: 1 });

    const pastList = await list(customer.token, '?scope=past');
    expect(pastList.body.items).toHaveLength(1);
    expect(pastList.body.items[0].status).toBe('completed');

    const cancelledList = await list(customer.token, '?scope=cancelled');
    expect(cancelledList.body.items).toHaveLength(1);
    expect(cancelledList.body.items[0].status).toBe('cancelled');

    const allList = await list(customer.token, '?scope=all');
    expect(allList.body.items).toHaveLength(3);
    expect(allList.body.items.map((item: { status: string }) => item.status)).toEqual([
      'cancelled',
      'confirmed',
      'completed',
    ]);
    expect(allList.body.pagination).toEqual({ page: 1, limit: 20, total: 3, totalPages: 1 });

    const defaultScope = await list(customer.token, '');
    expect(defaultScope.body.items).toHaveLength(3);

    const pageOne = await list(customer.token, '?scope=all&page=1&limit=2');
    expect(pageOne.body.items).toHaveLength(2);
    expect(pageOne.body.pagination).toEqual({ page: 1, limit: 2, total: 3, totalPages: 2 });

    const pageTwo = await list(customer.token, '?scope=all&page=2&limit=2');
    expect(pageTwo.body.items).toHaveLength(1);
    expect(pageTwo.body.pagination).toEqual({ page: 2, limit: 2, total: 3, totalPages: 2 });

    const otherCustomerList = await list(otherCustomer.token, '?scope=all');
    expect(otherCustomerList.body.items).toEqual([]);

    const providerList = await list(provider.token, '?scope=all');
    expect(providerList.body.items).toHaveLength(3);
    for (const item of providerList.body.items) {
      expect(item.customer).toEqual({ id: customer.id, name: 'Riya Sharma', email: customer.email });
    }

    const otherProviderList = await list(otherProvider.token, '?scope=all');
    expect(otherProviderList.body.items).toEqual([]);

    const invalidScope = await list(customer.token, '?scope=everything');
    expect(invalidScope.status).toBe(400);

    const invalidLimit = await list(customer.token, '?limit=51');
    expect(invalidLimit.status).toBe(400);

    const unauthenticated = await request(app).get('/api/v1/bookings');
    expect(unauthenticated.status).toBe(401);
  });
});

describe('PATCH /api/v1/bookings/:id/cancel', () => {
  it('cancels an upcoming booking, releases the slot, and notifies both parties', async () => {
    const provider = await createProvider();
    const customer = await registerCustomer({ name: 'Riya Sharma' });
    const otherCustomer = await registerCustomer({ name: 'Other Customer' });
    const startsAt = futureSlot(3, 10, 0);

    const created = await bookSlot(customer, provider.profileId, startsAt);
    expect(created.status).toBe(201);
    const bookingId = created.body.booking.id;
    sendMailSpy.mockClear();

    const cancelled = await request(app)
      .patch(`/api/v1/bookings/${bookingId}/cancel`)
      .set(auth(customer.token))
      .send({ reason: 'A work trip came up.' });

    expect(cancelled.status).toBe(200);
    expect(cancelled.body.booking).toMatchObject({
      id: bookingId,
      status: 'cancelled',
      canModify: false,
      cancellationReason: 'A work trip came up.',
    });
    expect(cancelled.body.booking.cancelledAt).toEqual(expect.any(String));

    const messages = sentMessages();
    expect(messages).toHaveLength(2);
    const customerMail = messages.find((message) => message.to === customer.email);
    const providerMail = messages.find((message) => message.to === provider.email);
    expect(customerMail?.subject).toContain('Appointment cancelled');
    expect(customerMail?.text).toContain('A work trip came up.');
    expect(providerMail?.subject).toContain('Appointment cancelled');
    expect(providerMail?.text).toContain('A work trip came up.');

    // The released slot can be booked by somebody else.
    const rebooked = await bookSlot(otherCustomer, provider.profileId, startsAt);
    expect(rebooked.status).toBe(201);

    // And the cancelled booking still cannot be cancelled or rescheduled.
    const again = await request(app)
      .patch(`/api/v1/bookings/${bookingId}/cancel`)
      .set(auth(customer.token))
      .send({});
    expect(again.status).toBe(409);
    expect(again.body.error.code).toBe('BOOKING_ALREADY_CANCELLED');

    const rescheduleCancelled = await request(app)
      .patch(`/api/v1/bookings/${bookingId}/reschedule`)
      .set(auth(customer.token))
      .send({ startsAt: futureSlot(3, 11, 0).toISOString() });
    expect(rescheduleCancelled.status).toBe(409);
    expect(rescheduleCancelled.body.error.code).toBe('BOOKING_ALREADY_CANCELLED');
  });

  it('accepts an empty request body and stores no reason', async () => {
    const provider = await createProvider();
    const customer = await registerCustomer();

    const created = await bookSlot(customer, provider.profileId, futureSlot(3, 10, 0));
    const cancelled = await request(app)
      .patch(`/api/v1/bookings/${created.body.booking.id}/cancel`)
      .set(auth(customer.token));

    expect(cancelled.status).toBe(200);
    expect(cancelled.body.booking.cancellationReason).toBeNull();
  });

  it('rejects long reasons, other customers, providers, and past bookings', async () => {
    const provider = await createProvider();
    const customer = await registerCustomer();
    const otherCustomer = await registerCustomer();

    const created = await bookSlot(customer, provider.profileId, futureSlot(3, 10, 0));
    const bookingId = created.body.booking.id;

    const tooLong = await request(app)
      .patch(`/api/v1/bookings/${bookingId}/cancel`)
      .set(auth(customer.token))
      .send({ reason: 'x'.repeat(301) });
    expect(tooLong.status).toBe(400);

    const unknownField = await request(app)
      .patch(`/api/v1/bookings/${bookingId}/cancel`)
      .set(auth(customer.token))
      .send({ reason: 'ok', refund: true });
    expect(unknownField.status).toBe(400);

    const asOtherCustomer = await request(app)
      .patch(`/api/v1/bookings/${bookingId}/cancel`)
      .set(auth(otherCustomer.token))
      .send({});
    expect(asOtherCustomer.status).toBe(404);

    const asProvider = await request(app)
      .patch(`/api/v1/bookings/${bookingId}/cancel`)
      .set(auth(provider.token))
      .send({});
    expect(asProvider.status).toBe(403);

    const unauthenticated = await request(app)
      .patch(`/api/v1/bookings/${bookingId}/cancel`)
      .send({});
    expect(unauthenticated.status).toBe(401);

    const pastStart = new Date(Date.now() - 60 * 60 * 1000);
    const past = await Booking.create({
      customerId: customer.id,
      providerId: provider.profileId,
      startsAt: pastStart,
      endsAt: new Date(pastStart.getTime() + 30 * 60 * 1000),
      status: 'confirmed',
      providerTimezone: 'UTC',
    });

    const cancelPast = await request(app)
      .patch(`/api/v1/bookings/${past._id}/cancel`)
      .set(auth(customer.token))
      .send({});
    expect(cancelPast.status).toBe(409);
    expect(cancelPast.body.error.code).toBe('BOOKING_NOT_MODIFIABLE');

    // The original future booking is untouched by all the failed attempts.
    const unchanged = await request(app)
      .get(`/api/v1/bookings/${bookingId}`)
      .set(auth(customer.token));
    expect(unchanged.body.booking.status).toBe('confirmed');
  });
});

describe('PATCH /api/v1/bookings/:id/reschedule', () => {
  it('moves a booking atomically, reopens the old slot, and notifies both parties', async () => {
    const provider = await createProvider();
    const customer = await registerCustomer({ name: 'Riya Sharma' });
    const otherCustomer = await registerCustomer({ name: 'Other Customer' });
    const oldStart = futureSlot(3, 10, 0);
    const newStart = futureSlot(3, 11, 30);

    const created = await bookSlot(customer, provider.profileId, oldStart);
    expect(created.status).toBe(201);
    const bookingId = created.body.booking.id;
    sendMailSpy.mockClear();

    const rescheduled = await request(app)
      .patch(`/api/v1/bookings/${bookingId}/reschedule`)
      .set(auth(customer.token))
      .send({ startsAt: newStart.toISOString() });

    expect(rescheduled.status).toBe(200);
    expect(rescheduled.body.booking).toMatchObject({
      id: bookingId,
      status: 'confirmed',
      startsAt: newStart.toISOString(),
      endsAt: new Date(newStart.getTime() + 30 * 60 * 1000).toISOString(),
      canModify: true,
    });

    const messages = sentMessages();
    expect(messages).toHaveLength(2);
    expect(messages.find((message) => message.to === customer.email)?.subject).toContain(
      'Appointment rescheduled',
    );
    expect(messages.find((message) => message.to === provider.email)?.subject).toContain(
      'Appointment moved',
    );

    // The new time is held, the old time is free again.
    const taken = await bookSlot(otherCustomer, provider.profileId, newStart);
    expect(taken.status).toBe(409);
    const freed = await bookSlot(otherCustomer, provider.profileId, oldStart);
    expect(freed.status).toBe(201);
  });

  it('leaves the original booking intact when the new slot is taken', async () => {
    const provider = await createProvider();
    const customerA = await registerCustomer({ name: 'Customer A' });
    const customerB = await registerCustomer({ name: 'Customer B' });
    const startA = futureSlot(3, 10, 0);
    const startB = futureSlot(3, 11, 0);

    const bookingA = await bookSlot(customerA, provider.profileId, startA);
    const bookingB = await bookSlot(customerB, provider.profileId, startB);
    expect(bookingA.status).toBe(201);
    expect(bookingB.status).toBe(201);
    sendMailSpy.mockClear();

    const conflict = await request(app)
      .patch(`/api/v1/bookings/${bookingA.body.booking.id}/reschedule`)
      .set(auth(customerA.token))
      .send({ startsAt: startB.toISOString() });

    expect(conflict.status).toBe(409);
    expect(conflict.body.error.code).toBe('SLOT_UNAVAILABLE');
    expect(sendMailSpy).not.toHaveBeenCalled();

    const unchanged = await request(app)
      .get(`/api/v1/bookings/${bookingA.body.booking.id}`)
      .set(auth(customerA.token));
    expect(unchanged.body.booking.status).toBe('confirmed');
    expect(unchanged.body.booking.startsAt).toBe(startA.toISOString());

    const otherStillHeld = await request(app)
      .get(`/api/v1/bookings/${bookingB.body.booking.id}`)
      .set(auth(customerB.token));
    expect(otherStillHeld.body.booking.startsAt).toBe(startB.toISOString());

    // A different open slot still works afterwards.
    const moved = await request(app)
      .patch(`/api/v1/bookings/${bookingA.body.booking.id}/reschedule`)
      .set(auth(customerA.token))
      .send({ startsAt: futureSlot(3, 10, 30).toISOString() });
    expect(moved.status).toBe(200);
  });

  it('lets only one of two simultaneous reschedules claim the same slot', async () => {
    const provider = await createProvider();
    const customerA = await registerCustomer({ name: 'Customer A' });
    const customerB = await registerCustomer({ name: 'Customer B' });
    const target = futureSlot(5, 14, 0);

    const bookingA = await bookSlot(customerA, provider.profileId, futureSlot(5, 10, 0));
    const bookingB = await bookSlot(customerB, provider.profileId, futureSlot(5, 11, 0));
    expect(bookingA.status).toBe(201);
    expect(bookingB.status).toBe(201);

    const [first, second] = await Promise.all([
      request(app)
        .patch(`/api/v1/bookings/${bookingA.body.booking.id}/reschedule`)
        .set(auth(customerA.token))
        .send({ startsAt: target.toISOString() }),
      request(app)
        .patch(`/api/v1/bookings/${bookingB.body.booking.id}/reschedule`)
        .set(auth(customerB.token))
        .send({ startsAt: target.toISOString() }),
    ]);

    expect([first.status, second.status].sort((a, b) => a - b)).toEqual([200, 409]);
    const loser = first.status === 409 ? first : second;
    expect(loser.body.error.code).toBe('SLOT_UNAVAILABLE');

    const confirmedAtTarget = await Booking.countDocuments({
      providerId: provider.profileId,
      startsAt: target,
      status: 'confirmed',
    });
    expect(confirmedAtTarget).toBe(1);
  });

  it('rejects invalid, unchanged, unoffered, past, foreign, and cancelled reschedules', async () => {
    const provider = await createProvider();
    const customer = await registerCustomer();
    const otherCustomer = await registerCustomer();
    const start = futureSlot(3, 10, 0);

    const created = await bookSlot(customer, provider.profileId, start);
    const bookingId = created.body.booking.id;

    const reschedule = (token: string, body: unknown, id: string = bookingId) =>
      request(app)
        .patch(`/api/v1/bookings/${id}/reschedule`)
        .set(auth(token))
        .send(body as object);

    const sameStart = await reschedule(customer.token, { startsAt: start.toISOString() });
    expect(sameStart.status).toBe(422);
    expect(sameStart.body.error.code).toBe('SLOT_NOT_AVAILABLE');

    const offGrid = await reschedule(customer.token, {
      startsAt: futureSlot(3, 10, 15).toISOString(),
    });
    expect(offGrid.status).toBe(422);
    expect(offGrid.body.error.code).toBe('SLOT_NOT_AVAILABLE');

    const afterHours = await reschedule(customer.token, {
      startsAt: futureSlot(3, 20, 0).toISOString(),
    });
    expect(afterHours.status).toBe(422);

    const malformed = await reschedule(customer.token, { startsAt: 'soon' });
    expect(malformed.status).toBe(400);

    const unknownField = await reschedule(customer.token, {
      startsAt: futureSlot(3, 11, 0).toISOString(),
      providerId: provider.profileId,
    });
    expect(unknownField.status).toBe(400);

    const foreign = await reschedule(otherCustomer.token, {
      startsAt: futureSlot(3, 11, 0).toISOString(),
    });
    expect(foreign.status).toBe(404);
    expect(foreign.body.error.code).toBe('BOOKING_NOT_FOUND');

    const asProvider = await reschedule(provider.token, {
      startsAt: futureSlot(3, 11, 0).toISOString(),
    });
    expect(asProvider.status).toBe(403);

    const unauthenticated = await request(app)
      .patch(`/api/v1/bookings/${bookingId}/reschedule`)
      .send({ startsAt: futureSlot(3, 11, 0).toISOString() });
    expect(unauthenticated.status).toBe(401);

    const pastStart = new Date(Date.now() - 60 * 60 * 1000);
    const past = await Booking.create({
      customerId: customer.id,
      providerId: provider.profileId,
      startsAt: pastStart,
      endsAt: new Date(pastStart.getTime() + 30 * 60 * 1000),
      status: 'confirmed',
      providerTimezone: 'UTC',
    });
    const pastResponse = await reschedule(
      customer.token,
      { startsAt: futureSlot(3, 11, 0).toISOString() },
      String(past._id),
    );
    expect(pastResponse.status).toBe(409);
    expect(pastResponse.body.error.code).toBe('BOOKING_NOT_MODIFIABLE');

    const unchanged = await request(app)
      .get(`/api/v1/bookings/${bookingId}`)
      .set(auth(customer.token));
    expect(unchanged.body.booking.startsAt).toBe(start.toISOString());
    expect(unchanged.body.booking.status).toBe('confirmed');
  });
});

describe('booking visibility for unrelated providers', () => {
  it('returns an empty list for a provider with no profile yet', async () => {
    const provider = await registerProviderAccount();
    const response = await request(app).get('/api/v1/bookings').set(auth(provider.token));
    expect(response.status).toBe(200);
    expect(response.body.items).toEqual([]);
    expect(response.body.pagination.total).toBe(0);
  });
});
