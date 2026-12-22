import { Schema, Types, model, type HydratedDocument } from 'mongoose';

export type BookingStatus = 'confirmed' | 'cancelled' | 'completed';

export interface IBooking {
  customerId: Types.ObjectId;
  providerId: Types.ObjectId;
  startsAt: Date;
  endsAt: Date;
  status: BookingStatus;
  providerTimezone: string;
  cancelledAt: Date | null;
  cancellationReason: string | null;
  reminderSentAt: Date | null;
  completedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export type BookingDocument = HydratedDocument<IBooking>;

const bookingSchema = new Schema<IBooking>(
  {
    customerId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    providerId: { type: Schema.Types.ObjectId, ref: 'ProviderProfile', required: true },
    startsAt: { type: Date, required: true },
    endsAt: { type: Date, required: true },
    status: {
      type: String,
      enum: ['confirmed', 'cancelled', 'completed'],
      default: 'confirmed',
      required: true,
    },
    providerTimezone: { type: String, required: true },
    cancelledAt: { type: Date, default: null },
    cancellationReason: { type: String, default: null, trim: true, maxlength: 300 },
    reminderSentAt: { type: Date, default: null },
    completedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

// The heart of ZeroClash: one confirmed booking per provider per slot start.
// Cancelled and completed bookings leave the index, so the slot can be reused.
bookingSchema.index(
  { providerId: 1, startsAt: 1 },
  {
    unique: true,
    partialFilterExpression: { status: 'confirmed' },
    name: 'uniq_active_provider_slot',
  },
);

bookingSchema.index({ customerId: 1, startsAt: -1 }, { name: 'customer_bookings' });
bookingSchema.index(
  { providerId: 1, status: 1, startsAt: 1 },
  { name: 'provider_bookings' },
);
bookingSchema.index({ status: 1, startsAt: 1 }, { name: 'lifecycle_scan' });

export const Booking = model<IBooking>('Booking', bookingSchema);
