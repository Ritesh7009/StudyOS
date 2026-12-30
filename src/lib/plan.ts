import type { PlannedItem, SequenceMode } from "../types";
import { shiftCalendarDate } from "./date";
import { isRoutineOccurrence } from "./studySchedule";
import { countsTowardStudy } from "./workload";

export type Allocation = { lessonId: string; title: string; minutes: number };
type Row = Record<string, unknown>;
export function allocations(row: Row): Allocation[] {
  return Array.isArray(row.allocations) ? row.allocations : [];
}

function normalizeMode(ordering: boolean | SequenceMode): SequenceMode {
  if (typeof ordering === "boolean") return ordering ? "strict" : "parallel";
  return ordering;
}

export function fillBlocks(
  rows: Row[],
  dates: string[],
  lessons: Required<Pick<PlannedItem, "title" | "minutes" | "lesson_id" | "course_id">>[],
  ordering: boolean | SequenceMode,
  coursePrereqs: Record<string, string[]> = {},
) {
  const mode = normalizeMode(ordering);
  const blocks = rows
    .filter(
      (t) =>
        isRoutineOccurrence(String(t.id)) &&
        !t.cancelled &&
        !t.done &&
        !t.lessonId &&
        dates.includes(String(t.date)) &&
        countsTowardStudy(t.kind) &&
        lessons.some((l) => l.course_id === t.courseId),
    )
    .sort(
      (a, b) =>
        String(a.date).localeCompare(String(b.date)) ||
        Number(a.startMinute) - Number(b.startMinute),
    );
  const items: PlannedItem[] = [];
  const pending = lessons.map((l) => ({ ...l }));
  const activeCourses = new Set(
    pending.map((l) => l.course_id).filter((id): id is string => Boolean(id)),
  );
  const remainingByCourse = () => {
    const map = new Map<string, number>();
    for (const l of pending) {
      if (l.minutes > 0 && l.course_id) {
        map.set(l.course_id, (map.get(l.course_id) || 0) + l.minutes);
      }
    }
    return map;
  };
  let available = 0;
  let slotLimited = false;
  let prereqBlocked = false;
  let strictBlocked = false;
  for (const block of blocks) {
    let left =
      Number(block.minutes) - allocations(block).reduce((sum, a) => sum + a.minutes, 0);
    if (left <= 0) continue;
    available += left;
    let slots = 12 - allocations(block).length;
    if (slots <= 0) {
      slotLimited = true;
      continue;
    }
    const rem = mode === "prerequisites" ? remainingByCourse() : null;
    for (const lesson of pending) {
      if (!lesson.minutes) continue;
      if (lesson.course_id !== block.courseId) {
        if (mode === "strict") {
          strictBlocked = true;
          break;
        }
        continue;
      }
      if (mode === "prerequisites" && rem && lesson.course_id) {
        const deps = (coursePrereqs[lesson.course_id] || []).filter(
          (d) => d !== lesson.course_id && activeCourses.has(d),
        );
        if (deps.some((d) => (rem.get(d) || 0) > 0)) {
          prereqBlocked = true;
          break;
        }
      }
      if (left <= 0) break;
      if (slots <= 0) {
        slotLimited = true;
        break;
      }
      const minutes = Math.min(left, lesson.minutes);
      items.push({
        ...lesson,
        minutes,
        date: String(block.date),
        blockId: String(block.id),
        kind: "Lesson",
        reason: String(block.title) + " · " + block.minutes + " min block",
      });
      left -= minutes;
      lesson.minutes -= minutes;
      if (rem && lesson.course_id) {
        const nextVal = Math.max(0, (rem.get(lesson.course_id) || 0) - minutes);
        rem.set(lesson.course_id, nextVal);
      }
      slots--;
    }
  }
  const allocated = items.reduce((n, item) => n + item.minutes, 0);
  const unused = Math.max(0, available - allocated);
  const overflow = pending.reduce((n, l) => n + l.minutes, 0);
  let unusedReason = "";
  if (unused > 0) {
    if (overflow === 0) unusedReason = "All pending lessons fit inside the matching study blocks.";
    else if (mode === "strict" && strictBlocked)
      unusedReason =
        "Strict course sequence held back other courses' study blocks until earlier courses are scheduled.";
    else if (mode === "prerequisites" && prereqBlocked)
      unusedReason = "Some matching blocks belong to courses waiting on declared prerequisites.";
    else if (slotLimited)
      unusedReason = "One or more study blocks reached the 12-lesson limit per block.";
    else unusedReason = "Remaining pending lessons do not match the courses assigned to unused blocks.";
  }
  return { items, available, allocated, unused, overflow, unusedReason };
}

export function capacityError(items: PlannedItem[], capacity: Record<string, number>) {
  const used = new Map<string, number>();
  for (const item of items) {
    if (!Number.isInteger(item.minutes) || item.minutes < 1 || item.minutes > 1440)
      return "Use whole minutes between 1 and 1440.";
    const key = item.blockId || item.date;
    if (!Object.hasOwn(capacity, key)) return "Choose an active study day in the preview range.";
    const total = (used.get(key) || 0) + item.minutes;
    if (total > capacity[key])
      return (
        item.date +
        " exceeds capacity by " +
        (total - capacity[key]) +
        " min. Reduce minutes or extend the range."
      );
    used.set(key, total);
  }
  return "";
}

export type OverdueUnscheduledReason =
  | "invalid_preferences"
  | "no_active_weekdays"
  | "oversized_for_daily_limit"
  | "no_capacity_in_horizon";

export type OverdueDistributionResult<T> = {
  allocated: Array<{ task: T; date: string }>;
  unscheduled: Array<{ task: T; reason: OverdueUnscheduledReason }>;
};

export function distributeMissedTasks<T extends { id: string; minutes: number; kind: string }>(
  overdue: T[],
  startDate: string,
  studyDays: number[] | null | undefined,
  dailyLimit: number | null | undefined,
  existingUsedByDate: Record<string, number> = {},
): OverdueDistributionResult<T> {
  const limit = Number(dailyLimit);
  if (!Number.isFinite(limit) || limit <= 0 || !Array.isArray(studyDays)) {
    return {
      allocated: [],
      unscheduled: overdue.map((task) => ({ task, reason: "invalid_preferences" })),
    };
  }
  const validDays = Array.from(
    new Set(studyDays.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6)),
  );
  if (!validDays.length) {
    return {
      allocated: [],
      unscheduled: overdue.map((task) => ({ task, reason: "no_active_weekdays" })),
    };
  }
  const safeLimit = Math.floor(limit);
  const used: Record<string, number> = { ...existingUsedByDate };
  const allocated: Array<{ task: T; date: string }> = [];
  const unscheduled: Array<{ task: T; reason: OverdueUnscheduledReason }> = [];
  for (const task of overdue) {
    const mins = Math.max(0, Number(task.minutes || 0));
    const counts = countsTowardStudy(task.kind);
    if (counts && mins > safeLimit) {
      unscheduled.push({ task, reason: "oversized_for_daily_limit" });
      continue;
    }
    let assigned: string | null = null;
    for (let offset = 0; offset < 365; offset++) {
      const candidate = shiftCalendarDate(startDate, offset);
      const wd = new Date(candidate + "T12:00:00Z").getUTCDay();
      if (!validDays.includes(wd)) continue;
      const cur = used[candidate] || 0;
      if (!counts || cur + mins <= safeLimit) {
        assigned = candidate;
        if (counts) used[candidate] = cur + mins;
        break;
      }
    }
    if (assigned) {
      allocated.push({ task, date: assigned });
    } else {
      unscheduled.push({ task, reason: "no_capacity_in_horizon" });
    }
  }
  return { allocated, unscheduled };
}

export type OverdueClassification<T> = {
  all: T[];
  untimed: T[];
  timed: T[];
  routine: T[];
  manual: T[];
};

/**
 * Classifies incomplete past-dated tasks into auto-recoverable (untimed, non-routine)
 * and manual-rescheduling buckets (timed or routine occurrences).
 */
export function classifyOverdueTasks<
  T extends {
    id: string;
    date: string | null;
    done: boolean;
    cancelled?: boolean;
    startMinute?: number | null;
  },
>(tasks: readonly T[], todayDate: string): OverdueClassification<T> {
  const all: T[] = [];
  const untimed: T[] = [];
  const timed: T[] = [];
  const routine: T[] = [];
  const manual: T[] = [];

  for (const task of tasks) {
    if (task.done || task.cancelled || !task.date || task.date >= todayDate) continue;
    all.push(task);
    if (isRoutineOccurrence(String(task.id))) {
      routine.push(task);
      manual.push(task);
    } else if (task.startMinute != null) {
      timed.push(task);
      manual.push(task);
    } else {
      untimed.push(task);
    }
  }
  return { all, untimed, timed, routine, manual };
}

type TimedPlannedItem = PlannedItem & {
  startMinute?: number | null;
  timeZone?: string | null;
};

function itemStartEnd(item: TimedPlannedItem): { start: number; end: number } | null {
  if (!item.date || item.startMinute == null) return null;
  const mins = Math.max(0, Number(item.minutes || 0));
  const start = Date.parse(item.date + "T00:00:00Z") + item.startMinute * 60000;
  if (!Number.isFinite(start)) return null;
  return { start, end: start + mins * 60000 };
}

/**
 * Verifies that in "prerequisites" mode no lesson of a dependent course is
 * scheduled before its prerequisite course completes.
 *
 * Ordering policy:
 * - Different calendar dates: dependent earliest date must be >= prerequisite latest date.
 * - Same calendar date when BOTH items have startMinute: prerequisite must end <= dependent start.
 * - Same calendar date when either item is untimed: allowed (date-level policy).
 * - Cyclic prerequisite pairs are ignored so cycles never lock valid edits.
 * - External/missing prerequisites outside the preview are surfaced separately by
 *   `findMissingPrerequisites`.
 */
export function checkPrerequisiteOrder(
  items: TimedPlannedItem[],
  coursePrereqs: Record<string, string[]>,
): string {
  const lessonItems = items.filter((item) => item.kind !== "Revision" && item.course_id && item.date);
  const presentCourses = new Set(lessonItems.map((item) => String(item.course_id)));
  if (presentCourses.size < 2) return "";

  const canReach = (from: string, target: string): boolean => {
    const seen = new Set<string>();
    const stack = [...(coursePrereqs[from] || [])];
    while (stack.length) {
      const cur = stack.pop()!;
      if (cur === target) return true;
      if (seen.has(cur)) continue;
      seen.add(cur);
      for (const next of coursePrereqs[cur] || []) stack.push(next);
    }
    return false;
  };

  for (const depItem of lessonItems) {
    const cid = String(depItem.course_id);
    for (const prereqId of coursePrereqs[cid] || []) {
      if (prereqId === cid || !presentCourses.has(prereqId)) continue;
      if (canReach(prereqId, cid)) continue; // Ignore cyclic pair
      for (const prereqItem of lessonItems) {
        if (String(prereqItem.course_id) !== prereqId) continue;
        if (depItem.date < prereqItem.date) {
          return "Keep dependent courses scheduled after their prerequisite lessons.";
        }
        if (depItem.date === prereqItem.date) {
          const depRange = itemStartEnd(depItem);
          const preRange = itemStartEnd(prereqItem);
          if (depRange && preRange && preRange.end > depRange.start) {
            return "On the same day, schedule prerequisite lessons to finish before dependent lessons start.";
          }
        }
      }
    }
  }
  return "";
}

export function findMissingPrerequisites(
  items: PlannedItem[],
  coursePrereqs: Record<string, string[]>,
  completedCourseIds: ReadonlySet<string> = new Set(),
): Array<{ courseId: string; missingPrereqId: string }> {
  const presentCourses = new Set(
    items.filter((item) => item.kind !== "Revision" && item.course_id).map((item) => String(item.course_id)),
  );
  const missing: Array<{ courseId: string; missingPrereqId: string }> = [];
  for (const cid of presentCourses) {
    for (const dep of coursePrereqs[cid] || []) {
      if (dep === cid || presentCourses.has(dep) || completedCourseIds.has(dep)) continue;
      missing.push({ courseId: cid, missingPrereqId: dep });
    }
  }
  return missing;
}

/**
 * Pure helper to interleave course lessons in round-robin order while strictly
 * preserving each course's internal module/lesson order.
 */
export function interleaveByCourse<T extends { course_id: string }>(items: T[]): T[] {
  const queues = new Map<string, T[]>();
  const order: string[] = [];
  for (const item of items) {
    const q = queues.get(item.course_id);
    if (q) q.push(item);
    else {
      queues.set(item.course_id, [item]);
      order.push(item.course_id);
    }
  }
  if (order.length <= 1) return items;
  const result: T[] = [];
  let added = true;
  while (added) {
    added = false;
    for (const cid of order) {
      const q = queues.get(cid)!;
      if (q.length) {
        result.push(q.shift()!);
        added = true;
      }
    }
  }
  return result;
}
