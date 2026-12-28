import type { QuickStudyStep, Summary } from "../types";

export type QuickStudyInput = {
  targetMinutes: number;
  currentCourse?: Summary | null;
  currentLesson?: {
    id: string;
    title: string;
    duration?: number;
    seconds?: number;
  } | null;
  dueCards?: number;
  pendingPractice?: { id: string; title: string }[];
  unresolvedMistakes?: { id: string; title: string; topic?: string }[];
  revisitLessons?: { id: string; course_id: string; title: string }[];
  todayTasks?: { id: string; title: string; minutes: number; course_id?: string | null; lesson_id?: string | null }[];
};

export function clampStudyMinutes(raw: number): number {
  if (!Number.isFinite(raw)) return 30;
  return Math.max(5, Math.min(240, Math.round(raw)));
}

/**
 * Deterministic Quick Study planner — zero AI calls, grounded strictly in real workspace data.
 */
export function buildQuickStudyPlan(input: QuickStudyInput): QuickStudyStep[] {
  const total = clampStudyMinutes(input.targetMinutes);
  const steps: QuickStudyStep[] = [];
  let remaining = total;

  const push = (step: Omit<QuickStudyStep, "done">) => {
    const mins = Math.max(1, Math.min(remaining, Math.round(step.minutes)));
    if (mins <= 0 || remaining <= 0) return;
    steps.push({ ...step, minutes: mins, done: false });
    remaining -= mins;
  };

  // Reserve a compact slice for due flashcards or unresolved mistakes when present
  const hasDueCards = (input.dueCards || 0) > 0;
  const firstMistake = input.unresolvedMistakes?.[0];
  const firstPractice = input.pendingPractice?.[0];
  const revisit = input.revisitLessons?.[0];
  const firstTask = input.todayTasks?.[0];

  const cardSlice = hasDueCards
    ? Math.min(total >= 45 ? 10 : 5, Math.max(3, Math.round(total * 0.2)))
    : 0;
  const mistakeSlice = firstMistake
    ? Math.min(total >= 45 ? 10 : 5, Math.max(4, Math.round(total * 0.2)))
    : 0;
  const practiceSlice = firstPractice
    ? Math.min(total >= 60 ? 20 : total >= 30 ? 10 : 5, Math.max(5, Math.round(total * 0.3)))
    : 0;

  // 1. Primary focus: Continue current lesson (or scheduled task)
  if (input.currentCourse && input.currentLesson && remaining > 0) {
    const leftSec = Math.max(
      0,
      (input.currentLesson.duration || 0) - (input.currentLesson.seconds || 0),
    );
    const estLessonMin = leftSec > 0 ? Math.max(5, Math.ceil(leftSec / 60)) : Math.round(total * 0.5);
    const lessonBudget = Math.max(
      5,
      Math.min(estLessonMin, total - cardSlice - mistakeSlice - practiceSlice),
    );
    push({
      id: "lesson-" + input.currentLesson.id,
      kind: "lesson",
      title: `Continue: ${input.currentLesson.title}`,
      subtitle: input.currentCourse.title,
      minutes: lessonBudget,
      href: `/courses/${input.currentCourse.id}/learn/${input.currentLesson.id}`,
    });
  } else if (revisit && remaining > 0) {
    push({
      id: "revisit-" + revisit.id,
      kind: "lesson",
      title: `Revisit: ${revisit.title}`,
      subtitle: "Marked “Need to revisit”",
      minutes: Math.max(5, total - cardSlice - mistakeSlice - practiceSlice),
      href: `/courses/${revisit.course_id}/learn/${revisit.id}`,
    });
  } else if (firstTask && remaining > 0) {
    push({
      id: "task-" + firstTask.id,
      kind: "task",
      title: firstTask.title,
      subtitle: "From today’s plan",
      minutes: Math.min(firstTask.minutes || 15, Math.max(5, total - cardSlice - practiceSlice)),
      href:
        firstTask.course_id && firstTask.lesson_id
          ? `/courses/${firstTask.course_id}/learn/${firstTask.lesson_id}`
          : "/planner",
    });
  }

  // 2. Practice activity
  if (firstPractice && remaining > 0) {
    push({
      id: "practice-" + firstPractice.id,
      kind: "practice",
      title: `Practice: ${firstPractice.title}`,
      subtitle: "Active recall exercise",
      minutes: Math.min(practiceSlice || 10, remaining),
      href: "/practice",
    });
  }

  // 3. Unresolved mistake review
  if (firstMistake && remaining > 0) {
    push({
      id: "mistake-" + firstMistake.id,
      kind: "mistakes",
      title: `Review mistake: ${firstMistake.title}`,
      subtitle: firstMistake.topic || "Mistake Notebook",
      minutes: Math.min(mistakeSlice || 5, remaining),
      href: "/mistakes",
    });
  }

  // 4. Due flashcards
  if (hasDueCards && remaining > 0) {
    push({
      id: "revision-due",
      kind: "revision",
      title: `Review due flashcards (${input.dueCards})`,
      subtitle: "Spaced repetition queue",
      minutes: Math.min(cardSlice || 5, remaining),
      href: "/revision",
    });
  }

  // 5. Fallback for brand-new accounts or spare minutes
  if (!steps.length) {
    const first = Math.max(5, Math.round(total * 0.6));
    push({
      id: "setup-course",
      kind: "lesson",
      title: "Import a YouTube playlist or create your first course",
      subtitle: "Start building your curriculum",
      minutes: first,
      href: "/courses/import?method=playlist",
    });
    if (remaining > 0) {
      push({
        id: "setup-notes",
        kind: "notes",
        title: "Write down your learning goal & first study note",
        subtitle: "Library · Notes",
        minutes: remaining,
        href: "/notes",
      });
    }
  } else if (remaining > 0) {
    // Allocate leftover minutes to the primary step (or quick summary note)
    if (remaining >= 5) {
      push({
        id: "wrap-notes",
        kind: "notes",
        title: "Capture takeaways & next question",
        subtitle: "Consolidate what you studied",
        minutes: remaining,
        href: "/notes",
      });
    } else {
      steps[0] = { ...steps[0], minutes: steps[0].minutes + remaining };
    }
  }

  return steps;
}
