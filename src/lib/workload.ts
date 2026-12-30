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
