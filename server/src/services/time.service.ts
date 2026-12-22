import { DateTime, IANAZone } from 'luxon';

export function isValidTimezone(timezone: string): boolean {
  try {
    return IANAZone.isValidZone(timezone);
  } catch {
    return false;
  }
}

export function formatMinutes(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;
  return `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}`;
}

export interface FormattedMoment {
  date: string;
  dateShort: string;
  time: string;
  zoneLabel: string;
}

export function formatMoment(date: Date, timezone: string): FormattedMoment {
  const dt = DateTime.fromJSDate(date, { zone: timezone });
  return {
    date: dt.toFormat('ccc, d LLL yyyy'),
    dateShort: dt.toFormat('ccc d LLL'),
    time: dt.toFormat('HH:mm'),
    zoneLabel: `${timezone} (UTC${dt.toFormat('ZZ')})`,
  };
}

export function formatTimeRange(
  start: Date,
  end: Date,
  timezone: string,
): { date: string; dateShort: string; time: string; zoneLabel: string } {
  const startMoment = formatMoment(start, timezone);
  const endTime = DateTime.fromJSDate(end, { zone: timezone }).toFormat('HH:mm');

  return {
    date: startMoment.date,
    dateShort: startMoment.dateShort,
    time: `${startMoment.time}–${endTime}`,
    zoneLabel: startMoment.zoneLabel,
  };
}

export function addMinutes(date: Date, minutes: number): Date {
  return new Date(date.getTime() + minutes * 60_000);
}
