export type SubjectKey =
  | "dsa"
  | "python"
  | "fastapi"
  | "databases"
  | "revision"
  | "default";

export interface SubjectAccent {
  key: SubjectKey;
  label: string;
  cssVar: string;
  tintVar: string;
}

const SUBJECT_MAP: Record<SubjectKey, SubjectAccent> = {
  dsa: {
    key: "dsa",
    label: "DSA",
    cssVar: "var(--subject-dsa)",
    tintVar: "color-mix(in srgb, var(--subject-dsa) 14%, transparent)",
  },
  python: {
    key: "python",
    label: "Python",
    cssVar: "var(--subject-python)",
    tintVar: "color-mix(in srgb, var(--subject-python) 14%, transparent)",
  },
  fastapi: {
    key: "fastapi",
    label: "FastAPI",
    cssVar: "var(--subject-fastapi)",
    tintVar: "color-mix(in srgb, var(--subject-fastapi) 14%, transparent)",
  },
  databases: {
    key: "databases",
    label: "Databases",
    cssVar: "var(--subject-db)",
    tintVar: "color-mix(in srgb, var(--subject-db) 14%, transparent)",
  },
  revision: {
    key: "revision",
    label: "Revision",
    cssVar: "var(--subject-revision)",
    tintVar: "color-mix(in srgb, var(--subject-revision) 14%, transparent)",
  },
  default: {
    key: "default",
    label: "Course",
    cssVar: "var(--primary)",
    tintVar: "var(--secondary)",
  },
};

export function resolveSubjectKey(text?: string | null): SubjectKey {
  if (!text) return "default";
  const s = text.toLowerCase();
  if (/\b(dsa|algorithm|algorithms|striver|a2z|leetcode|data structure|graph|tree|dp)\b/.test(s)) {
    return "dsa";
  }
  if (/\b(python|corey|schafer|django|flask|pandas|numpy)\b/.test(s)) {
    return "python";
  }
  if (/\b(fastapi|api|rest|backend|backend engineering|openapi|pydantic)\b/.test(s)) {
    return "fastapi";
  }
  if (/\b(database|databases|sql|postgres|postgresql|mysql|mongodb|redis|firestore|dbms)\b/.test(s)) {
    return "databases";
  }
  if (/\b(revision|flashcard|review|recall|spaced)\b/.test(s)) {
    return "revision";
  }
  return "default";
}

export function getSubjectAccent(title?: string | null, category?: string | null): SubjectAccent {
  const fromCategory = resolveSubjectKey(category);
  if (fromCategory !== "default") return SUBJECT_MAP[fromCategory];
  return SUBJECT_MAP[resolveSubjectKey(title)];
}
