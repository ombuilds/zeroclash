import type { NextFunction, Request, RequestHandler, Response } from 'express';
import jwt, { type JwtPayload } from 'jsonwebtoken';
import { env } from '../config/env';
import { User, type UserRole } from '../models/User';
import { asyncHandler } from '../utils/asyncHandler';
import { AppError } from '../utils/httpError';

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
}

export function extractToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (typeof header === 'string' && header.startsWith('Bearer ')) {
    const token = header.slice(7).trim();
    if (token) return token;
  }

  const cookieToken: unknown = req.cookies?.[env.COOKIE_NAME];
  return typeof cookieToken === 'string' && cookieToken.length > 0 ? cookieToken : null;
}

export const requireAuth: RequestHandler = asyncHandler(
  async (req: Request, _res: Response, next: NextFunction) => {
    const token = extractToken(req);
    if (!token) {
      throw new AppError(401, 'UNAUTHENTICATED', 'Please sign in to continue.');
    }

    let payload: string | JwtPayload;
    try {
      payload = jwt.verify(token, env.JWT_SECRET);
    } catch {
      throw new AppError(401, 'INVALID_TOKEN', 'Your session is invalid or has expired.');
    }

    const userId = typeof payload === 'string' ? null : payload.sub;
    if (typeof userId !== 'string') {
      throw new AppError(401, 'INVALID_TOKEN', 'Your session is invalid or has expired.');
    }

    const user = await User.findById(userId).select('name email role').lean();
    if (!user) {
      throw new AppError(401, 'INVALID_TOKEN', 'Your session is no longer valid.');
    }

    req.user = {
      id: String(user._id),
      name: user.name,
      email: user.email,
      role: user.role,
    };
    next();
  },
);

export function requireRole(...roles: UserRole[]): RequestHandler {
  return (req, _res, next) => {
    if (!req.user) {
      next(new AppError(401, 'UNAUTHENTICATED', 'Please sign in to continue.'));
      return;
    }
    if (!roles.includes(req.user.role)) {
      next(new AppError(403, 'FORBIDDEN', 'Your account does not have access to this action.'));
      return;
    }
    next();
  };
}
