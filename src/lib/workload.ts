import { shiftCalendarDate } from "./date";

// Unknown and legacy task types retain their original study-time behavior.
export const taskKinds = ["Study", "Lesson", "Revision", "Practice", "Career", "Personal"];

export function countsTowardStudy(kind: unknown) {
  return kind !== "Career" && kind !== "Personal";
}

// Archive is reversible. Keep completed work, never delete or rewrite linked records.
export function archivedCourseIds(courses: readonly Record<string, unknown>[]) {
  return new Set(courses.filter((c) => c.archived).map((c) => String(c.id)));
}

export function inSchedule(task: Record<string, unknown>, archived: ReadonlySet<string>) {
  return (
    !task.cancelled &&
    (Boolean(task.done) || !archived.has(String(task.courseId ?? task.course_id ?? "")))
  );
}

// Preserve original order within the same week and for unnumbered exercises.
type Exercise = {
  id?: string;
  title: string;
  done: boolean;
  week?: number | null;
  scheduled_date?: string | null;
};

export function inferExerciseWeek(item: Pick<Exercise, "title" | "week">): number | null {
  if (item.week != null && Number.isInteger(item.week) && item.week >= 1 && item.week <= 999) {
    return item.week;
  }
  const match = item.title.match(/^\s*w(?:eek)?\s*(\d+)\b/i);
  if (!match) return null;
  const parsed = Number(match[1]);
  return Number.isInteger(parsed) && parsed >= 1 && parsed <= 999 ? parsed : null;
}

function exerciseWeekSortKey(item: Exercise) {
  return inferExerciseWeek(item) ?? 0;
}

export function practiceOrder(a: Exercise, b: Exercise) {
  return (
    Number(a.done) - Number(b.done) ||
    (a.scheduled_date || "9999").localeCompare(b.scheduled_date || "9999") ||
    exerciseWeekSortKey(a) - exerciseWeekSortKey(b)
  );
}

export function suggestPracticeSchedule<
  T extends { id: string; title: string; week?: number | null; done: boolean; scheduled_date?: string | null },
>(
  items: T[],
  options: {
    startDate: string;
    weekdays: number[];
    weekOverrides?: Record<string, number | null>;
  },
): Array<{ id: string; date: string; week: number | null }> {
  const days = options.weekdays.length ? [...new Set(options.weekdays)].sort((a, b) => a - b) : [1, 2, 3, 4, 5];
  const entries = items
    .map((item, idx) => {
      const override = options.weekOverrides?.[item.id];
      const week = override !== undefined ? override : inferExerciseWeek(item);
      return { item, idx, week };
    })
    .sort((a, b) => (a.week ?? 9999) - (b.week ?? 9999) || a.idx - b.idx);

  const numberedWeeks = entries.map((e) => e.week).filter((w): w is number => w !== null);
  const baseWeek = numberedWeeks.length ? Math.min(...numberedWeeks) : 1;

  const slotsForWeek = (weekOffset: number): string[] => {
    const start = shiftCalendarDate(options.startDate, Math.max(0, weekOffset) * 7);
    const matches: string[] = [];
    for (let i = 0; i < 7; i++) {
      const d = shiftCalendarDate(start, i);
      const wd = new Date(d + "T12:00:00Z").getUTCDay();
      if (days.includes(wd)) matches.push(d);
    }
    return matches.length ? matches : [start];
  };

  const perWeekCounter = new Map<number, number>();
  return entries.map((entry) => {
    const weekOffset = entry.week !== null ? entry.week - baseWeek : 0;
    const slots = slotsForWeek(weekOffset);
    const count = perWeekCounter.get(weekOffset) || 0;
    perWeekCounter.set(weekOffset, count + 1);
    const date = slots[count % slots.length];
    return { id: entry.item.id, date, week: entry.week };
  });
}
