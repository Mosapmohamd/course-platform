export const CAIRO_TIME_ZONE = "Africa/Cairo";

const LOCAL_DATETIME_RE =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/;

const cairoPartsFormatter = new Intl.DateTimeFormat("en-US", {
  timeZone: CAIRO_TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});

const cairoArabicFormatter = new Intl.DateTimeFormat("ar-EG", {
  timeZone: CAIRO_TIME_ZONE,
  weekday: "long",
  day: "numeric",
  month: "long",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
  numberingSystem: "latn",
});

function getCairoParts(date: Date) {
  const parts = cairoPartsFormatter.formatToParts(date);
  const map: Record<string, string> = {};
  for (const part of parts) {
    if (part.type !== "literal") {
      map[part.type] = part.value;
    }
  }
  const hour = map.hour === "24" ? "00" : map.hour;
  return {
    year: map.year,
    month: map.month,
    day: map.day,
    hour,
    minute: map.minute,
    second: map.second,
  };
}

function getCairoOffsetMs(utcMs: number): number {
  const parts = getCairoParts(new Date(utcMs));
  const asUtc = Date.UTC(
    Number(parts.year),
    Number(parts.month) - 1,
    Number(parts.day),
    Number(parts.hour),
    Number(parts.minute),
    Number(parts.second)
  );
  return asUtc - utcMs;
}

/**
 * Converts a Cairo local datetime string (e.g. '2026-12-27T19:00') to a UTC ISO string.
 * Uses Africa/Cairo via Intl without relying on fixed offsets or host timezone.
 */
export function cairoToUtc(local: string): string {
  const match = LOCAL_DATETIME_RE.exec(local.trim());
  if (!match) {
    throw new Error(`Invalid Cairo local datetime: ${local}`);
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const second = match[6] ? Number(match[6]) : 0;

  if (
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > 31 ||
    hour > 23 ||
    minute > 59 ||
    second > 59
  ) {
    throw new Error(`Out-of-range Cairo local datetime: ${local}`);
  }

  const wallAsUtc = Date.UTC(year, month - 1, day, hour, minute, second);
  const check = new Date(wallAsUtc);
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() + 1 !== month ||
    check.getUTCDate() !== day
  ) {
    throw new Error(`Impossible calendar date: ${local}`);
  }

  const offset1 = getCairoOffsetMs(wallAsUtc);
  let utcMs = wallAsUtc - offset1;
  const offset2 = getCairoOffsetMs(utcMs);
  if (offset2 !== offset1) {
    utcMs = wallAsUtc - offset2;
  }

  return new Date(utcMs).toISOString();
}

/**
 * Converts a UTC ISO timestamp to 'YYYY-MM-DDTHH:mm' in Africa/Cairo
 * for populating datetime-local inputs.
 */
export function utcToCairoLocal(utc: string): string {
  const date = new Date(utc);
  if (Number.isNaN(date.getTime())) {
    throw new Error(`Invalid UTC timestamp: ${utc}`);
  }
  const parts = getCairoParts(date);
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
}

/**
 * Formats a UTC ISO timestamp in Arabic (day, date, and 24-hour time in Africa/Cairo).
 */
export function formatCairo(utc: string): string {
  const date = new Date(utc);
  if (Number.isNaN(date.getTime())) {
    throw new Error(`Invalid UTC timestamp: ${utc}`);
  }
  return cairoArabicFormatter.format(date);
}

const cairoDayFormatter = new Intl.DateTimeFormat("ar-EG", {
  timeZone: CAIRO_TIME_ZONE,
  weekday: "long",
  day: "numeric",
  month: "long",
  numberingSystem: "latn",
});

const cairoClockFormatter = new Intl.DateTimeFormat("ar-EG", {
  timeZone: CAIRO_TIME_ZONE,
  hour: "numeric",
  minute: "2-digit",
  hourCycle: "h12",
  numberingSystem: "latn",
});

/** Day and date without the time, in Cairo. */
export function formatCairoDay(utc: string): string {
  return cairoDayFormatter.format(new Date(utc));
}

/** The time of day in Cairo, 12-hour. */
export function formatCairoClock(utc: string): string {
  return cairoClockFormatter.format(new Date(utc));
}
