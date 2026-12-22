import { Schema, Types, model, type HydratedDocument } from 'mongoose';

export interface IAvailabilityWindow {
  dayOfWeek: number;
  startMinute: number;
  endMinute: number;
}

export interface IProviderProfile {
  userId: Types.ObjectId;
  specialty: string;
  bio: string;
  timezone: string;
  slotDurationMinutes: number;
  bufferMinutes: number;
  minNoticeMinutes: number;
  weeklyAvailability: IAvailabilityWindow[];
  createdAt: Date;
  updatedAt: Date;
}

export type ProviderProfileDocument = HydratedDocument<IProviderProfile>;

const availabilityWindowSchema = new Schema<IAvailabilityWindow>(
  {
    dayOfWeek: { type: Number, required: true, min: 0, max: 6 },
    startMinute: { type: Number, required: true, min: 0, max: 1439 },
    endMinute: { type: Number, required: true, min: 1, max: 1440 },
  },
  { _id: false },
);

const providerProfileSchema = new Schema<IProviderProfile>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    specialty: { type: String, default: '', trim: true, maxlength: 80 },
    bio: { type: String, default: '', trim: true, maxlength: 600 },
    timezone: { type: String, default: 'UTC', trim: true, maxlength: 80 },
    slotDurationMinutes: { type: Number, default: 30, min: 5, max: 240 },
    bufferMinutes: { type: Number, default: 0, min: 0, max: 120 },
    minNoticeMinutes: { type: Number, default: 60, min: 0, max: 10080 },
    weeklyAvailability: { type: [availabilityWindowSchema], default: [] },
  },
  { timestamps: true },
);

providerProfileSchema.index({ userId: 1 }, { unique: true, name: 'uniq_provider_user' });

export const ProviderProfile = model<IProviderProfile>(
  'ProviderProfile',
  providerProfileSchema,
);
