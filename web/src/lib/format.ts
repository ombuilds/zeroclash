export const DAY_NAMES = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
] as const;

export const DAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

const MONTH_SHORT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

const MONTH_LONG = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;

interface ZonedParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
}

const partsFormatters = new Map<string, Intl.DateTimeFormat>();

function getPartsFormatter(timezone: string): Intl.DateTimeFormat {
  let formatter = partsFormatters.get(timezone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-US', {
      timeZone: timezone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    });
    partsFormatters.set(timezone, formatter);
  }
  return formatter;
}

function getZonedParts(input: Date, timezone: string): ZonedParts {
  const parts = getPartsFormatter(timezone).formatToParts(input);
  const read = (type: Intl.DateTimeFormatPartTypes): number => {
    const value = parts.find((part) => part.type === type)?.value ?? '0';
    return Number.parseInt(value, 10);
  };

  return {
    year: read('year'),
    month: read('month'),
    day: read('day'),
    hour: read('hour') % 24,
    minute: read('minute'),
  };
}

function clock12(hour24: number, minute: number): string {
  const suffix = hour24 >= 12 ? 'pm' : 'am';
  const hour12 = hour24 % 12 === 0 ? 12 : hour24 % 12;
  return `${hour12}:${String(minute).padStart(2, '0')} ${suffix}`;
}

/** Formats a "HH:mm" string from the API as "10:30 am". */
export function formatTime(hhmm: string): string {
  const [hour, minute] = hhmm.split(':').map((part) => Number.parseInt(part, 10));
  if (!Number.isFinite(hour) || !Number.isFinite(minute)) return hhmm;
  if (hour >= 24) return 'midnight';
  return clock12(hour, minute);
}

/** Formats minutes from local midnight as a friendly clock time. */
export function formatMinutes(minutes: number): string {
  if (minutes >= 24 * 60) return 'midnight';
  return clock12(Math.floor(minutes / 60), minutes % 60);
}

export function minutesToTimeInput(minutes: number): string {
  const clamped = Math.max(0, Math.min(minutes, 24 * 60));
  const hours = Math.floor(clamped / 60);
  const mins = clamped % 60;
  return `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}`;
}

export function timeInputToMinutes(value: string): number | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec(value);
  if (!match) return null;
  const hours = Number.parseInt(match[1] ?? '', 10);
  const mins = Number.parseInt(match[2] ?? '', 10);
  if (!Number.isFinite(hours) || !Number.isFinite(mins)) return null;
  if (hours === 24 && mins === 0) return 1440;
  if (hours > 23 || mins > 59) return null;
  return hours * 60 + mins;
}

/** Returns "UTC+05:30", "UTC-04:00", or "UTC". */
export function formatZoneOffset(timezone: string, date: Date = new Date()): string {
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: timezone,
      timeZoneName: 'shortOffset',
    }).formatToParts(date);
    const raw = parts.find((part) => part.type === 'timeZoneName')?.value ?? 'GMT';
    if (raw === 'GMT' || raw === 'UTC') return 'UTC';

    const match = /GMT([+-])(\d{1,2})(?::(\d{2}))?/.exec(raw);
    if (!match) return raw.replace('GMT', 'UTC');
    const sign = match[1] ?? '+';
    const hours = (match[2] ?? '0').padStart(2, '0');
    const mins = match[3] ?? '00';
    return `UTC${sign}${hours}:${mins}`;
  } catch {
    return 'UTC';
  }
}

/** "Asia/Kolkata · UTC+05:30" */
export function formatZoneDisplay(timezone: string, date: Date = new Date()): string {
  return `${timezone} · ${formatZoneOffset(timezone, date)}`;
}

export function formatDuration(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (rest === 0) return `${hours} hr`;
  return `${hours} hr ${rest} min`;
}

export function formatNotice(minutes: number): string {
  if (minutes <= 0) return 'No minimum notice';
  if (minutes < 60) return `${minutes} min notice`;
  if (minutes < 24 * 60 && minutes % 60 === 0) {
    const hours = minutes / 60;
    return `${hours} hr notice`;
  }
  if (minutes >= 24 * 60 && minutes % (24 * 60) === 0) {
    const days = minutes / (24 * 60);
    return `${days} day${days === 1 ? '' : 's'} notice`;
  }
  return `${formatDuration(minutes)} notice`;
}

export interface DayParts {
  weekdayShort: string;
  weekdayLong: string;
  dayNumber: string;
  monthShort: string;
  monthLong: string;
  full: string;
  compact: string;
}

/** Formats a provider-local "YYYY-MM-DD" date key without any timezone shift. */
export function dayParts(dateKey: string): DayParts {
  const [year, month, day] = dateKey.split('-').map((part) => Number.parseInt(part, 10));
  const safeYear = Number.isFinite(year) ? (year as number) : 2026;
  const safeMonth = Number.isFinite(month) ? (month as number) : 1;
  const safeDay = Number.isFinite(day) ? (day as number) : 1;
  const weekdayIndex = new Date(Date.UTC(safeYear, safeMonth - 1, safeDay, 12)).getUTCDay();
  const weekdayLong = DAY_NAMES[weekdayIndex] ?? 'Day';
  const weekdayShort = DAY_SHORT[weekdayIndex] ?? 'Day';
  const monthLong = MONTH_LONG[safeMonth - 1] ?? '';
  const monthShort = MONTH_SHORT[safeMonth - 1] ?? '';

  return {
    weekdayShort,
    weekdayLong,
    dayNumber: String(safeDay).padStart(2, '0'),
    monthShort,
    monthLong,
    full: `${weekdayLong}, ${monthLong} ${safeDay}`,
    compact: `${weekdayShort}, ${monthShort} ${safeDay}`,
  };
}

export interface ZonedMoment {
  dateKey: string;
  weekdayShort: string;
  weekdayLong: string;
  dayNumber: string;
  monthShort: string;
  monthLong: string;
  dateShort: string;
  dateLong: string;
  time: string;
  hour24: number;
  minute: number;
}

/** Formats an instant as it reads on the wall clock in the given timezone. */
export function formatMoment(iso: string, timezone: string): ZonedMoment {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return {
      dateKey: '',
      weekdayShort: '',
      weekdayLong: '',
      dayNumber: '',
      monthShort: '',
      monthLong: '',
      dateShort: '',
      dateLong: '',
      time: '',
      hour24: 0,
      minute: 0,
    };
  }

  const parts = getZonedParts(date, timezone);
  const dateKey = `${parts.year}-${String(parts.month).padStart(2, '0')}-${String(parts.day).padStart(2, '0')}`;
  const day = dayParts(dateKey);

  return {
    dateKey,
    weekdayShort: day.weekdayShort,
    weekdayLong: day.weekdayLong,
    dayNumber: day.dayNumber,
    monthShort: day.monthShort,
    monthLong: day.monthLong,
    dateShort: `${day.monthShort} ${parts.day}`,
    dateLong: `${day.weekdayLong}, ${day.monthLong} ${parts.day}, ${parts.year}`,
    time: clock12(parts.hour, parts.minute),
    hour24: parts.hour,
    minute: parts.minute,
  };
}

export interface FormattedRange {
  start: ZonedMoment;
  end: ZonedMoment;
  dateKey: string;
  dateShort: string;
  dateLong: string;
  weekdayShort: string;
  weekdayLong: string;
  dayNumber: string;
  monthShort: string;
  monthLong: string;
  timeRange: string;
  startTime: string;
  endTime: string;
}

/** Formats a start/end pair entirely in the provider's timezone. */
export function formatRange(
  startsAtIso: string,
  endsAtIso: string,
  timezone: string,
): FormattedRange {
  const start = formatMoment(startsAtIso, timezone);
  const end = formatMoment(endsAtIso, timezone);

  const sameDay = start.dateKey === end.dateKey;
  let timeRange = `${start.time} – ${end.time}`;
  if (!sameDay) {
    timeRange = `${start.time} – ${end.dateShort}, ${end.time}`;
  }

  return {
    start,
    end,
    dateKey: start.dateKey,
    dateShort: start.dateShort,
    dateLong: start.dateLong,
    weekdayShort: start.weekdayShort,
    weekdayLong: start.weekdayLong,
    dayNumber: start.dayNumber,
    monthShort: start.monthShort,
    monthLong: start.monthLong,
    timeRange,
    startTime: start.time,
    endTime: end.time,
  };
}

export function formatDateOnly(iso: string, timezone: string): string {
  return formatMoment(iso, timezone).dateLong;
}

/** "Meera Iyer" → "MI"; "Dr. Meera Iyer" → "MI"; "Riya" → "R". */
export function initials(name: string): string {
  const titles = new Set(['dr', 'dr.', 'mr', 'mr.', 'ms', 'ms.', 'mrs', 'mrs.', 'prof', 'prof.']);
  const words = name
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .filter((word) => !titles.has(word.toLowerCase()));

  if (words.length === 0) return name.trim().slice(0, 1).toUpperCase() || '?';
  if (words.length === 1) return (words[0] ?? '?').slice(0, 2).toUpperCase();
  return `${(words[0] ?? '').slice(0, 1)}${(words[words.length - 1] ?? '').slice(0, 1)}`.toUpperCase();
}

export function bookingRef(id: string): string {
  return `ZC-${id.slice(-6).toUpperCase()}`;
}

export function firstName(name: string): string {
  const titles = new Set(['dr', 'dr.', 'mr', 'mr.', 'ms', 'ms.', 'mrs', 'mrs.', 'prof', 'prof.']);
  const words = name.trim().split(/\s+/).filter(Boolean);
  const firstReal = words.find((word) => !titles.has(word.toLowerCase()));
  return firstReal ?? words[0] ?? name;
}

/** Only allows same-site relative redirects such as "/providers/abc?slot=...". */
export function safeNextPath(next: string | null | undefined): string | null {
  if (!next) return null;
  if (!next.startsWith('/') || next.startsWith('//') || next.startsWith('/\\')) return null;
  return next;
}

export function roleHome(role: 'customer' | 'provider'): string {
  return role === 'provider' ? '/provider' : '/appointments';
}

/** The provider-local date key for an instant, used to pre-select a day tab. */
export function dateKeyInZone(iso: string, timezone: string): string {
  return formatMoment(iso, timezone).dateKey;
}
