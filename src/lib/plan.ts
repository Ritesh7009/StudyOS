import type { PlannedItem } from "../types";
import { isRoutineOccurrence } from "./studySchedule";
import { countsTowardStudy } from "./workload";

export type Allocation = { lessonId: string; title: string; minutes: number };
type Row = Record<string, unknown>;
export function allocations(row: Row): Allocation[] {
  return Array.isArray(row.allocations) ? row.allocations : [];
}

export function fillBlocks(rows: Row[], dates: string[], lessons: Required<Pick<PlannedItem, "title"|"minutes"|"lesson_id"|"course_id">>[], ordered: boolean) {
  const blocks = rows.filter(t => isRoutineOccurrence(String(t.id)) && !t.cancelled && !t.done &&
    !t.lessonId && dates.includes(String(t.date)) && countsTowardStudy(t.kind) &&
    lessons.some(l => l.course_id === t.courseId))
    .sort((a,b) => String(a.date).localeCompare(String(b.date)) || Number(a.startMinute)-Number(b.startMinute));
  const items: PlannedItem[] = [];
  const pending = lessons.map(l => ({...l}));
  let available = 0;
  for (const block of blocks) {
    let left = Number(block.minutes) - allocations(block).reduce((sum,a) => sum+a.minutes,0);
    available += left;
    let slots = 12 - allocations(block).length;
    for (const lesson of pending) {
      if (!lesson.minutes) continue;
      if (lesson.course_id !== block.courseId) {
        if (ordered) break;
        continue;
      }
      if (left <= 0 || slots <= 0) break;
      const minutes = Math.min(left, lesson.minutes);
      items.push({...lesson, minutes, date:String(block.date), blockId:String(block.id), kind:"Lesson",
        reason:String(block.title) + " · " + block.minutes + " min block"});
      left -= minutes;
      lesson.minutes -= minutes;
      slots--;
    }
  }
  return {items, available, overflow:pending.reduce((n,l)=>n+l.minutes,0)};
}

export function capacityError(items: PlannedItem[], capacity: Record<string,number>) {
  const used = new Map<string,number>();
  for (const item of items) {
    if (!Number.isInteger(item.minutes) || item.minutes < 1 || item.minutes > 1440) return "Use whole minutes between 1 and 1440.";
    const key = item.blockId || item.date;
    if (!Object.hasOwn(capacity,key)) return "Choose an active study day in the preview range.";
    const total = (used.get(key) || 0) + item.minutes;
    if (total > capacity[key]) return item.date + " exceeds capacity by " + (total-capacity[key]) + " min. Reduce minutes or extend the range.";
    used.set(key,total);
  }
  return "";
}
