export type SubjectKey =
  | "dsa"
  | "python"
  | "fastapi"
  | "databases"
  | "revision"
  | "programming"
  | "math"
  | "editing"
  | "photography"
  | "design"
  | "languages"
  | "science"
  | "humanities"
  | "default";

export interface SubjectAccent {
  key: SubjectKey;
  label: string;
  cssVar: string;
  tintVar: string;
  gradient: string;
}

const makeAccent = (key: SubjectKey, label: string, cssVar: string): SubjectAccent => ({
  key,
  label,
  cssVar,
  tintVar: `color-mix(in srgb, ${cssVar} 14%, transparent)`,
  gradient: `linear-gradient(135deg, color-mix(in srgb, ${cssVar} 22%, var(--surface)) 0%, var(--surface-secondary) 100%)`,
});

const SUBJECT_MAP: Record<SubjectKey, SubjectAccent> = {
  programming: makeAccent("programming", "Programming", "var(--subject-programming)"),
  math: makeAccent("math", "Mathematics", "var(--subject-math)"),
  editing: makeAccent("editing", "Video editing", "var(--subject-editing)"),
  photography: makeAccent("photography", "Photography", "var(--subject-photography)"),
  design: makeAccent("design", "Design", "var(--subject-design)"),
  languages: makeAccent("languages", "Languages", "var(--subject-languages)"),
  science: makeAccent("science", "Science", "var(--subject-science)"),
  humanities: makeAccent("humanities", "Humanities", "var(--subject-humanities)"),
  dsa: makeAccent("dsa", "DSA", "var(--subject-dsa)"),
  python: makeAccent("python", "Python", "var(--subject-python)"),
  fastapi: makeAccent("fastapi", "FastAPI", "var(--subject-fastapi)"),
  databases: makeAccent("databases", "Databases", "var(--subject-db)"),
  revision: makeAccent("revision", "Revision", "var(--subject-revision)"),
  default: {
    key: "default",
    label: "Course",
    cssVar: "var(--accent)",
    tintVar: "var(--accent-soft)",
    gradient:
      "linear-gradient(135deg, color-mix(in srgb, var(--accent) 14%, var(--surface)) 0%, var(--surface-secondary) 100%)",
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
  if (/\b(video|editing|premiere|davinci|resolve|color grading|film|cinema|montage|after effects)\b/.test(s)) {
    return "editing";
  }
  if (/\b(photo|photography|camera|exposure|lightroom|composition|portrait|lens|aperture)\b/.test(s)) {
    return "photography";
  }
  if (/\b(math|mathematics|calculus|algebra|geometry|statistics|probability|linear|equation)\b/.test(s)) {
    return "math";
  }
  if (/\b(design|ui|ux|figma|typography|branding|graphic|illustration|bezier|layout)\b/.test(s)) {
    return "design";
  }
  if (/\b(language|spanish|french|japanese|german|korean|chinese|mandarin|vocabulary|grammar|english)\b/.test(s)) {
    return "languages";
  }
  if (/\b(science|physics|chemistry|biology|neuroscience|astronomy|earth|anatomy|genetics)\b/.test(s)) {
    return "science";
  }
  if (/\b(history|literature|philosophy|writing|psychology|economics|humanities|art history|music)\b/.test(s)) {
    return "humanities";
  }
  if (/\b(code|coding|programming|javascript|typescript|react|rust|go|java|cpp|web dev|software)\b/.test(s)) {
    return "programming";
  }
  return "default";
}

export function getSubjectAccent(title?: string | null, category?: string | null): SubjectAccent {
  const fromCategory = resolveSubjectKey(category);
  if (fromCategory !== "default") return SUBJECT_MAP[fromCategory];
  return SUBJECT_MAP[resolveSubjectKey(title)];
}
