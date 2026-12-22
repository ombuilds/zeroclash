import {
  findOfferedSlot,
  generateSlots,
  type SlotSettings,
} from '../../src/services/slots.service';

function settings(overrides: Partial<SlotSettings> = {}): SlotSettings {
  return {
    timezone: 'UTC',
    slotDurationMinutes: 30,
    bufferMinutes: 0,
    minNoticeMinutes: 0,
    weeklyAvailability: [{ dayOfWeek: 1, startMinute: 9 * 60, endMinute: 11 * 60 }],
    ...overrides,
  };
}

const beforeDay = new Date('2026-06-14T00:00:00.000Z');
const june15Start = new Date('2026-06-15T00:00:00.000Z');
const june16Start = new Date('2026-06-16T00:00:00.000Z');

describe('generateSlots', () => {
  it('generates aligned slots inside a window', () => {
    const slots = generateSlots(settings(), june15Start, june16Start, beforeDay);

    expect(slots.map((slot) => slot.localTime)).toEqual(['09:00', '09:30', '10:00', '10:30']);
    expect(slots[0]?.startsAt.toISOString()).toBe('2026-06-15T09:00:00.000Z');
    expect(slots[0]?.endsAt.toISOString()).toBe('2026-06-15T09:30:00.000Z');
    expect(slots[0]?.endTime).toBe('09:30');
    expect(slots.every((slot) => slot.localDate === '2026-06-15')).toBe(true);
  });

  it('steps by duration plus buffer and keeps the last appointment inside the window', () => {
    const slots = generateSlots(
      settings({
        slotDurationMinutes: 30,
        bufferMinutes: 15,
        weeklyAvailability: [{ dayOfWeek: 1, startMinute: 9 * 60, endMinute: 12 * 60 }],
      }),
      june15Start,
      june16Start,
      beforeDay,
    );

    expect(slots.map((slot) => slot.localTime)).toEqual(['09:00', '09:45', '10:30', '11:15']);
    for (let i = 1; i < slots.length; i += 1) {
      const previous = slots[i - 1]!;
      const current = slots[i]!;
      expect(current.startsAt.getTime() - previous.endsAt.getTime()).toBeGreaterThanOrEqual(15 * 60_000);
    }
  });

  it('anchors the grid to local midnight rather than the window start', () => {
    const slots = generateSlots(
      settings({
        weeklyAvailability: [{ dayOfWeek: 1, startMinute: 9 * 60 + 10, endMinute: 10 * 60 + 30 }],
      }),
      june15Start,
      june16Start,
      beforeDay,
    );

    expect(slots.map((slot) => slot.localTime)).toEqual(['09:30', '10:00']);
  });

  it('excludes occupied slots and anything inside the minimum notice period', () => {
    const now = new Date('2026-06-15T08:45:00.000Z');
    const occupied = [new Date('2026-06-15T10:00:00.000Z').getTime()];

    const slots = generateSlots(
      settings({ minNoticeMinutes: 60 }),
      june15Start,
      june16Start,
      now,
      occupied,
    );

    expect(slots.map((slot) => slot.localTime)).toEqual(['10:30']);
  });

  it('converts local times in a non-UTC timezone', () => {
    const slots = generateSlots(
      settings({
        timezone: 'Asia/Kolkata',
        weeklyAvailability: [{ dayOfWeek: 1, startMinute: 9 * 60, endMinute: 10 * 60 }],
      }),
      june15Start,
      june16Start,
      beforeDay,
    );

    expect(slots.map((slot) => slot.localTime)).toEqual(['09:00', '09:30']);
    expect(slots[0]?.startsAt.toISOString()).toBe('2026-06-15T03:30:00.000Z');
    expect(slots[1]?.startsAt.toISOString()).toBe('2026-06-15T04:00:00.000Z');
  });

  it('skips nonexistent local times on the spring-forward DST day', () => {
    const rangeStart = new Date('2026-03-08T00:00:00.000Z');
    const rangeEnd = new Date('2026-03-09T12:00:00.000Z');
    const slots = generateSlots(
      settings({
        timezone: 'America/New_York',
        weeklyAvailability: [{ dayOfWeek: 0, startMinute: 60, endMinute: 240 }],
      }),
      rangeStart,
      rangeEnd,
      new Date('2026-03-07T00:00:00.000Z'),
    );

    expect(slots.map((slot) => slot.localTime)).toEqual(['01:00', '01:30', '03:00', '03:30']);
    expect(slots.map((slot) => slot.startsAt.toISOString())).toEqual([
      '2026-03-08T06:00:00.000Z',
      '2026-03-08T06:30:00.000Z',
      '2026-03-08T07:00:00.000Z',
      '2026-03-08T07:30:00.000Z',
    ]);
  });

  it('produces unique, ordered slots across the fall-back DST day', () => {
    const rangeStart = new Date('2026-11-01T00:00:00.000Z');
    const rangeEnd = new Date('2026-11-02T12:00:00.000Z');
    const slots = generateSlots(
      settings({
        timezone: 'America/New_York',
        weeklyAvailability: [{ dayOfWeek: 0, startMinute: 0, endMinute: 180 }],
      }),
      rangeStart,
      rangeEnd,
      new Date('2026-10-31T00:00:00.000Z'),
    );

    expect(slots.map((slot) => slot.localTime)).toEqual([
      '00:00',
      '00:30',
      '01:00',
      '01:30',
      '02:00',
      '02:30',
    ]);
    expect(new Set(slots.map((slot) => slot.startsAt.getTime())).size).toBe(slots.length);
    const twoAm = slots.find((slot) => slot.localTime === '02:00');
    expect(twoAm?.startsAt.toISOString()).toBe('2026-11-01T07:00:00.000Z');
    for (let i = 1; i < slots.length; i += 1) {
      expect(slots[i]!.startsAt.getTime()).toBeGreaterThan(slots[i - 1]!.startsAt.getTime());
    }
  });

  it('supports windows that end at local midnight', () => {
    const slots = generateSlots(
      settings({
        weeklyAvailability: [{ dayOfWeek: 1, startMinute: 23 * 60, endMinute: 24 * 60 }],
      }),
      new Date('2026-06-15T22:30:00.000Z'),
      new Date('2026-06-16T00:30:00.000Z'),
      beforeDay,
    );

    expect(slots.map((slot) => slot.startsAt.toISOString())).toEqual([
      '2026-06-15T23:00:00.000Z',
      '2026-06-15T23:30:00.000Z',
    ]);
    expect(slots[1]?.endTime).toBe('00:00');
  });

  it('returns no slots for an invalid timezone or an inverted range', () => {
    expect(
      generateSlots(settings({ timezone: 'Not/AZone' }), june15Start, june16Start, beforeDay),
    ).toEqual([]);
    expect(generateSlots(settings(), june16Start, june15Start, beforeDay)).toEqual([]);
  });
});

describe('findOfferedSlot', () => {
  it('finds an exact offered slot', () => {
    const found = findOfferedSlot(
      settings(),
      new Date('2026-06-15T09:30:00.000Z'),
      beforeDay,
    );
    expect(found?.localTime).toBe('09:30');
  });

  it('rejects off-grid times, times inside notice, and past times', () => {
    const now = new Date('2026-06-15T08:45:00.000Z');
    expect(findOfferedSlot(settings(), new Date('2026-06-15T09:15:00.000Z'), beforeDay)).toBeNull();
    expect(findOfferedSlot(settings({ minNoticeMinutes: 60 }), new Date('2026-06-15T09:00:00.000Z'), now)).toBeNull();
    expect(findOfferedSlot(settings(), new Date('2026-06-14T10:00:00.000Z'), now)).toBeNull();
  });
});
