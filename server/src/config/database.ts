import mongoose from 'mongoose';
import { Booking } from '../models/Booking';
import { ProviderProfile } from '../models/ProviderProfile';
import { User } from '../models/User';
import { env } from './env';
import { logger } from './logger';

export async function connectDatabase(uri: string = env.MONGODB_URI): Promise<void> {
  await mongoose.connect(uri);
  // Wait for indexes, especially the partial unique booking index, before serving traffic.
  await Promise.all([User.init(), ProviderProfile.init(), Booking.init()]);
  logger.info('Connected to MongoDB and ensured indexes');
}

export async function disconnectDatabase(): Promise<void> {
  await mongoose.disconnect();
}
