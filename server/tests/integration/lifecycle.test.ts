import request from 'supertest';
import { runLifecycle } from '../../src/jobs/lifecycle.job';
import { Booking } from '../../src/models/Booking';
import * as emailService from '../../src/services/email.service';
import { app, createProvider, registerCustomer } from '../helpers/api';
import { clearTestDatabase, closeTestDatabase, connectTestDatabase } from '../helpers/db';

const HOUR = 60 * 60 * 1000;
const MINUTE = 60 * 1000;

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

async function seedParties() {
  const provider = await createProvider();
  const customer = await registerCustomer({ name: 'Riya Sharma' });
  return { provider, customer };
}

interface DirectBookingInput {
  startsAt: Date;
  endsAt: Date;
  status?: 'confirmed' | 'cancelled' | 'completed';
  reminderSentAt?: Date | null;
}

async function createBookingDirect(
  parties: Awaited<ReturnType<typeof seedParties>>,
  input: DirectBookingInput,
) {
  return Booking.create({
    customerId: parties.customer.id,
    providerId: parties.provider.profileId,
    startsAt: input.startsAt,
    endsAt: input.endsAt,
    status: input.status ?? 'confirmed',
    providerTimezone: 'UTC',
    reminderSentAt: input.reminderSentAt ?? null,
  });
}

describe('runLifecycle', () => {
  it('completes ended appointments without touching future or cancelled ones', async () => {
    const parties = await seedParties();
    const now = new Date();

    const ended = await createBookingDirect(parties, {
      startsAt: new Date(now.getTime() - 2 * HOUR),
      endsAt: new Date(now.getTime() - 1 * HOUR),
    });
    const future = await createBookingDirect(parties, {
      startsAt: new Date(now.getTime() + 2 * 24 * HOUR),
      endsAt: new Date(now.getTime() + 2 * 24 * HOUR + 30 * MINUTE),
    });
    const cancelled = await createBookingDirect(parties, {
      startsAt: new Date(now.getTime() - 2 * HOUR),
      endsAt: new Date(now.getTime() - 1 * HOUR),
      status: 'cancelled',
    });
    const inProgress = await createBookingDirect(parties, {
      startsAt: new Date(now.getTime() - 10 * MINUTE),
      endsAt: new Date(now.getTime() + 20 * MINUTE),
    });

    const result = await runLifecycle(now);

    expect(result).toEqual({ completed: 1, remindersSent: 0, remindersFailed: 0 });

    const endedAfter = await Booking.findById(ended._id).lean();
    expect(endedAfter?.status).toBe('completed');
    expect(endedAfter?.completedAt?.toISOString()).toBe(now.toISOString());

    const futureAfter = await Booking.findById(future._id).lean();
    expect(futureAfter?.status).toBe('confirmed');
    expect(futureAfter?.completedAt).toBeNull();

    const cancelledAfter = await Booking.findById(cancelled._id).lean();
    expect(cancelledAfter?.status).toBe('cancelled');
    expect(cancelledAfter?.completedAt).toBeNull();

    const inProgressAfter = await Booking.findById(inProgress._id).lean();
    expect(inProgressAfter?.status).toBe('confirmed');

    expect(sendMailSpy).not.toHaveBeenCalled();
  });

  it('sends exactly one reminder per due appointment', async () => {
    const parties = await seedParties();
    const now = new Date();

    const due = await createBookingDirect(parties, {
      startsAt: new Date(now.getTime() + 12 * HOUR),
      endsAt: new Date(now.getTime() + 12 * HOUR + 30 * MINUTE),
    });
    const dueAtEdge = await createBookingDirect(parties, {
      startsAt: new Date(now.getTime() + 24 * HOUR),
      endsAt: new Date(now.getTime() + 24 * HOUR + 30 * MINUTE),
    });
    const tooFar = await createBookingDirect(parties, {
      startsAt: new Date(now.getTime() + 24 * HOUR + MINUTE),
      endsAt: new Date(now.getTime() + 24 * HOUR + 31 * MINUTE),
    });
    const alreadyReminded = await createBookingDirect(parties, {
      startsAt: new Date(now.getTime() + 10 * HOUR),
      endsAt: new Date(now.getTime() + 10 * HOUR + 30 * MINUTE),
      reminderSentAt: new Date(now.getTime() - HOUR),
    });
    const cancelled = await createBookingDirect(parties, {
      startsAt: new Date(now.getTime() + 10 * HOUR),
      endsAt: new Date(now.getTime() + 10 * HOUR + 30 * MINUTE),
      status: 'cancelled',
    });
    const started = await createBookingDirect(parties, {
      startsAt: new Date(now.getTime() - 5 * MINUTE),
      endsAt: new Date(now.getTime() + 25 * MINUTE),
    });

    const result = await runLifecycle(now);
    expect(result).toEqual({ completed: 0, remindersSent: 2, remindersFailed: 0 });

    for (const booking of [due, dueAtEdge]) {
      const stored = await Booking.findById(booking._id).lean();
      expect(stored?.reminderSentAt?.toISOString()).toBe(now.toISOString());
    }
    for (const booking of [tooFar, alreadyReminded, cancelled, started]) {
      const stored = await Booking.findById(booking._id).lean();
      if (booking === alreadyReminded) {
        expect(stored?.reminderSentAt?.toISOString()).toBe(
          new Date(now.getTime() - HOUR).toISOString(),
        );
      } else {
        expect(stored?.reminderSentAt).toBeNull();
      }
    }

    expect(sendMailSpy).toHaveBeenCalledTimes(2);
    for (const [message] of sendMailSpy.mock.calls) {
      expect(message.to).toBe(parties.customer.email);
      expect(message.subject).toContain('Reminder:');
      expect(message.text).toContain('Riya Sharma');
    }

    // A later run does not send the same reminders again.
    const later = await runLifecycle(now);
    expect(later.remindersSent).toBe(0);
    expect(sendMailSpy).toHaveBeenCalledTimes(2);
  });

  it('keeps the reminder claim when delivery fails so it is never retried', async () => {
    const parties = await seedParties();
    const now = new Date();
    const due = await createBookingDirect(parties, {
      startsAt: new Date(now.getTime() + 6 * HOUR),
      endsAt: new Date(now.getTime() + 6 * HOUR + 30 * MINUTE),
    });

    sendMailSpy.mockRejectedValueOnce(new Error('SMTP is down'));

    const result = await runLifecycle(now);
    expect(result).toEqual({ completed: 0, remindersSent: 0, remindersFailed: 1 });

    const stored = await Booking.findById(due._id).lean();
    expect(stored?.reminderSentAt?.toISOString()).toBe(now.toISOString());

    const retry = await runLifecycle(new Date(now.getTime() + 5 * MINUTE));
    expect(retry.remindersSent).toBe(0);
    expect(retry.remindersFailed).toBe(0);
    expect(sendMailSpy).toHaveBeenCalledTimes(1);
  });

  it('skips an overlapping run and never double-sends', async () => {
    const parties = await seedParties();
    const now = new Date();
    await createBookingDirect(parties, {
      startsAt: new Date(now.getTime() + 8 * HOUR),
      endsAt: new Date(now.getTime() + 8 * HOUR + 30 * MINUTE),
    });

    let releaseDelivery!: () => void;
    const deliveryGate = new Promise<void>((resolve) => {
      releaseDelivery = resolve;
    });
    let deliveryStarted!: () => void;
    const started = new Promise<void>((resolve) => {
      deliveryStarted = resolve;
    });

    sendMailSpy.mockImplementation(async () => {
      deliveryStarted();
      await deliveryGate;
    });

    const firstRun = runLifecycle(now);
    await started;

    const overlapping = await runLifecycle(now);
    expect(overlapping).toEqual({ completed: 0, remindersSent: 0, remindersFailed: 0, skipped: true });

    releaseDelivery();
    const firstResult = await firstRun;
    expect(firstResult).toEqual({ completed: 0, remindersSent: 1, remindersFailed: 0 });
    expect(sendMailSpy).toHaveBeenCalledTimes(1);
  });
});

describe('POST /api/v1/internal/jobs/lifecycle', () => {
  const secret = 'test-cron-secret-0123456789';

  it('requires the configured cron secret', async () => {
    const missing = await request(app).post('/api/v1/internal/jobs/lifecycle');
    expect(missing.status).toBe(401);
    expect(missing.body.error.code).toBe('CRON_UNAUTHORIZED');

    const wrong = await request(app)
      .post('/api/v1/internal/jobs/lifecycle')
      .set('x-cron-secret', 'wrong-secret-value-000000');
    expect(wrong.status).toBe(401);
    expect(wrong.body.error.code).toBe('CRON_UNAUTHORIZED');

    const parties = await seedParties();
    const now = Date.now();
    await createBookingDirect(parties, {
      startsAt: new Date(now - 2 * HOUR),
      endsAt: new Date(now - HOUR),
    });

    const ok = await request(app)
      .post('/api/v1/internal/jobs/lifecycle')
      .set('x-cron-secret', secret);
    expect(ok.status).toBe(200);
    expect(ok.body).toMatchObject({ ok: true, completed: 1, remindersSent: 0, remindersFailed: 0 });
  });

  it('is not mounted at all when CRON_SECRET is not configured', async () => {
    const previous = process.env.CRON_SECRET;
    process.env.CRON_SECRET = '';

    try {
      let isolatedApp: import('express').Express | undefined;
      jest.isolateModules(() => {
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const { createApp } = require('../../src/app') as typeof import('../../src/app');
        isolatedApp = createApp();
      });

      const response = await request(isolatedApp!).post('/api/v1/internal/jobs/lifecycle');
      expect(response.status).toBe(404);
      expect(response.body.error.code).toBe('ROUTE_NOT_FOUND');
    } finally {
      process.env.CRON_SECRET = previous;
    }
  });
});
