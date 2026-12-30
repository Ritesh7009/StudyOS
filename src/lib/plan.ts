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

export function distributeMissedTasks<T extends { id: string; minutes: number; kind: string }>(
  overdue: T[],
  startDate: string,
  studyDays: number[],
  dailyLimit: number,
  existingUsedByDate: Record<string, number> = {},
): Array<{ task: T; date: string }> {
  const validDays = studyDays.length ? studyDays : [0, 1, 2, 3, 4, 5, 6];
  const limit = Math.max(1, dailyLimit);
  const used: Record<string, number> = { ...existingUsedByDate };
  const result: Array<{ task: T; date: string }> = [];
  for (const task of overdue) {
    const mins = Math.max(0, Number(task.minutes || 0));
    const counts = countsTowardStudy(task.kind);
    let assigned = startDate;
    for (let offset = 0; offset < 365; offset++) {
      const candidate = shiftCalendarDate(startDate, offset);
      const wd = new Date(candidate + "T12:00:00Z").getUTCDay();
      if (!validDays.includes(wd)) continue;
      const cur = used[candidate] || 0;
      if (!counts || cur + mins <= limit || (cur === 0 && mins > limit)) {
        assigned = candidate;
        if (counts) used[candidate] = cur + mins;
        break;
      }
    }
    result.push({ task, date: assigned });
  }
  return result;
}
