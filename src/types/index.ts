export type Item = {
  id: string;
  title: string;
  created_at: string;
  updated_at: string;
};
export type UnderstandingLevel =
  | "revisit"
  | "partial"
  | "understood"
  | "independent";
export type Progress = {
  seconds: number;
  completed: string | null;
  accessed: string;
  ended: boolean;
  understanding?: UnderstandingLevel | null;
};
export type Lesson = Item & {
  module_id: string;
  url: string;
  kind: string;
  description: string;
  duration: number;
  difficulty: string;
  objectives: string;
  required: boolean;
  start: number;
  end: number;
  creator: string;
  original?: string;
  video_id?: string;
  thumbnail?: string;
  embeddable?: boolean;
  progress?: Progress;
};
export type Module = Item & { description?: string; lessons: Lesson[] };
export type Course = Item & {
  category: string;
  cover: string;
  playlistThumbnail?: string;
  usePlaylistCover?: boolean;
  archived: boolean;
  difficulty: string;
  tags: string;
  description: string;
  objectives: string;
  prerequisites: string;
  deadline: string | null;
  version: number;
  accessed?: string;
};
export type Summary = Course & {
  lastLessonId?: string;
  moduleCount?: number;
  total: number;
  done: number;
  duration: number;
  remaining: number;
  count: number;
};
export type Full = Course & { modules: Module[] };
export type PathEntryMeta = {
  course_id: string;
  required: boolean;
  prerequisites: string[];
};
export type MilestoneItem = { id: string; title: string; done: boolean; topic?:string; objective?:string; course_id?:string; deadline?:string };
export type Path = Item & {
  description: string;
  courses: string[];
  entries?: PathEntryMeta[];
  prerequisites: string;
  milestones: string;
  milestones_list?: MilestoneItem[];
  deadline: string | null;
  archived?: boolean;
};
export type Note = Item & {
  body: string;
  pinned: boolean;
  tags: string;
  lesson_id: string | null;
  course_id?: string;
};
export type Resource = Item & {
  url: string;
  kind: string;
  tags: string;
  collection: string;
  description: string;
  favorite: boolean;
  accessed: string | null;
  lessons: string[];
};
export type ChecklistItem = { id: string; text: string; done: boolean };
export type PracticeItem = Item & {
  scheduled_date?: string | null;
  week?: number | null;
  kind: string;
  explanation: string;
  done: boolean;
  lesson_id: string | null;
  module_id: string | null;
  course_id?: string | null;
  topic: string;
  options: string[];
  has_answer?: boolean;
  correct_answer?: string;
  language: string;
  starter_code: string;
  examples: string;
  constraints: string;
  draft_code: string;
  checklist: ChecklistItem[];
};
export type AttemptItem = {
  id: string;
  practice_id: string;
  answer: string;
  correct: boolean | null;
  feedback: string;
  created_at: string;
};
export type Deck = Item & {
  description: string;
  course_id: string | null;
  tags: string;
};
export type Flashcard = {
  id: string;
  deck_id: string;
  lesson_id: string | null;
  note_id: string | null;
  course_id?: string | null;
  kind: "qa" | "code" | "concept";
  front: string;
  back: string;
  code_language: string;
  ease_factor: number;
  interval: number;
  repetitions: number;
  lapses: number;
  due_date: string;
  suspended: boolean;
  created_at: string;
  updated_at: string;
};
export type CardReview = {
  id: string;
  card_id: string;
  deck_id: string;
  rating: "again" | "hard" | "good" | "easy";
  previous_interval: number;
  new_interval: number;
  ease_factor: number;
  reviewed_at: string;
};
export type AnalyticsData = {
  days: Record<string, number>;
  planned_days: Record<string, number>;
  sessions: number;
  actual_total_seconds: number;
  planned_total_minutes: number;
  estimated_remaining_seconds: number;
  weekly_seconds: number;
  streak_days: number;
  longest_streak: number;
  lessons: number;
  practice: number;
  practice_total: number;
  objective_attempts: number;
  practice_accuracy: number | null;
  topic_mastery: {
    topic: string;
    attempts: number;
    correct: number;
    accuracy: number;
  }[];
  due_cards: number;
  total_cards: number;
  reviews_total: number;
  review_retention: number | null;
  review_days: Record<string, { count: number; passed: number }>;
  difficult_lessons: {
    id: string;
    title: string;
    course_id: string;
    bookmarked: boolean;
    note_count: number;
    failed_attempts: number;
  }[];
  recent: (Lesson & { course_id: string })[];
  recent_resources: Resource[];
  recent_notes: Item[];
  recent_bookmarks: (Item & {course_id:string;lesson_id:string})[];
  next_review?: string;
  course_time?: { course_id: string; title: string; seconds: number; archived: boolean }[];
  unattributed_seconds?: number;
};
export type SequenceMode = "parallel" | "prerequisites" | "strict";
export type PlannedItem = {
  blockId?: string;
  slot?: number;
  title: string;
  lesson_id: string | null;
  course_id?: string | null;
  date: string;
  minutes: number;
  kind: string;
  reason?: string;
};
export type PlannerPreview = {
  capacity: Record<string,number>;
  replaceIds: string[];
  fingerprint: string;
  items: PlannedItem[];
  warnings: string[];
  unrealistic: boolean;
  required_minutes: number;
  available_minutes: number;
  skipped_completed: number;
  skipped_scheduled: number;
  skipped_optional?: number;
  allocated_minutes?: number;
  unused_capacity_minutes?: number;
  unused_reason?: string;
  revision_minutes?: number;
  available_lesson_minutes?: number;
  sequence_mode?: SequenceMode;
};

export type PracticeScheduleBatchResult = {
  scheduled: string[];
  skipped: Array<{ id: string; reason: string }>;
  failed: Array<{ id: string; reason: string }>;
};

export function progress(lessons: Lesson[]) {
  const required = lessons.filter((l) => l.required);
  const done = required.filter((l) => Boolean(l.progress?.completed)).length;
  const total = required.length;
  const rawPct = total > 0 ? Math.round((100 * done) / total) : 0;
  return {
    done,
    total,
    percent: Number.isFinite(rawPct) ? Math.max(0, Math.min(100, rawPct)) : 0,
  };
}
export function latest(c: Full) {
  const lessons = c.modules.flatMap((m) => m.lessons);
  return (
    lessons
      .filter((l) => l.progress?.accessed)
      .sort((a, b) =>
        b.progress!.accessed.localeCompare(a.progress!.accessed),
      )[0] || lessons[0]
  );
}
export type MistakeCategory =
  | "Conceptual misunderstanding"
  | "Incorrect approach"
  | "Implementation mistake"
  | "Syntax error"
  | "Missed edge case"
  | "Time complexity"
  | "Calculation error"
  | "Other";
export type MistakeItem = Item & {
  question: string;
  attempted_answer: string;
  correct_answer: string;
  explanation: string;
  category: MistakeCategory;
  custom_category: string;
  course_id: string | null;
  lesson_id: string | null;
  practice_id: string | null;
  topic: string;
  difficulty: string;
  confidence: "low" | "medium" | "high";
  next_review: string | null;
  resolved: boolean;
  fingerprint: string;
};
export type FeedbackCategory =
  | "Bug"
  | "Confusing interaction"
  | "Missing feature"
  | "Performance problem"
  | "Visual problem"
  | "General suggestion";
export type FeedbackPriority = "low" | "medium" | "high";
export type BetaFeedbackItem = Item & {
  description: string;
  category: FeedbackCategory;
  priority: FeedbackPriority;
  route: string;
  repro_steps: string;
  resolved: boolean;
};
export type QuickStudyActivityKind =
  | "lesson"
  | "practice"
  | "revision"
  | "mistakes"
  | "task"
  | "notes";
export type QuickStudyStep = {
  id: string;
  kind: QuickStudyActivityKind;
  title: string;
  subtitle: string;
  minutes: number;
  href: string;
  done: boolean;
};
export function safeHref(raw?: string | null): string | undefined {
  if (!raw) return undefined;
  if (raw.startsWith("#") || raw.startsWith("/")) return raw;
  try {
    const u = new URL(raw);
    return u.protocol === "http:" || u.protocol === "https:" ? u.href : undefined;
  } catch {
    return undefined;
  }
}
