import { env } from '../config/env';
import { logger } from '../config/logger';
import { Booking } from '../models/Booking';
import { getAppointmentEmailData } from '../modules/bookings/bookings.service';
import { sendCustomerReminder } from '../services/notification.service';

export interface LifecycleResult {
  completed: number;
  remindersSent: number;
  remindersFailed: number;
  skipped?: boolean;
}

let lifecycleRunning = false;

/**
 * Completes finished appointments and sends due reminders.
 *
 * Each reminder is claimed with an atomic findOneAndUpdate before sending, so
 * overlapping runs (or a second server instance) cannot send the same reminder
 * twice. Reminders are at-most-once: if delivery fails the claim is kept and
 * the failure is logged rather than risking a duplicate email on retry.
 */
export async function runLifecycle(now: Date = new Date()): Promise<LifecycleResult> {
  if (lifecycleRunning) {
    return { completed: 0, remindersSent: 0, remindersFailed: 0, skipped: true };
  }

  lifecycleRunning = true;

  try {
    const completion = await Booking.updateMany(
      { status: 'confirmed', endsAt: { $lte: now } },
      { $set: { status: 'completed', completedAt: now } },
    );

    const horizon = new Date(now.getTime() + env.REMINDER_HOURS * 60 * 60 * 1000);
    let remindersSent = 0;
    let remindersFailed = 0;

    for (let batch = 0; batch < 100; batch += 1) {
      const candidates = await Booking.find({
        status: 'confirmed',
        startsAt: { $gt: now, $lte: horizon },
        reminderSentAt: null,
      })
        .sort({ startsAt: 1, _id: 1 })
        .limit(100)
        .select('_id')
        .lean();

      if (candidates.length === 0) break;

      let claimedInBatch = 0;

      for (const candidate of candidates) {
        const claimed = await Booking.findOneAndUpdate(
          {
            _id: candidate._id,
            status: 'confirmed',
            startsAt: { $gt: now, $lte: horizon },
            reminderSentAt: null,
          },
          { $set: { reminderSentAt: now } },
          { returnDocument: 'after' },
        ).lean();

        if (!claimed) continue;
        claimedInBatch += 1;

        const emailData = await getAppointmentEmailData(claimed);
        if (!emailData) {
          remindersFailed += 1;
          logger.warn('Reminder skipped because the customer or provider no longer exists', {
            bookingId: String(claimed._id),
          });
          continue;
        }

        const delivered = await sendCustomerReminder(emailData);
        if (delivered) {
          remindersSent += 1;
        } else {
          remindersFailed += 1;
        }
      }

      if (claimedInBatch === 0 || candidates.length < 100) break;
    }

    return {
      completed: completion.modifiedCount ?? 0,
      remindersSent,
      remindersFailed,
    };
  } finally {
    lifecycleRunning = false;
  }
}
