const FALLBACK_TIMEZONES = [
  'UTC',
  'Africa/Johannesburg',
  'Africa/Lagos',
  'Africa/Nairobi',
  'America/Chicago',
  'America/Denver',
  'America/Los_Angeles',
  'America/New_York',
  'America/Sao_Paulo',
  'America/Toronto',
  'Asia/Dubai',
  'Asia/Kolkata',
  'Asia/Singapore',
  'Asia/Tokyo',
  'Australia/Sydney',
  'Europe/Berlin',
  'Europe/London',
  'Europe/Madrid',
  'Europe/Paris',
];

let cachedOptions: string[] | null = null;

/**
 * Returns the IANA timezones available in this browser. Modern browsers expose
 * the full list through Intl.supportedValuesOf; older ones get a curated set.
 */
export function getTimezoneOptions(extra?: string): string[] {
  if (!cachedOptions) {
    let zones: string[] = [];
    try {
      const supported = (
        Intl as unknown as { supportedValuesOf?: (key: string) => string[] }
      ).supportedValuesOf?.('timeZone');
      if (Array.isArray(supported) && supported.length > 0) {
        zones = supported.filter((zone) => zone !== 'Etc/UTC' && zone !== 'Etc/GMT');
      }
    } catch {
      zones = [];
    }

    if (zones.length === 0) zones = [...FALLBACK_TIMEZONES];
    if (!zones.includes('UTC')) zones = ['UTC', ...zones];
    cachedOptions = zones;
  }

  if (extra && !cachedOptions.includes(extra)) {
    return [extra, ...cachedOptions];
  }
  return cachedOptions;
}
