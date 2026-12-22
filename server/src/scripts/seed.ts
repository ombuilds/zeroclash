import bcrypt from 'bcrypt';
import { connectDatabase, disconnectDatabase } from '../config/database';
import { env } from '../config/env';
import { Booking } from '../models/Booking';
import { ProviderProfile, type IAvailabilityWindow } from '../models/ProviderProfile';
import { User } from '../models/User';
import { generateSlots, type SlotCandidate } from '../services/slots.service';

const PASSWORD = 'Password123!';

interface ProviderSeed {
  name: string;
  email: string;
  specialty: string;
  bio: string;
  timezone: string;
  slotDurationMinutes: number;
  bufferMinutes: number;
  minNoticeMinutes: number;
  windows: IAvailabilityWindow[];
}

const weekdaySplit = (days: number[], morning: [number, number], afternoon: [number, number]) =>
  days.flatMap((dayOfWeek) => [
    { dayOfWeek, startMinute: morning[0], endMinute: morning[1] },
    { dayOfWeek, startMinute: afternoon[0], endMinute: afternoon[1] },
  ]);

const providerSeeds: ProviderSeed[] = [
  {
    name: 'Dr. Meera Iyer',
    email: 'meera@zeroclash.dev',
    specialty: 'Cardiologist',
    bio: 'I help people understand their heart health without the rush. Expect a careful listen, clear explanations, and a plan you can actually follow.',
    timezone: 'Asia/Kolkata',
    slotDurationMinutes: 30,
    bufferMinutes: 5,
    minNoticeMinutes: 60,
    windows: weekdaySplit([1, 2, 3, 4, 5], [9 * 60, 13 * 60], [14 * 60, 17 * 60]),
  },
  {
    name: 'Arjun Rao',
    email: 'arjun@zeroclash.dev',
    specialty: 'Strategy consultant',
    bio: 'I work with founders and product teams on positioning, pricing, and the next hard decision. Bring a real problem; leave with a sharper plan.',
    timezone: 'Asia/Kolkata',
    slotDurationMinutes: 45,
    bufferMinutes: 15,
    minNoticeMinutes: 120,
    windows: [
      ...[1, 2, 3, 4].map((dayOfWeek) => ({ dayOfWeek, startMinute: 10 * 60, endMinute: 16 * 60 })),
      { dayOfWeek: 5, startMinute: 10 * 60, endMinute: 13 * 60 },
    ],
  },
  {
    name: 'Dr. Ananya Nair',
    email: 'ananya@zeroclash.dev',
    specialty: 'Dermatologist',
    bio: 'Evidence-based care for skin that works in real life. I see adults and teens for acne, eczema, and long-term skin health.',
    timezone: 'Asia/Kolkata',
    slotDurationMinutes: 30,
    bufferMinutes: 0,
    minNoticeMinutes: 240,
    windows: [
      ...[1, 3, 5].map((dayOfWeek) => ({ dayOfWeek, startMinute: 8 * 60 + 30, endMinute: 12 * 60 + 30 })),
      ...[2, 4].map((dayOfWeek) => ({ dayOfWeek, startMinute: 13 * 60, endMinute: 17 * 60 })),
    ],
  },
];

async function main(): Promise<void> {
  if (env.isProduction) {
    throw new Error('Refusing to seed a production database.');
  }

  const reset = process.argv.includes('--reset');
  await connectDatabase();

  if (reset) {
    await Promise.all([Booking.deleteMany({}), ProviderProfile.deleteMany({}), User.deleteMany({})]);
    console.log('Cleared users, provider profiles, and bookings.');
  }

  const passwordHash = await bcrypt.hash(PASSWORD, env.BCRYPT_ROUNDS);

  const customer = await User.findOneAndUpdate(
    { email: 'customer@zeroclash.dev' },
    { $set: { name: 'Riya Sharma', role: 'customer', passwordHash } },
    { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true },
  );

  const providerProfiles = [];
  for (const seed of providerSeeds) {
    const user = await User.findOneAndUpdate(
      { email: seed.email },
      { $set: { name: seed.name, role: 'provider', passwordHash } },
      { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true },
    );

    const profile = await ProviderProfile.findOneAndUpdate(
      { userId: user._id },
      {
        $set: {
          specialty: seed.specialty,
          bio: seed.bio,
          timezone: seed.timezone,
          slotDurationMinutes: seed.slotDurationMinutes,
          bufferMinutes: seed.bufferMinutes,
          minNoticeMinutes: seed.minNoticeMinutes,
          weeklyAvailability: seed.windows,
        },
      },
      { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true },
    );

    providerProfiles.push({ seed, user, profile });
  }

  const existingUpcoming = await Booking.countDocuments({
    customerId: customer._id,
    status: 'confirmed',
    startsAt: { $gt: new Date() },
  });

  if (existingUpcoming === 0) {
    const now = new Date();
    const to = new Date(now.getTime() + 10 * 24 * 60 * 60 * 1000);
    let firstStartsAt: Date | null = null;

    for (const { profile } of providerProfiles.slice(0, 2)) {
      const occupied = await Booking.find({
        providerId: profile._id,
        status: 'confirmed',
        startsAt: { $gte: now, $lt: to },
      })
        .select('startsAt')
        .lean();

      const slots = generateSlots(
        {
          timezone: profile.timezone,
          slotDurationMinutes: profile.slotDurationMinutes,
          bufferMinutes: profile.bufferMinutes,
          minNoticeMinutes: profile.minNoticeMinutes,
          weeklyAvailability: profile.weeklyAvailability,
        },
        now,
        to,
        now,
        occupied.map((booking) => booking.startsAt.getTime()),
      );

      const slot: SlotCandidate | undefined = firstStartsAt
        ? slots.find((candidate) => candidate.startsAt.getTime() !== firstStartsAt?.getTime())
        : slots[0];

      if (!slot) continue;
      firstStartsAt ??= slot.startsAt;

      await Booking.create({
        customerId: customer._id,
        providerId: profile._id,
        startsAt: slot.startsAt,
        endsAt: slot.endsAt,
        status: 'confirmed',
        providerTimezone: profile.timezone,
      });
    }

    const leadProfile = providerProfiles[0]?.profile;
    if (leadProfile) {
      const pastStart = new Date(now.getTime() - 4 * 24 * 60 * 60 * 1000);
      pastStart.setUTCHours(10, 0, 0, 0);
      const pastEnd = new Date(pastStart.getTime() + leadProfile.slotDurationMinutes * 60_000);
      await Booking.create({
        customerId: customer._id,
        providerId: leadProfile._id,
        startsAt: pastStart,
        endsAt: pastEnd,
        status: 'completed',
        providerTimezone: leadProfile.timezone,
        completedAt: pastEnd,
      });
    }
  }

  console.log('\nZeroClash demo data is ready.');
  console.log('Sign in with any of these accounts (password: Password123!):');
  console.log('  Customer:  customer@zeroclash.dev');
  for (const seed of providerSeeds) {
    console.log(`  Provider:  ${seed.email} (${seed.name})`);
  }
  console.log('\nRun with --reset to clear and recreate demo data.');
}

main()
  .catch((error: unknown) => {
    console.error('Seed failed:', error);
    process.exitCode = 1;
  })
  .finally(() => {
    void disconnectDatabase();
  });
