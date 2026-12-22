import type { Request, Response } from 'express';
import {
  sendCustomerBookingConfirmation,
  sendCustomerCancellation,
  sendCustomerReschedule,
  sendProviderCancellation,
  sendProviderNewBooking,
  sendProviderReschedule,
} from '../../services/notification.service';
import { asyncHandler } from '../../utils/asyncHandler';
import type {
  CancelBookingInput,
  CreateBookingInput,
  ListBookingsQuery,
  RescheduleBookingInput,
} from './bookings.schemas';
import {
  cancelBooking,
  createBooking,
  getAppointmentEmailData,
  getBookingForUser,
  listBookingsForUser,
  listProviderSlots,
  rescheduleBooking,
} from './bookings.service';
import type { SlotsQuery } from '../providers/providers.schemas';

export const createBookingHandler = asyncHandler(async (req: Request, res: Response) => {
  const input = req.validated?.body as CreateBookingInput;
  const { booking, view } = await createBooking(req.user!, input);

  const emailData = await getAppointmentEmailData(booking);
  if (emailData) {
    await Promise.allSettled([
      sendCustomerBookingConfirmation(emailData),
      sendProviderNewBooking(emailData),
    ]);
  }

  res.status(201).json({ booking: view });
});

export const listBookingsHandler = asyncHandler(async (req: Request, res: Response) => {
  const query = req.validated?.query as ListBookingsQuery;
  const result = await listBookingsForUser(req.user!, query);
  res.status(200).json(result);
});

export const getBookingHandler = asyncHandler(async (req: Request, res: Response) => {
  const params = req.validated?.params as { id: string };
  const booking = await getBookingForUser(req.user!, params.id);
  res.status(200).json({ booking });
});

export const cancelBookingHandler = asyncHandler(async (req: Request, res: Response) => {
  const params = req.validated?.params as { id: string };
  const input = req.validated?.body as CancelBookingInput;
  const { booking, view } = await cancelBooking(req.user!, params.id, input);

  const emailData = await getAppointmentEmailData(booking);
  if (emailData) {
    await Promise.allSettled([
      sendCustomerCancellation(emailData),
      sendProviderCancellation(emailData),
    ]);
  }

  res.status(200).json({ booking: view });
});

export const rescheduleBookingHandler = asyncHandler(async (req: Request, res: Response) => {
  const params = req.validated?.params as { id: string };
  const input = req.validated?.body as RescheduleBookingInput;
  const { booking, view } = await rescheduleBooking(req.user!, params.id, input);

  const emailData = await getAppointmentEmailData(booking);
  if (emailData) {
    await Promise.allSettled([
      sendCustomerReschedule(emailData),
      sendProviderReschedule(emailData),
    ]);
  }

  res.status(200).json({ booking: view });
});

export const listSlotsHandler = asyncHandler(async (req: Request, res: Response) => {
  const params = req.validated?.params as { id: string };
  const query = req.validated?.query as SlotsQuery;
  const result = await listProviderSlots(params.id, query.from, query.to);
  res.status(200).json(result);
});
