import os from 'node:os';
import mongoose, { type ConnectOptions } from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { Booking } from '../../src/models/Booking';
import { ProviderProfile } from '../../src/models/ProviderProfile';
import { User } from '../../src/models/User';

let mongo: MongoMemoryServer | null = null;

export async function connectTestDatabase(): Promise<void> {
  mongo = await MongoMemoryServer.create();

  // The MongoDB driver loads its `os` adapter with a dynamic import(), which
  // Jest's CommonJS runtime cannot resolve. Handing it Node's `os` module
  // directly keeps the driver handshake intact under test.
  const options = {
    runtimeAdapters: { os },
  } as ConnectOptions;

  await mongoose.connect(mongo.getUri(), options);
  await Promise.all([User.init(), ProviderProfile.init(), Booking.init()]);
}

export async function clearTestDatabase(): Promise<void> {
  await Promise.all([Booking.deleteMany({}), ProviderProfile.deleteMany({}), User.deleteMany({})]);
}

export async function closeTestDatabase(): Promise<void> {
  await mongoose.disconnect();
  if (mongo) {
    await mongo.stop();
    mongo = null;
  }
}
