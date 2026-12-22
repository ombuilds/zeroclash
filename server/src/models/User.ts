import { Schema, model, type HydratedDocument } from 'mongoose';

export type UserRole = 'customer' | 'provider';

export interface IUser {
  name: string;
  email: string;
  passwordHash: string;
  role: UserRole;
  createdAt: Date;
  updatedAt: Date;
}

export type UserDocument = HydratedDocument<IUser>;

const userSchema = new Schema<IUser>(
  {
    name: { type: String, required: true, trim: true, maxlength: 80 },
    email: { type: String, required: true, trim: true, lowercase: true, maxlength: 254 },
    passwordHash: { type: String, required: true, select: false },
    role: { type: String, enum: ['customer', 'provider'], required: true },
  },
  { timestamps: true },
);

userSchema.index({ email: 1 }, { unique: true, name: 'uniq_user_email' });

export const User = model<IUser>('User', userSchema);
