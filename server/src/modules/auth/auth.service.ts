import bcrypt from 'bcrypt';
import jwt, { type SignOptions } from 'jsonwebtoken';
import type { Types } from 'mongoose';
import { env } from '../../config/env';
import { ProviderProfile, type ProviderProfileDocument } from '../../models/ProviderProfile';
import { User, type UserRole } from '../../models/User';
import { AppError } from '../../utils/httpError';
import type { LoginInput, RegisterInput } from './auth.schemas';

export interface PublicUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  createdAt: string;
}

function isDuplicateKeyError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === 11000
  );
}

export async function ensureProviderProfile(
  userId: string | Types.ObjectId,
): Promise<ProviderProfileDocument> {
  const existing = await ProviderProfile.findOne({ userId });
  if (existing) return existing;

  try {
    return await ProviderProfile.create({ userId });
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      const raced = await ProviderProfile.findOne({ userId });
      if (raced) return raced;
    }
    throw error;
  }
}

export function signToken(user: { _id: unknown; role: UserRole }): string {
  return jwt.sign({ role: user.role }, env.JWT_SECRET, {
    subject: String(user._id),
    expiresIn: `${env.JWT_EXPIRES_IN_DAYS}d` as SignOptions['expiresIn'],
  });
}

export async function registerUser(
  input: RegisterInput,
): Promise<{ user: PublicUser; token: string }> {
  const existing = await User.findOne({ email: input.email }).lean();
  if (existing) {
    throw new AppError(409, 'EMAIL_IN_USE', 'An account with this email already exists.');
  }

  const passwordHash = await bcrypt.hash(input.password, env.BCRYPT_ROUNDS);

  let user;
  try {
    user = await User.create({
      name: input.name,
      email: input.email,
      passwordHash,
      role: input.role,
    });
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      throw new AppError(409, 'EMAIL_IN_USE', 'An account with this email already exists.');
    }
    throw error;
  }

  if (user.role === 'provider') {
    await ensureProviderProfile(user._id);
  }

  return {
    user: {
      id: String(user._id),
      name: user.name,
      email: user.email,
      role: user.role,
      createdAt: user.createdAt.toISOString(),
    },
    token: signToken(user),
  };
}

export async function loginUser(
  input: LoginInput,
): Promise<{ user: PublicUser; token: string }> {
  const user = await User.findOne({ email: input.email }).select('+passwordHash');
  const passwordMatches = user
    ? await bcrypt.compare(input.password, user.passwordHash)
    : false;

  if (!user || !passwordMatches) {
    throw new AppError(401, 'INVALID_CREDENTIALS', 'Email or password is incorrect.');
  }

  return {
    user: {
      id: String(user._id),
      name: user.name,
      email: user.email,
      role: user.role,
      createdAt: user.createdAt.toISOString(),
    },
    token: signToken(user),
  };
}
