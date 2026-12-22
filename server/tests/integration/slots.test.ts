import request from 'supertest';
import { app, auth, bookSlot, createProvider, registerCustomer } from '../helpers/api';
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

const KOLKATA_DAY_START = '2027-01-03T18:30:00.000Z'; // 2027-01-04 00:00 in Asia/Kolkata
const KOLKATA_DAY_END = '2027-01-04T18:30:00.000Z'; // 2027-01-05 00:00 in Asia/Kolkata

describe('GET /api/v1/providers/:id/slots', () => {
  it('returns open slots grouped by provider-local day in the provider timezone', async () => {
    const provider = await createProvider({
      timezone: 'Asia/Kolkata',
      slotDurationMinutes: 30,
      bufferMinutes: 0,
      minNoticeMinutes: 0,
      weeklyAvailability: [{ dayOfWeek: 1, startMinute: 9 * 60, endMinute: 11 * 60 }],
    });

    const response = await request(app).get(
      `/api/v1/providers/${provider.profileId}/slots?from=${KOLKATA_DAY_START}&to=${KOLKATA_DAY_END}`,
    );

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      providerId: provider.profileId,
      timezone: 'Asia/Kolkata',
      durationMinutes: 30,
      bufferMinutes: 0,
      from: KOLKATA_DAY_START,
      to: KOLKATA_DAY_END,
    });
    expect(response.body.days).toEqual([
      {
        date: '2027-01-04',
        slots: [
          {
            startsAt: '2027-01-04T03:30:00.000Z',
            endsAt: '2027-01-04T04:00:00.000Z',
            time: '09:00',
            endTime: '09:30',
          },
          {
            startsAt: '2027-01-04T04:00:00.000Z',
            endsAt: '2027-01-04T04:30:00.000Z',
            time: '09:30',
            endTime: '10:00',
          },
          {
            startsAt: '2027-01-04T04:30:00.000Z',
            endsAt: '2027-01-04T05:00:00.000Z',
            time: '10:00',
            endTime: '10:30',
          },
          {
            startsAt: '2027-01-04T05:00:00.000Z',
            endsAt: '2027-01-04T05:30:00.000Z',
            time: '10:30',
            endTime: '11:00',
          },
        ],
      },
    ]);
  });

  it('removes booked slots and restores them after cancellation', async () => {
    const provider = await createProvider({
      timezone: 'Asia/Kolkata',
      slotDurationMinutes: 30,
      bufferMinutes: 0,
      minNoticeMinutes: 0,
      weeklyAvailability: [{ dayOfWeek: 1, startMinute: 9 * 60, endMinute: 11 * 60 }],
    });
    const customer = await registerCustomer();

    const slotsUrl = `/api/v1/providers/${provider.profileId}/slots?from=${KOLKATA_DAY_START}&to=${KOLKATA_DAY_END}`;

    const booked = await bookSlot(customer, provider.profileId, new Date('2027-01-04T04:30:00.000Z'));
    expect(booked.status).toBe(201);

    const afterBooking = await request(app).get(slotsUrl);
    expect(afterBooking.status).toBe(200);
    expect(afterBooking.body.days[0].slots.map((slot: { time: string }) => slot.time)).toEqual([
      '09:00',
      '09:30',
      '10:30',
    ]);

    const cancelled = await request(app)
      .patch(`/api/v1/bookings/${booked.body.booking.id}/cancel`)
      .set(auth(customer.token))
      .send({});
    expect(cancelled.status).toBe(200);

    const afterCancel = await request(app).get(slotsUrl);
    expect(afterCancel.body.days[0].slots.map((slot: { time: string }) => slot.time)).toEqual([
      '09:00',
      '09:30',
      '10:00',
      '10:30',
    ]);
  });

  it('only lists a day when it has open slots and respects the buffer step', async () => {
    const provider = await createProvider({
      timezone: 'Asia/Kolkata',
      slotDurationMinutes: 30,
      bufferMinutes: 15,
      minNoticeMinutes: 0,
      weeklyAvailability: [{ dayOfWeek: 1, startMinute: 9 * 60, endMinute: 11 * 60 }],
    });

    const response = await request(app).get(
      `/api/v1/providers/${provider.profileId}/slots?from=${KOLKATA_DAY_START}&to=${KOLKATA_DAY_END}`,
    );

    expect(response.status).toBe(200);
    expect(response.body.bufferMinutes).toBe(15);
    expect(response.body.days).toHaveLength(1);
    expect(response.body.days[0].slots.map((slot: { time: string }) => slot.time)).toEqual([
      '09:00',
      '09:45',
      '10:30',
    ]);

    const emptyRange = await request(app).get(
      `/api/v1/providers/${provider.profileId}/slots?from=2027-01-05T00:00:00.000Z&to=2027-01-06T00:00:00.000Z`,
    );
    expect(emptyRange.status).toBe(200);
    expect(emptyRange.body.days).toEqual([]);
  });

  it('defaults to a 14 day window and validates the requested range', async () => {
    const provider = await createProvider();

    const defaults = await request(app).get(`/api/v1/providers/${provider.profileId}/slots`);
    expect(defaults.status).toBe(200);
    const from = new Date(defaults.body.from).getTime();
    const to = new Date(defaults.body.to).getTime();
    expect(to - from).toBe(14 * 24 * 60 * 60 * 1000);
    expect(defaults.body.days.length).toBeGreaterThan(0);
    expect(defaults.body.days.length).toBeLessThanOrEqual(15);

    const reversed = await request(app).get(
      `/api/v1/providers/${provider.profileId}/slots?from=${KOLKATA_DAY_END}&to=${KOLKATA_DAY_START}`,
    );
    expect(reversed.status).toBe(400);
    expect(reversed.body.error.code).toBe('INVALID_DATE_RANGE');

    const tooWide = await request(app).get(
      `/api/v1/providers/${provider.profileId}/slots?from=${KOLKATA_DAY_START}&to=2027-02-10T00:00:00.000Z`,
    );
    expect(tooWide.status).toBe(400);
    expect(tooWide.body.error.code).toBe('DATE_RANGE_TOO_LARGE');

    const invalidDate = await request(app).get(
      `/api/v1/providers/${provider.profileId}/slots?from=tomorrow`,
    );
    expect(invalidDate.status).toBe(400);
    expect(invalidDate.body.error.code).toBe('VALIDATION_ERROR');

    const equalRange = await request(app).get(
      `/api/v1/providers/${provider.profileId}/slots?from=${KOLKATA_DAY_START}&to=${KOLKATA_DAY_START}`,
    );
    expect(equalRange.status).toBe(400);
  });

  it('applies the minimum notice period and never offers past slots', async () => {
    const provider = await createProvider({
      timezone: 'UTC',
      slotDurationMinutes: 30,
      bufferMinutes: 0,
      minNoticeMinutes: 120,
      weeklyAvailability: [0, 1, 2, 3, 4, 5, 6].map((dayOfWeek) => ({
        dayOfWeek,
        startMinute: 0,
        endMinute: 1440,
      })),
    });

    const requestStartedAt = Date.now();
    const response = await request(app).get(`/api/v1/providers/${provider.profileId}/slots`);
    expect(response.status).toBe(200);

    const slots: Array<{ startsAt: string }> = response.body.days.flatMap(
      (day: { slots: Array<{ startsAt: string }> }) => day.slots,
    );
    expect(slots.length).toBeGreaterThan(0);
    for (const slot of slots) {
      expect(new Date(slot.startsAt).getTime()).toBeGreaterThanOrEqual(
        requestStartedAt + 120 * 60 * 1000 - 1000,
      );
    }
  });

  it('returns 404 for missing or incomplete providers and 400 for malformed ids', async () => {
    const provider = await createProvider();

    const missing = await request(app).get('/api/v1/providers/64b7f0c2a1b2c3d4e5f60718/slots');
    expect(missing.status).toBe(404);

    const malformed = await request(app).get('/api/v1/providers/nope/slots');
    expect(malformed.status).toBe(400);

    // Sanity check: the real provider still resolves.
    const ok = await request(app).get(`/api/v1/providers/${provider.profileId}/slots`);
    expect(ok.status).toBe(200);
  });
});
