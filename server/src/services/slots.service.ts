import { DateTime } from 'luxon';
import { formatMinutes, isValidTimezone } from './time.service';

export interface AvailabilityWindow {
  dayOfWeek: number;
  startMinute: number;
  endMinute: number;
}

export interface SlotSettings {
  timezone: string;
  slotDurationMinutes: number;
  bufferMinutes: number;
  minNoticeMinutes: number;
  weeklyAvailability: AvailabilityWindow[];
}

export interface SlotCandidate {
  startsAt: Date;
  endsAt: Date;
  localDate: string;
  localTime: string;
  endTime: string;
}

/**
 * Generates bookable slots on a grid anchored to each local day.
 *
 * Grid offsets are multiples of (duration + buffer) from local midnight, so
 * every slot generated for a provider with the same settings is either
 * identical or non-overlapping. That invariant lets a unique index on
 * (providerId, startsAt) rule out double-booking entirely.
 */
export function generateSlots(
  settings: SlotSettings,
  rangeStart: Date,
  rangeEnd: Date,
  now: Date,
  occupiedStarts: Iterable<number> = [],
): SlotCandidate[] {
  const rangeStartMs = rangeStart.getTime();
  const rangeEndMs = rangeEnd.getTime();

  if (
    !Number.isFinite(rangeStartMs) ||
    !Number.isFinite(rangeEndMs) ||
    rangeEndMs <= rangeStartMs ||
    !isValidTimezone(settings.timezone)
  ) {
    return [];
  }

  const duration = settings.slotDurationMinutes;
  const step = duration + settings.bufferMinutes;
  if (!Number.isInteger(duration) || !Number.isInteger(step) || duration <= 0 || step <= 0) {
    return [];
  }

  const zone = settings.timezone;
  const occupied = new Set(occupiedStarts);
  const minStartMs = now.getTime() + settings.minNoticeMinutes * 60_000;

  const windowsByDay = new Map<number, AvailabilityWindow[]>();
  for (const window of settings.weeklyAvailability) {
    const list = windowsByDay.get(window.dayOfWeek) ?? [];
    list.push(window);
    windowsByDay.set(window.dayOfWeek, list);
  }

  const byStart = new Map<number, SlotCandidate>();
  const seenDates = new Set<string>();

  let cursor = DateTime.fromJSDate(rangeStart, { zone }).startOf('day').minus({ days: 1 });
  const endCursor = DateTime.fromJSDate(rangeEnd, { zone }).endOf('day').plus({ days: 1 });

  // The loop is bounded as a guard against unusual zone transitions.
  for (let guard = 0; guard < 400 && cursor.toMillis() <= endCursor.toMillis(); guard += 1) {
    const dateKey = cursor.toFormat('yyyy-MM-dd');
    cursor = cursor.plus({ days: 1 });

    if (seenDates.has(dateKey)) continue;
    seenDates.add(dateKey);

    const dayStart = DateTime.fromISO(dateKey, { zone }).startOf('day');
    if (!dayStart.isValid || dayStart.toFormat('yyyy-MM-dd') !== dateKey) continue;

    // Luxon weekday: Monday=1 … Sunday=7. Availability uses JavaScript's 0=Sunday.
    const dayOfWeek = dayStart.weekday % 7;
    const windows = windowsByDay.get(dayOfWeek);
    if (!windows?.length) continue;

    for (const window of windows) {
      const firstIndex = Math.ceil(window.startMinute / step);

      for (
        let offset = firstIndex * step;
        offset + duration <= window.endMinute;
        offset += step
      ) {
        const localTime = formatMinutes(offset);
        const localStart = dayStart.set({
          hour: Math.floor(offset / 60),
          minute: offset % 60,
          second: 0,
          millisecond: 0,
        });

        // Skip local wall-clock times that do not exist because of a DST jump.
        if (!localStart.isValid || localStart.toFormat('HH:mm') !== localTime) continue;

        const startsAt = localStart.toUTC().toJSDate();
        const startMs = startsAt.getTime();

        if (startMs < rangeStartMs || startMs >= rangeEndMs) continue;
        if (startMs < minStartMs) continue;
        if (occupied.has(startMs)) continue;

        const ends = localStart.toUTC().plus({ minutes: duration });

        byStart.set(startMs, {
          startsAt,
          endsAt: ends.toJSDate(),
          localDate: dateKey,
          localTime,
          endTime: ends.setZone(zone).toFormat('HH:mm'),
        });
      }
    }
  }

  return [...byStart.values()].sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
}

/**
 * Returns the offered slot at exactly `startsAt`, or null when that instant is
 * not on the provider's grid, outside their hours, or too soon.
 */
export function findOfferedSlot(
  settings: SlotSettings,
  startsAt: Date,
  now: Date,
): SlotCandidate | null {
  if (!Number.isFinite(startsAt.getTime())) return null;

  const candidates = generateSlots(
    settings,
    new Date(startsAt.getTime() - 1),
    new Date(startsAt.getTime() + 1),
    now,
  );

  return candidates.find((slot) => slot.startsAt.getTime() === startsAt.getTime()) ?? null;
}
