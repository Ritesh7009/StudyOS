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
