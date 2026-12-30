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

export type StudyRoutine = {
  id: string;
  title: string;
  kind: string;
  courseId: string | null;
  startDate: string;
  endDate: string | null;
  weekdays: number[];
  startMinute: number;
  minutes: number;
  timeZone: string;
  reminderMinutes: number | null;
  archived: boolean;
};
export type RoutineBlock = CalendarTask & { courseId: string | null; routineId: string };
export type RoutinePreview = { items: RoutineBlock[]; existing: number; conflicts: { date: string; title: string }[] };
export function isRoutineOccurrence(id: string) { return /^routine-[a-zA-Z0-9_-]{1,80}-\d{4}-\d{2}-\d{2}$/.test(id); }

export function validateRoutine(r: StudyRoutine): StudyRoutine {
  if (!/^[a-zA-Z0-9_-]{1,80}$/.test(r.id)) throw new Error("Invalid routine ID.");
  const title = r.title.trim();
  if (!title || title.length > 240) throw new Error("Enter a routine title.");
  const startDate = parseDate(r.startDate), endDate = r.endDate ? parseDate(r.endDate) : null;
  if (endDate && endDate < startDate) throw new Error("End date must not precede the start date.");
  const weekdays = [...new Set(r.weekdays)].sort();
  if (!weekdays.length || weekdays.some(d => !Number.isInteger(d) || d < 0 || d > 6)) throw new Error("Choose at least one weekday.");
  validateTiming({ date: startDate, startMinute: r.startMinute, minutes: r.minutes, timeZone: r.timeZone, reminderMinutes: r.reminderMinutes });
  return { ...r, title, startDate, endDate, weekdays };
}
/** Materialize at most 14 local civil days. Existing stable keys, including canceled
 * or manually moved appointments, are never overwritten or regenerated. */
export function previewRoutine(
  draft: StudyRoutine,
  from: string,
  existing: (CalendarTask & { cancelled?: boolean })[],
  horizon = 14,
): RoutinePreview {
  const r = validateRoutine(draft);
  const output: RoutinePreview = { items: [], existing: 0, conflicts: [] };
  if (r.archived) return output;
  if (!Number.isInteger(horizon) || horizon < 1 || horizon > 14) throw new Error("Choose a preview of 1–14 days.");
  const keys = new Set(existing.map(t => t.id));
  for (let day = parseDate(from), i = 0; i < horizon; i++, day = nextDate(day)) {
    if (day < r.startDate || (r.endDate && day > r.endDate) || !r.weekdays.includes(new Date(day + "T12:00:00Z").getUTCDay())) continue;
    const id = "routine-" + r.id + "-" + day;
    if (keys.has(id)) { output.existing++; continue; }
    const block: RoutineBlock = { id, title:r.title, kind:r.kind, courseId:r.courseId, routineId:r.id,
      date:day, startMinute:r.startMinute, minutes:r.minutes, timeZone:r.timeZone, reminderMinutes:r.reminderMinutes };
    try {
      validateTiming(block);
      const conflict = existing.find(t => !t.cancelled && overlaps(block, t));
      if (conflict) { output.conflicts.push({ date:day, title:conflict.title }); continue; }
      output.items.push(block);
    } catch (e) { output.conflicts.push({ date:day, title:(e as Error).message }); }
  }
  return output;
}

export type ReminderTask = Timing & {id:string; title:string; done:boolean; cancelled?:boolean};

/** Scheduled blocks with real timestamps, independent of device timezone. */
export function activeSchedule<T extends ReminderTask>(tasks:T[], now=Date.now(), horizon=24*60*60000) {
  return tasks.flatMap(task=>{
    if (task.done || task.cancelled || !task.date || task.startMinute == null || !task.timeZone) return [];
    const civil = Date.parse(task.date+"T00:00:00Z");
    if (!Number.isFinite(civil) || civil < now-3*86400000 || civil>now+horizon+2*86400000) return [];
    try {
      const start = instant(task.date,task.startMinute,task.timeZone);
      const end = start+task.minutes*60000;
      if (end<=now || start>now+horizon) return [];
      return [{task,start,end}];
    } catch {return [];}
  }).sort((a,b)=>a.start-b.start || a.task.id.localeCompare(b.task.id));
}

/** A reminder is eligible after its requested lead time through the session end. */
export function dueReminders<T extends ReminderTask>(tasks:T[],now=Date.now()) {
  return activeSchedule(tasks,now,24*60*60000).flatMap(entry=>{
    const lead=entry.task.reminderMinutes;
    if (lead==null || !Number.isInteger(lead) || lead<0 || lead>1440 || now<entry.start-lead*60000) return [];
    return [{...entry,key:entry.task.id+":"+entry.start+":"+lead}];
  });
}

export type TimelineStatus =
  | "completed"
  | "in_progress"
  | "upcoming"
  | "missed"
  | "planned"
  | "overdue";

/**
 * Classifies a study task using start-inclusive / end-exclusive boundaries.
 * Missing legacy timezones fall back to `fallbackZone`, or `"planned"` when
 * no valid civil timestamp can be resolved. Handles midnight-spanning durations
 * using real epoch milliseconds.
 */
export function taskTimelineStatus(
  task: Timing & { done: boolean; cancelled?: boolean },
  todayDate: string,
  now = Date.now(),
  fallbackZone?: string | null,
): TimelineStatus {
  if (task.done) return "completed";
  if (!task.date) return "planned";
  if (task.date < todayDate) return "overdue";
  if (task.date > todayDate) return "upcoming";
  if (task.startMinute == null) return "planned";
  const zone = task.timeZone || fallbackZone || null;
  if (!zone) return "planned";
  try {
    const start = instant(task.date, task.startMinute, zone);
    const durationMs = Math.max(0, Number(task.minutes || 0)) * 60000;
    const end = start + durationMs;
    if (now >= start && now < end) return "in_progress";
    if (now >= end) return "missed";
    return "upcoming";
  } catch {
    return "planned";
  }
}

export function timelineStatusLabel(status: TimelineStatus): string {
  switch (status) {
    case "completed": return "Completed";
    case "in_progress": return "In progress";
    case "upcoming": return "Upcoming";
    case "missed": return "Missed";
    case "planned": return "Planned";
    case "overdue": return "Overdue";
  }
}

export function nextTimelineBoundary(
  tasks: (Timing & { done: boolean; cancelled?: boolean })[],
  todayDate: string,
  now = Date.now(),
  fallbackZone?: string | null,
): number | null {
  let nearest: number | null = null;
  for (const task of tasks) {
    if (task.done || task.cancelled || task.date !== todayDate || task.startMinute == null) continue;
    const zone = task.timeZone || fallbackZone || null;
    if (!zone) continue;
    try {
      const start = instant(task.date, task.startMinute, zone);
      const end = start + Math.max(0, Number(task.minutes || 0)) * 60000;
      if (start > now && (nearest === null || start < nearest)) nearest = start;
      if (end > now && (nearest === null || end < nearest)) nearest = end;
    } catch {
      /* ignore invalid legacy times */
    }
  }
  return nearest;
}

