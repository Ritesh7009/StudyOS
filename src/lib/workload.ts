// Unknown and legacy task types retain their original study-time behavior.
export const taskKinds = ["Study", "Lesson", "Revision", "Practice", "Career", "Personal"];

export function countsTowardStudy(kind: unknown) {
  return kind !== "Career" && kind !== "Personal";
}

// Archive is reversible. Keep completed work, never delete or rewrite linked records.
export function archivedCourseIds(courses: readonly Record<string, unknown>[]) {
  return new Set(courses.filter(c => c.archived).map(c => String(c.id)));
}

export function inSchedule(task: Record<string, unknown>, archived: ReadonlySet<string>) {
  return !task.cancelled && (Boolean(task.done) || !archived.has(String(task.courseId ?? task.course_id ?? "")));
}

// Preserve original order within the same week and for unnumbered exercises.
type Exercise = { title: string; done: boolean };
function exerciseWeek(item: Exercise) {
  return Number(item.title.match(/^\s*w(?:eek)?\s*(\d+)\b/i)?.[1] ?? 0);
}
export function practiceOrder(a: Exercise, b: Exercise) {
  return Number(a.done) - Number(b.done) || exerciseWeek(a) - exerciseWeek(b);
}
