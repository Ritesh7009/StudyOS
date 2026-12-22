export type Item = {
  id: string;
  title: string;
  created_at: string;
  updated_at: string;
};
export type Progress = {
  seconds: number;
  completed: string | null;
  accessed: string;
  ended: boolean;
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
export type Module = Item & { lessons: Lesson[] };
export type Course = Item & {
  category: string;
  cover: string;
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
  total: number;
  done: number;
  duration: number;
  remaining: number;
  count: number;
};
export type Full = Course & { modules: Module[] };
export type Path = Item & {
  courses: string[];
  prerequisites: string;
  milestones: string;
  deadline: string | null;
};
export type Note = Item & {
  body: string;
  pinned: boolean;
  tags: string;
  lesson_id: string | null;
  course_id?: string;
};
export function progress(lessons: Lesson[]) {
  const required = lessons.filter((l) => l.required);
  const done = required.filter((l) => l.progress?.completed).length;
  return {
    done,
    total: required.length,
    percent: Math.round((100 * done) / (required.length || 1)),
  };
}
export function latest(c: Full) {
  const lessons = c.modules.flatMap((m) => m.lessons);
  return (
    lessons
      .filter((l) => l.progress)
      .sort((a, b) =>
        b.progress!.accessed.localeCompare(a.progress!.accessed),
      )[0] || lessons[0]
  );
}
