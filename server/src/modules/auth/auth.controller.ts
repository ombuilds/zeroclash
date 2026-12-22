import type { Request, Response } from 'express';
import { asyncHandler } from '../../utils/asyncHandler';
import { clearAuthCookie, setAuthCookie } from '../../utils/cookies';
import type { LoginInput, RegisterInput } from './auth.schemas';
import { loginUser, registerUser } from './auth.service';

export const register = asyncHandler(async (req: Request, res: Response) => {
  const input = req.validated?.body as RegisterInput;
  const { user, token } = await registerUser(input);
  setAuthCookie(res, token);
  res.status(201).json({ user, token });
});

export const login = asyncHandler(async (req: Request, res: Response) => {
  const input = req.validated?.body as LoginInput;
  const { user, token } = await loginUser(input);
  setAuthCookie(res, token);
  res.status(200).json({ user, token });
});

export const logout = (_req: Request, res: Response) => {
  clearAuthCookie(res);
  res.status(204).send();
};

export const me = (req: Request, res: Response) => {
  res.status(200).json({ user: req.user });
};
