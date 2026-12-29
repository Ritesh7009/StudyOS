export type IntervalMode = "Stopwatch" | "Focus" | "Break";

export type StudyInterval = {
  id: string;
  lesson: string;
  course?: string;
  date: string;
  mode: IntervalMode;
  limit: number;
  accumulated: number;
  since: number | null;
};

export function elapsed(s: StudyInterval, now: number) {
  const active = s.since === null ? 0 : Math.max(0, now - s.since);
  return Math.min(s.limit, s.accumulated + active);
}

export function paused(s: StudyInterval, now: number): StudyInterval {
  return { ...s, accumulated: elapsed(s, now), since: null };
}

export function parseStudyInterval(raw: string | null): StudyInterval | null {
  if (!raw) return null;
  try {
    const s = JSON.parse(raw) as Record<string, unknown> | null;
    if (
      s &&
      typeof s.id === "string" &&
      typeof s.lesson === "string" &&
      (s.mode === "Stopwatch" || s.mode === "Focus" || s.mode === "Break") &&
      typeof s.limit === "number" &&
      s.limit > 0 &&
      s.limit <= 86400000 &&
      typeof s.accumulated === "number" &&
      Number.isFinite(s.accumulated) &&
      (s.since === null || (typeof s.since === "number" && Number.isFinite(s.since)))
    ) {
      return s as unknown as StudyInterval;
    }
  } catch {
    // Ignore malformed timer payloads
  }
  return null;
}

export function readStudyInterval(
  key: string,
  storage: Pick<Storage, "getItem"> | undefined = typeof localStorage !== "undefined"
    ? localStorage
    : undefined,
): StudyInterval | null {
  if (!storage) return null;
  try {
    return parseStudyInterval(storage.getItem(key));
  } catch {
    return null;
  }
}

export function isLessonTimerRunning(raw: string | null, now = Date.now()): boolean {
  const interval = parseStudyInterval(raw);
  if (!interval || interval.since === null) return false;
  return elapsed(interval, now) < interval.limit;
}

export function isQuickStudyRunning(raw: string | null): boolean {
  if (!raw) return false;
  try {
    const parsed = JSON.parse(raw) as { running?: unknown; pendingSave?: unknown } | null;
    return Boolean(parsed && parsed.running === true && !parsed.pendingSave);
  } catch {
    return false;
  }
}
