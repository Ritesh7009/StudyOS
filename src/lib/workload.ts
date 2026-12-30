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

export type PracticeRecommendation<T> = {
  item: T;
  reason: string;
};

/**
 * Selects the single best next practice exercise following deterministic priority:
 * 1. Overdue incomplete exercises
 * 2. Exercises linked to the current lesson (not scheduled in the future)
 * 3. Exercises scheduled today
 * 4. Eligible current-week exercises (only when an explicit courseStartDate exists)
 * 5. Earliest unfinished unscheduled exercise (ascending week, then original order)
 * 6. Future scheduled exercise only if nothing else exists
 * Excludes completed and archived-course exercises.
 */
export function recommendNextPractice<
  T extends Exercise & {
    lesson_id?: string | null;
    course_id?: string | null;
  },
>(
  items: readonly T[],
  options: {
    todayDate: string;
    currentLessonId?: string | null;
    focusCourseId?: string | null;
    archivedCourseIds?: ReadonlySet<string>;
    courseStartDate?: string | null;
  },
): PracticeRecommendation<T> | undefined {
  const archived = options.archivedCourseIds;
  const pool = items
    .map((item, idx) => ({ item, idx, week: inferExerciseWeek(item) }))
    .filter(({ item }) => {
      if (item.done) return false;
      if (archived && item.course_id && archived.has(String(item.course_id))) return false;
      return true;
    });

  const scoped = options.focusCourseId
    ? pool.filter(({ item }) => item.course_id === options.focusCourseId)
    : pool;
  if (!scoped.length) return undefined;

  const byWeekThenOrder = (
    a: { item: T; idx: number; week: number | null },
    b: { item: T; idx: number; week: number | null },
  ) => (a.week ?? 9999) - (b.week ?? 9999) || a.idx - b.idx;

  // 1. Overdue incomplete
  const overdue = scoped
    .filter(({ item }) => item.scheduled_date && item.scheduled_date < options.todayDate)
    .sort(
      (a, b) =>
        String(a.item.scheduled_date).localeCompare(String(b.item.scheduled_date)) ||
        byWeekThenOrder(a, b),
    );
  if (overdue.length) return { item: overdue[0].item, reason: "Overdue practice" };

  // 2. Current-lesson relevant eligible now
  if (options.currentLessonId) {
    const lessonMatches = scoped
      .filter(
        ({ item }) =>
          item.lesson_id === options.currentLessonId &&
          (!item.scheduled_date || item.scheduled_date <= options.todayDate),
      )
      .sort(byWeekThenOrder);
    if (lessonMatches.length) {
      return { item: lessonMatches[0].item, reason: "For current lesson" };
    }
  }

  // 3. Scheduled today
  const dueToday = scoped
    .filter(({ item }) => item.scheduled_date === options.todayDate)
    .sort(byWeekThenOrder);
  if (dueToday.length) return { item: dueToday[0].item, reason: "Scheduled today" };

  // 4. Eligible current-week exercises (only when explicit start date exists)
  if (options.courseStartDate && /^\d{4}-\d{2}-\d{2}$/.test(options.courseStartDate)) {
    const startMs = Date.parse(options.courseStartDate + "T00:00:00Z");
    const todayMs = Date.parse(options.todayDate + "T00:00:00Z");
    if (Number.isFinite(startMs) && Number.isFinite(todayMs) && todayMs >= startMs) {
      const currentWeek = Math.floor((todayMs - startMs) / (7 * 86400000)) + 1;
      const inCurrentWeek = scoped
        .filter(
          (entry) =>
            !entry.item.scheduled_date &&
            entry.week !== null &&
            entry.week <= currentWeek,
        )
        .sort(byWeekThenOrder);
      if (inCurrentWeek.length) {
        return {
          item: inCurrentWeek[0].item,
          reason: `Week ${inCurrentWeek[0].week} practice`,
        };
      }
    }
  }

  // 5. Earliest unfinished unscheduled exercise
  const unscheduled = scoped
    .filter(({ item }) => !item.scheduled_date)
    .sort(byWeekThenOrder);
  if (unscheduled.length) {
    const chosen = unscheduled[0];
    return {
      item: chosen.item,
      reason: chosen.week !== null ? `Week ${chosen.week} · Next up` : "Up next",
    };
  }

  // 6. Future scheduled exercise only if nothing else exists
  const future = scoped
    .filter(({ item }) => item.scheduled_date && item.scheduled_date > options.todayDate)
    .sort(
      (a, b) =>
        String(a.item.scheduled_date).localeCompare(String(b.item.scheduled_date)) ||
        byWeekThenOrder(a, b),
    );
  if (future.length) {
    return {
      item: future[0].item,
      reason: `Scheduled ${future[0].item.scheduled_date}`,
    };
  }

  return undefined;
}

