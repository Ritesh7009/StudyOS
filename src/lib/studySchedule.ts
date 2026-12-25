/** Calendar primitives for dated study blocks. All dates are local civil dates. */
export type Timing = {
  date: string | null;
  startMinute?: number | null;
  timeZone?: string | null;
  minutes: number;
  reminderMinutes?: number | null;
};

export function parseDate(value: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error("Enter a valid date.");
  const d = new Date(value + "T00:00:00Z");
  if (!Number.isFinite(+d) || d.toISOString().slice(0, 10) !== value)
    throw new Error("Enter a valid date.");
  return value;
}

export function parseClock(value: string): number {
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(value)) throw new Error("Choose a valid start time.");
  return Number(value.slice(0, 2)) * 60 + Number(value.slice(3));
}

export function formatClock(minute: number): string {
  return String(Math.floor(minute / 60)).padStart(2, "0") + ":" + String(minute % 60).padStart(2, "0");
}

export function deviceZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
}

function zonedParts(ms: number, zone: string): number {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
  }).formatToParts(new Date(ms));
  const part = (type: string) => Number(parts.find(p => p.type === type)?.value);
  return Date.UTC(part("year"), part("month") - 1, part("day"), part("hour"), part("minute"), part("second"));
}

/** Resolve civil time without relying on the device timezone.
 * Nonexistent DST times are rejected; ambiguous times choose the earlier instant. */
export function instant(date: string, minute: number, zone: string): number {
  const civil = Date.parse(parseDate(date) + "T00:00:00Z") + minute * 60000;
  const offsets = new Set<number>();
  for (const hr of [-36, -12, 0, 12, 36]) {
    const sample = civil + hr * 3600000;
    offsets.add(zonedParts(sample, zone) - sample);
  }
  const matching = [...offsets].map(o => civil - o).filter(t => zonedParts(t, zone) === civil).sort((a, b) => a - b);
  if (!matching.length) throw new Error("This time does not exist in the selected timezone (clock change). Choose another time.");
  return matching[0];
}

export function validateTiming(input: Timing): Timing {
  const date = input.date ? parseDate(input.date) : null;
  const minutes = input.minutes;
  if (!Number.isInteger(minutes) || minutes < 0 || minutes > 1440)
    throw new Error("Enter whole study minutes between 0 and 1440.");
  if (input.startMinute == null) return { date, minutes, startMinute: null, timeZone: null, reminderMinutes: null };
  const startMinute = input.startMinute;
  const zone = input.timeZone;
  if (!date || !Number.isInteger(startMinute) || startMinute < 0 || startMinute >= 1440 ||
      minutes <= 0 || startMinute + minutes > 1440)
    throw new Error("Timed sessions need a date and must fit within one calendar day.");
  if (!zone || zone.length > 64) throw new Error("Choose a valid timezone.");
  try { new Intl.DateTimeFormat("en-GB", { timeZone: zone }); }
  catch { throw new Error("Choose a valid IANA timezone, such as Asia/Kolkata."); }
  const start = instant(date, startMinute, zone);
  const end = instant(date, startMinute + minutes, zone);
  if (end - start !== minutes * 60000)
    throw new Error("This session crosses a clock change. Split it into two study blocks.");
  const reminderMinutes = input.reminderMinutes ?? null;
  if (reminderMinutes !== null && (!Number.isInteger(reminderMinutes) || reminderMinutes < 0 || reminderMinutes > 1440))
    throw new Error("Reminder lead time must be 0–1440 minutes.");
  return { date, minutes, startMinute, timeZone: zone, reminderMinutes };
}

export function timingPatch(existing: Timing, patch: Partial<Timing>): Timing {
  const next = { ...existing, ...patch };
  // Moving a dated task into backlog clears its timed appointment.
  if (!next.date) { next.startMinute = null; next.timeZone = null; next.reminderMinutes = null; }
  return validateTiming(next);
}

export function compareTasks(a: Timing, b: Timing): number {
  return (a.date || "").localeCompare(b.date || "") ||
    (a.startMinute ?? 1440) - (b.startMinute ?? 1440);
}

export function timeLabel(task: Timing): string {
  if (task.startMinute == null) return "";
  return formatClock(task.startMinute) + "–" + formatClock(task.startMinute + task.minutes) +
    (task.timeZone ? " · " + task.timeZone : "");
}

export function overlaps(a: Timing, b: Timing): boolean {
  if (!a.date || !b.date || a.startMinute == null || b.startMinute == null || !a.timeZone || !b.timeZone)
    return false;
  const as = instant(a.date, a.startMinute, a.timeZone), bs = instant(b.date, b.startMinute, b.timeZone);
  return as < bs + b.minutes * 60000 && bs < as + a.minutes * 60000;
}

type CalendarTask = Timing & { id: string; title: string; kind: string };

function icsText(s: string) {
  return s.replace(/[\\,;]/g, "\\$&").replace(/\r\n|\n|\r/g, "\\n");
}
function utcStamp(ms: number) { return new Date(ms).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z"); }
function nextDate(date: string) {
  return new Date(Date.parse(parseDate(date) + "T00:00:00Z") + 86400000).toISOString().slice(0, 10);
}

export function buildStudyCalendar(tasks: CalendarTask[], now = Date.now()): string {
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Currio//Study Planner//EN", "CALSCALE:GREGORIAN"];
  for (const task of tasks) {
    if (!task.date) continue;
    const t = validateTiming(task);
    lines.push("BEGIN:VEVENT", "UID:" + icsText(task.id) + "@currio", "DTSTAMP:" + utcStamp(now));
    if (t.startMinute == null) {
      lines.push("DTSTART;VALUE=DATE:" + t.date!.replace(/-/g, ""),
        "DTEND;VALUE=DATE:" + nextDate(t.date!).replace(/-/g, ""));
    } else {
      const start = instant(t.date!, t.startMinute, t.timeZone!);
      lines.push("DTSTART:" + utcStamp(start), "DTEND:" + utcStamp(start + t.minutes * 60000));
    }
    lines.push("SUMMARY:" + icsText(task.title), "DESCRIPTION:" + icsText(task.kind + " · " + t.minutes + " min"));
    if (t.startMinute != null && t.reminderMinutes != null) {
      lines.push("BEGIN:VALARM", "ACTION:DISPLAY", "DESCRIPTION:Study session: " + icsText(task.title),
        "TRIGGER:" + (t.reminderMinutes ? "-PT" + t.reminderMinutes + "M" : "PT0M"), "END:VALARM");
    }
    lines.push("END:VEVENT");
  }
  lines.push("END:VCALENDAR");
  // Fold long content lines on UTF-8 byte boundaries, using a continuation space.
  return lines.map(line => {
    const folded: string[] = []; let part = ""; let bytes = 0;
    for (const ch of line) {
      const size = new TextEncoder().encode(ch).length;
      if (bytes + size > 75) { folded.push(part); part = " "; bytes = 1; }
      part += ch; bytes += size;
    }
    folded.push(part); return folded.join("\r\n");
  }).join("\r\n") + "\r\n";
}
