import type { QuickStudyStep, Summary } from "../types";

export type QuickStudyPracticeItem = {
  id: string;
  title: string;
  course_id?: string | null;
  lesson_id?: string | null;
  scheduled_date?: string | null;
  created_at?: string | null;
};

export type QuickStudyTaskItem = {
  id: string;
  title: string;
  minutes: number;
  date?: string | null;
  course_id?: string | null;
  lesson_id?: string | null;
};

export type QuickStudyInput = {
  targetMinutes: number;
  today?: string;
  currentCourse?: Summary | null;
  currentLesson?: {
    id: string;
    title: string;
    duration?: number;
    seconds?: number;
  } | null;
  dueCards?: number;
  pendingPractice?: QuickStudyPracticeItem[];
  unresolvedMistakes?: { id: string; title: string; topic?: string; course_id?: string | null }[];
  revisitLessons?: { id: string; course_id: string; title: string }[];
  todayTasks?: QuickStudyTaskItem[];
};

export function clampStudyMinutes(raw: number): number {
  if (!Number.isFinite(raw)) return 30;
  return Math.max(5, Math.min(240, Math.round(raw)));
}

function rankPractice(
  items: QuickStudyPracticeItem[],
  currentCourseId?: string | null,
  currentLessonId?: string | null,
  today?: string,
): QuickStudyPracticeItem[] {
  const score = (item: QuickStudyPracticeItem) => {
    const isFuture = Boolean(today && item.scheduled_date && item.scheduled_date > today);
    const isDueNow = Boolean(today && item.scheduled_date && item.scheduled_date <= today);
    if (currentLessonId && item.lesson_id === currentLessonId) return isFuture ? 2 : 0;
    if (isDueNow && currentCourseId && item.course_id === currentCourseId) return 1;
    if (isDueNow) return 2;
    if (currentCourseId && item.course_id === currentCourseId && !isFuture) return 3;
    if (!item.scheduled_date) return 4;
    return isFuture ? 6 : 5;
  };
  return [...items].sort((a, b) => score(a) - score(b));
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

  const today = input.today;
  const hasDueCards = (input.dueCards || 0) > 0;
  const sortedTasks = [...(input.todayTasks || [])].sort((a, b) => {
    const aOverdue = today && a.date && a.date < today ? 0 : 1;
    const bOverdue = today && b.date && b.date < today ? 0 : 1;
    return aOverdue - bOverdue;
  });
  const firstTask = sortedTasks[0];
  const revisit = input.revisitLessons?.[0];

  const sortedMistakes = [...(input.unresolvedMistakes || [])].sort((a, b) => {
    const aMatch = input.currentCourse?.id && a.course_id === input.currentCourse.id ? 0 : 1;
    const bMatch = input.currentCourse?.id && b.course_id === input.currentCourse.id ? 0 : 1;
    return aMatch - bMatch;
  });
  const firstMistake = sortedMistakes[0];

  const rankedPractice = rankPractice(
    input.pendingPractice || [],
    input.currentCourse?.id,
    input.currentLesson?.id,
    today,
  );
  const topPractice = rankedPractice[0];
  const topPracticeIsFuture = Boolean(
    topPractice && today && topPractice.scheduled_date && topPractice.scheduled_date > today,
  );
  const hasRelevantAlternatives = Boolean(
    (input.currentCourse && input.currentLesson) ||
      revisit ||
      firstTask ||
      hasDueCards ||
      firstMistake,
  );
  // Skip future-week exercises when higher-priority learning work exists.
  const firstPractice =
    topPractice && !(topPracticeIsFuture && hasRelevantAlternatives) ? topPractice : undefined;

  // Compute balanced slices so short sessions (e.g., 15 min) always stay within targetMinutes.
  const cardSlice = hasDueCards
    ? Math.min(total >= 45 ? 10 : 5, Math.max(3, Math.round(total * 0.2)))
    : 0;
  const practiceSlice = firstPractice
    ? Math.min(total >= 60 ? 20 : total >= 30 ? 10 : 5, Math.max(4, Math.round(total * 0.3)))
    : 0;
  const mistakeSlice = firstMistake && total - cardSlice - practiceSlice >= 8
    ? Math.min(total >= 45 ? 10 : 5, Math.max(3, Math.round(total * 0.2)))
    : 0;

  // 1. Primary focus: Continue current lesson, revisit lesson, or overdue/today task.
  if (input.currentCourse && input.currentLesson && remaining > 0) {
    const leftSec = Math.max(
      0,
      (input.currentLesson.duration || 0) - (input.currentLesson.seconds || 0),
    );
    const estLessonMin = leftSec > 0 ? Math.max(5, Math.ceil(leftSec / 60)) : Math.round(total * 0.5);
    const reserved = cardSlice + practiceSlice + mistakeSlice;
    const lessonBudget = Math.max(
      Math.min(5, remaining),
      Math.min(estLessonMin, Math.max(1, total - reserved)),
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
      minutes: Math.max(Math.min(5, remaining), total - cardSlice - practiceSlice - mistakeSlice),
      href: `/courses/${revisit.course_id}/learn/${revisit.id}`,
    });
  } else if (firstTask && remaining > 0) {
    const isOverdue = Boolean(today && firstTask.date && firstTask.date < today);
    push({
      id: "task-" + firstTask.id,
      kind: "task",
      title: firstTask.title,
      subtitle: isOverdue ? "Overdue task" : "From today’s plan",
      minutes: Math.min(firstTask.minutes || 15, Math.max(Math.min(5, remaining), total - cardSlice - practiceSlice)),
      href:
        firstTask.course_id && firstTask.lesson_id
          ? `/courses/${firstTask.course_id}/learn/${firstTask.lesson_id}`
          : "/planner",
    });
  }

  // 2. Overdue/due flashcards (high retention priority)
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

  // 3. Today's scheduled task (when a current lesson is already included)
  if (input.currentCourse && input.currentLesson && firstTask && remaining > 0 && steps.length < 4) {
    const isOverdue = Boolean(today && firstTask.date && firstTask.date < today);
    if (isOverdue || firstTask.date === today) {
      const taskMin = Math.min(firstTask.minutes || 5, Math.max(1, remaining - practiceSlice));
      if (taskMin >= 3 && firstTask.lesson_id !== input.currentLesson.id) {
        push({
          id: "task-" + firstTask.id,
          kind: "task",
          title: firstTask.title,
          subtitle: isOverdue ? "Overdue task" : "From today’s plan",
          minutes: taskMin,
          href:
            firstTask.course_id && firstTask.lesson_id
              ? `/courses/${firstTask.course_id}/learn/${firstTask.lesson_id}`
              : "/planner",
        });
      }
    }
  }

  // 4. Relevant practice activity (current lesson/course/due first; future-week skipped)
  if (firstPractice && remaining > 0) {
    push({
      id: "practice-" + firstPractice.id,
      kind: "practice",
      title: `Practice: ${firstPractice.title}`,
      subtitle: "Practice what you’ve learned",
      minutes: Math.min(practiceSlice || 10, remaining),
      href: "/practice",
    });
  }

  // 5. Unresolved mistake review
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

  // 6. Fallback for brand-new accounts or spare minutes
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
