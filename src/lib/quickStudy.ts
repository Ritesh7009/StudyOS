import { inferExerciseWeek } from "./workload";
import type { QuickStudyStep, Summary } from "../types";

export type QuickStudyPracticeItem = {
  id: string;
  title: string;
  done?: boolean;
  week?: number | null;
  course_id?: string | null;
  lesson_id?: string | null;
  scheduled_date?: string | null;
  created_at?: string | null;
};

export type QuickStudyTaskItem = {
  id: string;
  title: string;
  minutes: number;
  done?: boolean;
  date?: string | null;
  course_id?: string | null;
  lesson_id?: string | null;
};

export type QuickStudyMistakeItem = {
  id: string;
  title: string;
  topic?: string;
  resolved?: boolean;
  course_id?: string | null;
  next_review?: string | null;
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
    completed?: boolean | string | null;
  } | null;
  dueCards?: number;
  pendingPractice?: QuickStudyPracticeItem[];
  unresolvedMistakes?: QuickStudyMistakeItem[];
  revisitLessons?: { id: string; course_id: string; title: string }[];
  todayTasks?: QuickStudyTaskItem[];
};

export function clampStudyMinutes(raw: number): number {
  if (!Number.isFinite(raw)) return 30;
  return Math.max(5, Math.min(240, Math.round(raw)));
}

function compareText(a?: string | null, b?: string | null): number {
  return (a || "").localeCompare(b || "");
}

function compareOptionalDate(a?: string | null, b?: string | null): number {
  if (a && b) return a.localeCompare(b);
  if (a) return -1;
  if (b) return 1;
  return 0;
}

function dedupeById<T extends { id: string }>(items: T[]): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const item of items) {
    if (!item?.id || seen.has(item.id)) continue;
    seen.add(item.id);
    out.push(item);
  }
  return out;
}

function practiceBucket(
  item: QuickStudyPracticeItem,
  currentCourseId?: string | null,
  currentLessonId?: string | null,
  today?: string,
): number {
  const hasDate = Boolean(item.scheduled_date);
  const isOverdue = Boolean(today && hasDate && item.scheduled_date! < today);
  const isDueToday = Boolean(today && hasDate && item.scheduled_date! === today);
  const isFuture = Boolean(today && hasDate && item.scheduled_date! > today);
  const matchesLesson = Boolean(currentLessonId && item.lesson_id === currentLessonId);
  const matchesCourse = Boolean(currentCourseId && item.course_id === currentCourseId);

  // Strict tier ordering: overdue -> due today -> unscheduled -> future.
  // Future work can never tie with or displace overdue/due/unscheduled work.
  if (isOverdue) return matchesLesson ? 0 : matchesCourse ? 1 : 2;
  if (isDueToday) return matchesLesson ? 3 : matchesCourse ? 4 : 5;
  if (!isFuture) return matchesLesson ? 6 : matchesCourse ? 7 : 8;
  return matchesLesson ? 9 : matchesCourse ? 10 : 11;
}

function rankPractice(
  items: QuickStudyPracticeItem[],
  currentCourseId?: string | null,
  currentLessonId?: string | null,
  today?: string,
): QuickStudyPracticeItem[] {
  const open = dedupeById(items.filter((item) => !item.done));
  return open.sort((a, b) => {
    const bucketDiff =
      practiceBucket(a, currentCourseId, currentLessonId, today) -
      practiceBucket(b, currentCourseId, currentLessonId, today);
    if (bucketDiff !== 0) return bucketDiff;
    const dateDiff = compareOptionalDate(a.scheduled_date, b.scheduled_date);
    if (dateDiff !== 0) return dateDiff;
    const week = (inferExerciseWeek(a) ?? 0) - (inferExerciseWeek(b) ?? 0);
    if (week) return week;
    const createdDiff = compareOptionalDate(a.created_at, b.created_at);
    if (createdDiff !== 0) return createdDiff;
    const titleDiff = compareText(a.title, b.title);
    if (titleDiff !== 0) return titleDiff;
    return compareText(a.id, b.id);
  });
}

function rankTasks(
  items: QuickStudyTaskItem[],
  currentCourseId?: string | null,
  currentLessonId?: string | null,
  today?: string,
): QuickStudyTaskItem[] {
  const eligible = dedupeById(
    items.filter((t) => {
      if (t.done) return false;
      if (today && t.date && t.date > today) return false;
      return true;
    }),
  );
  const score = (t: QuickStudyTaskItem) => {
    const isOverdue = Boolean(today && t.date && t.date < today);
    const isToday = Boolean(today && t.date && t.date === today);
    if (isOverdue) return 0;
    if (isToday && currentLessonId && t.lesson_id === currentLessonId) return 1;
    if (isToday && currentCourseId && t.course_id === currentCourseId) return 2;
    if (isToday) return 3;
    return 4;
  };
  return eligible.sort((a, b) => {
    const scoreDiff = score(a) - score(b);
    if (scoreDiff !== 0) return scoreDiff;
    const dateDiff = compareOptionalDate(a.date, b.date);
    if (dateDiff !== 0) return dateDiff;
    const titleDiff = compareText(a.title, b.title);
    if (titleDiff !== 0) return titleDiff;
    return compareText(a.id, b.id);
  });
}

function rankMistakes(
  items: QuickStudyMistakeItem[],
  currentCourseId?: string | null,
  today?: string,
): QuickStudyMistakeItem[] {
  const eligible = dedupeById(items.filter((m) => !m.resolved));
  const score = (m: QuickStudyMistakeItem) => {
    const isOverdue = Boolean(today && m.next_review && m.next_review < today);
    const isDueToday = Boolean(today && m.next_review && m.next_review === today);
    const isFuture = Boolean(today && m.next_review && m.next_review > today);
    const matchesCourse = Boolean(currentCourseId && m.course_id === currentCourseId);
    if (isOverdue) return matchesCourse ? 0 : 1;
    if (isDueToday) return matchesCourse ? 2 : 3;
    if (!isFuture) return matchesCourse ? 4 : 5;
    return matchesCourse ? 6 : 7;
  };
  return eligible.sort((a, b) => {
    const scoreDiff = score(a) - score(b);
    if (scoreDiff !== 0) return scoreDiff;
    const dateDiff = compareOptionalDate(a.next_review, b.next_review);
    if (dateDiff !== 0) return dateDiff;
    const titleDiff = compareText(a.title, b.title);
    if (titleDiff !== 0) return titleDiff;
    return compareText(a.id, b.id);
  });
}

/**
 * Deterministic Quick Study planner — zero AI calls, grounded strictly in real workspace data.
 */
export function buildQuickStudyPlan(input: QuickStudyInput): QuickStudyStep[] {
  const total = clampStudyMinutes(input.targetMinutes);
  const steps: QuickStudyStep[] = [];
  const seenStepIds = new Set<string>();
  let remaining = total;

  const push = (step: Omit<QuickStudyStep, "done">) => {
    if (seenStepIds.has(step.id)) return;
    const mins = Math.max(1, Math.min(remaining, Math.round(step.minutes)));
    if (mins <= 0 || remaining <= 0) return;
    seenStepIds.add(step.id);
    steps.push({ ...step, minutes: mins, done: false });
    remaining -= mins;
  };

  const today = input.today;
  const hasDueCards = (input.dueCards || 0) > 0;
  const activeLesson =
    input.currentCourse && input.currentLesson && !input.currentLesson.completed
      ? input.currentLesson
      : null;

  const sortedTasks = rankTasks(
    input.todayTasks || [],
    input.currentCourse?.id,
    activeLesson?.id,
    today,
  );
  const firstTask = sortedTasks[0];
  const revisit = dedupeById(input.revisitLessons || [])[0];

  const sortedMistakes = rankMistakes(
    input.unresolvedMistakes || [],
    input.currentCourse?.id,
    today,
  );
  const firstNonFutureMistake = sortedMistakes.find(
    (m) => !(today && m.next_review && m.next_review > today),
  );
  const hasPrimaryAlternatives = Boolean(
    activeLesson || revisit || firstTask || hasDueCards,
  );

  // Determine eligibility BEFORE selection so a future item can never hide an eligible item.
  const rankedPractice = rankPractice(
    input.pendingPractice || [],
    input.currentCourse?.id,
    activeLesson?.id,
    today,
  );
  const eligiblePractice = rankedPractice.filter(
    (item) => !(today && item.scheduled_date && item.scheduled_date > today),
  );
  const hasRelevantAlternatives = Boolean(
    hasPrimaryAlternatives || firstNonFutureMistake,
  );
  const firstPractice =
    eligiblePractice[0] ??
    (!hasRelevantAlternatives ? rankedPractice[0] : undefined);

  const firstMistake =
    firstNonFutureMistake ??
    (!hasPrimaryAlternatives && !firstPractice ? sortedMistakes[0] : undefined);

  // Compute balanced slices so short sessions (e.g., 5–15 min) never exceed targetMinutes.
  const cardSlice = hasDueCards
    ? Math.min(total >= 45 ? 10 : 5, Math.max(3, Math.round(total * 0.2)))
    : 0;
  const practiceSlice = firstPractice
    ? Math.min(total >= 60 ? 20 : total >= 30 ? 10 : 5, Math.max(4, Math.round(total * 0.3)))
    : 0;
  const mistakeSlice = firstMistake && total - cardSlice - practiceSlice >= 8
    ? Math.min(total >= 45 ? 10 : 5, Math.max(3, Math.round(total * 0.2)))
    : 0;

  // 1. Primary focus: Continue current incomplete lesson, revisit lesson, or overdue/today task.
  if (input.currentCourse && activeLesson && remaining > 0) {
    const leftSec = Math.max(
      0,
      (activeLesson.duration || 0) - (activeLesson.seconds || 0),
    );
    const estLessonMin = leftSec > 0 ? Math.max(5, Math.ceil(leftSec / 60)) : Math.round(total * 0.5);
    const reserved = cardSlice + practiceSlice + mistakeSlice;
    const lessonBudget = Math.max(
      Math.min(5, remaining),
      Math.min(estLessonMin, Math.max(1, total - reserved)),
    );
    push({
      id: "lesson-" + activeLesson.id,
      kind: "lesson",
      title: `Continue: ${activeLesson.title}`,
      subtitle: input.currentCourse.title,
      minutes: lessonBudget,
      href: `/courses/${input.currentCourse.id}/learn/${activeLesson.id}`,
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
    const fallbackTaskMin = firstTask.minutes > 0 ? firstTask.minutes : 15;
    push({
      id: "task-" + firstTask.id,
      kind: "task",
      title: firstTask.title,
      subtitle: isOverdue ? "Overdue task" : "From today’s plan",
      minutes: Math.min(fallbackTaskMin, Math.max(Math.min(5, remaining), total - cardSlice - practiceSlice)),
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
      href: "/revision?mode=due",
    });
  }

  // 3. Overdue or today's scheduled task (when a current/revisit lesson is already included)
  if (firstTask && remaining > 0 && steps.length < 4 && !seenStepIds.has("task-" + firstTask.id)) {
    const isOverdue = Boolean(today && firstTask.date && firstTask.date < today);
    if (!today || isOverdue || firstTask.date === today) {
      const taskMin = Math.min(
        firstTask.minutes > 0 ? firstTask.minutes : 5,
        Math.max(1, remaining - practiceSlice),
      );
      if (taskMin >= 3 && (!activeLesson || firstTask.lesson_id !== activeLesson.id)) {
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

  // 4. Eligible practice activity (future fallback only when no other relevant work exists)
  if (firstPractice && remaining > 0) {
    const isFuturePractice = Boolean(
      today && firstPractice.scheduled_date && firstPractice.scheduled_date > today,
    );
    const isOverduePractice = Boolean(
      today && firstPractice.scheduled_date && firstPractice.scheduled_date < today,
    );
    push({
      id: "practice-" + firstPractice.id,
      kind: "practice",
      title: `Practice: ${firstPractice.title}`,
      subtitle: isOverduePractice
        ? "Overdue practice"
        : isFuturePractice
          ? `Scheduled for ${firstPractice.scheduled_date}`
          : "Practice what you’ve learned",
      minutes: Math.min(practiceSlice || 10, remaining),
      href: "/practice?item=" + encodeURIComponent(firstPractice.id),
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
      href: "/mistakes?item=" + encodeURIComponent(firstMistake.id),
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
