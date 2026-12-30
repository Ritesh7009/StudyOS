/**
 * Centralized calendar-date utility.
 * Keeps date-only strings (YYYY-MM-DD) distinct from absolute timestamps,
 * honoring a learner's configured IANA timezone when provided and valid,
 * with a browser-local fallback when unset or unsupported.
 */

export function isValidTimeZone(zone: string | null | undefined): zone is string {
  if (!zone || typeof zone !== "string") return false;
  try {
    new Intl.DateTimeFormat("en-CA", { timeZone: zone });
    return true;
  } catch {
    return false;
  }
}

export function browserTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  } catch {
    return "UTC";
  }
}

let configuredZone: string | undefined;
export function setStudyZone(zone?: string) {
  configuredZone = isValidTimeZone(zone) ? zone : undefined;
}

export function formatCalendarDate(
  date: Date = new Date(),
  timeZone?: string | null,
): string {
  const safeZone = isValidTimeZone(timeZone) ? timeZone : configuredZone;
  if (safeZone) {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone: safeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(date);
    const y = parts.find((p) => p.type === "year")?.value;
    const m = parts.find((p) => p.type === "month")?.value;
    const d = parts.find((p) => p.type === "day")?.value;
    if (y && m && d) return `${y}-${m}-${d}`;
  }
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 10);
}

export function studyToday(
  timeZone?: string | null,
  now: Date = new Date(),
): string {
  return formatCalendarDate(now, timeZone);
}

export function studyHour(
  timeZone?: string | null,
  now: Date = new Date(),
): number {
  const safeZone = isValidTimeZone(timeZone) ? timeZone : configuredZone;
  if (safeZone) {
    try {
      const part = new Intl.DateTimeFormat("en-US", {
        timeZone: safeZone,
        hour: "2-digit",
        hourCycle: "h23",
      })
        .formatToParts(now)
        .find((p) => p.type === "hour")?.value;
      const parsed = Number(part);
      if (Number.isInteger(parsed) && parsed >= 0 && parsed <= 23) return parsed;
    } catch {
      // fall through to local hour
    }
  }
  return now.getHours();
}

export function shiftCalendarDate(isoDate: string, deltaDays: number): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!m) return isoDate;
  const base = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return new Date(base + deltaDays * 86_400_000).toISOString().slice(0, 10);
}

export function calendarDates(
  count: number,
  start?: string | Date,
  timeZone?: string | null,
): string[] {
  const origin =
    typeof start === "string"
      ? start
      : start instanceof Date
        ? formatCalendarDate(start, timeZone)
        : studyToday(timeZone);
  return Array.from({ length: count }, (_, i) => shiftCalendarDate(origin, i));
}

export function formatDisplayDate(
  isoDate?: string | null,
  timeZone?: string | null,
  options: Intl.DateTimeFormatOptions = {
    weekday: "long",
    month: "long",
    day: "numeric",
  },
): string {
  if (isoDate && /^\d{4}-\d{2}-\d{2}$/.test(isoDate)) {
    const [y, m, d] = isoDate.split("-").map(Number);
    return new Date(Date.UTC(y, m - 1, d, 12, 0, 0)).toLocaleDateString(
      undefined,
      { ...options, timeZone: "UTC" },
    );
  }
  const safeZone = isValidTimeZone(timeZone) ? timeZone : configuredZone;
  return new Date().toLocaleDateString(undefined, {
    ...options,
    ...(safeZone ? { timeZone: safeZone } : {}),
  });
}
