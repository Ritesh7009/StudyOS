import { allocations, fillBlocks, capacityError, checkPrerequisiteOrder, findMissingPrerequisites, interleaveByCourse, type Allocation } from "../lib/plan";
import type { PlannerPreview, PlannedItem, PracticeScheduleBatchResult, SequenceMode } from "../types";
import { preferencePatch, readPreferences } from "../lib/preferences";
import { studyToday, setStudyZone } from "../lib/date";
import { archivedCourseIds, countsTowardStudy, inSchedule } from "../lib/workload";
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  runTransaction,
  limit,
  query,
  serverTimestamp,
  setDoc,
  startAfter,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type DocumentData,
  type Query,
  type QueryDocumentSnapshot,
  type QuerySnapshot,
} from "firebase/firestore";
import { readRoutineExport } from "../lib/routineAccess";
import { validateMcqOptions } from "../lib/validation";
import { parseDate, isRoutineOccurrence, overlaps, previewRoutine, timingPatch, validateRoutine, validateTiming, type Timing } from "../lib/studySchedule";
import { db } from "../lib/database";
import { auth, handleFirestoreError, OperationType } from "../lib/firebase";

const PYTHON_TEMPLATE_COURSES = [
  "Python Fundamentals",
  "Data Structures & Algorithms",
  "Git & Software Engineering Basics",
  "Object-Oriented & Functional Python",
  "HTTP, REST & Web Foundations",
  "FastAPI & Pydantic",
  "SQL & Relational Database Design",
  "AsyncIO & Concurrency",
  "Authentication & Web Security",
  "Testing with pytest",
  "Caching, Queues & Background Jobs",
  "Docker, Linux & CI/CD",
  "Observability & Cloud Deployment",
];

function uid(): string {
  const u = auth.currentUser?.uid;
  if (!u) throw new Error("Sign in required.");
  return u;
}

function makeId(): string {
  return crypto.randomUUID();
}

function iso(v: unknown): string {
  if (v instanceof Timestamp) return v.toDate().toISOString();
  if (typeof v === "string") return v;
  return new Date().toISOString();
}

function todayStr(): string {
  return studyToday();
}

function addDays(base: string, days: number): string {
  const d = new Date(base + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function clampStr(v: unknown, max: number, fallback = ""): string {
  return typeof v === "string" ? v.slice(0, max) : fallback;
}

function nonEmptyStr(
  v: unknown,
  max: number,
  fallbackOrLabel: string,
  useFallback = true,
): string {
  const trimmed = typeof v === "string" ? v.trim().slice(0, max) : "";
  if (trimmed) return trimmed;
  if (useFallback) return fallbackOrLabel;
  throw new Error(`${fallbackOrLabel} cannot be empty.`);
}

function safeHttpUrl(raw: unknown): string {
  const s = clampStr(raw, 2000).trim();
  if (!s) return "";
  try {
    const u = new URL(s);
    if (u.protocol !== "http:" && u.protocol !== "https:") {
      throw new Error("Only http:// and https:// URLs are allowed.");
    }
    return u.href;
  } catch {
    throw new Error("Enter a valid http:// or https:// URL.");
  }
}

function extractVideoId(rawUrl: string): string {
  try {
    const u = new URL(rawUrl.trim());
    if (u.hostname === "youtu.be" || u.hostname === "www.youtu.be") {
      const id = u.pathname.replace(/^\//, "").split("/")[0];
      return /^[A-Za-z0-9_-]{11}$/.test(id) ? id : "";
    }
    if (u.hostname === "youtube.com" || u.hostname.endsWith(".youtube.com")) {
      if (u.pathname === "/watch") {
        const id = u.searchParams.get("v") || "";
        return /^[A-Za-z0-9_-]{11}$/.test(id) ? id : "";
      }
      for (const prefix of ["/shorts/", "/embed/", "/live/"]) {
        if (u.pathname.startsWith(prefix)) {
          const id = u.pathname.slice(prefix.length).split("/")[0];
          return /^[A-Za-z0-9_-]{11}$/.test(id) ? id : "";
        }
      }
    }
  } catch {
    return "";
  }
  return "";
}

// Old task documents did not record their origin. Never infer it from a lesson link.
// New planner IDs carry an explicit namespace without changing existing Firestore schemas.
function generatedTask(id: string) {
  return /^plan-[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(id);
}

function mapDoc(id: string, d: DocumentData): Record<string, unknown> {
  return {
    ...d,
    id,
    created_at: iso(d.createdAt ?? d.created_at),
    updated_at: iso(d.updatedAt ?? d.updated_at),
    course_id: d.courseId ?? d.course_id ?? null,
    module_id: d.moduleId ?? d.module_id ?? null,
    lesson_id: d.lessonId ?? d.lesson_id ?? null,
    note_id: d.noteId ?? d.note_id ?? null,
    deck_id: d.deckId ?? d.deck_id ?? null,
    card_id: d.cardId ?? d.card_id ?? null,
    practice_id: d.practiceId ?? d.practice_id ?? null,
    reviewed_at: d.reviewedAt ? iso(d.reviewedAt) : d.reviewed_at,
  };
}

function userCol(userId: string, name: string) {
  return collection(db, "users", userId, name);
}

function userDoc(userId: string, name: string, id: string) {
  return doc(db, "users", userId, name, id);
}

// Only read-only views share snapshots. Destructive operations and exports always read fresh.
const snapshots = new Map<string, { expires: number; value: Promise<Record<string, unknown>[]> }>();
const lessonCourseCache = new Map<string, string>();
const MAX_LESSON_COURSE_CACHE = 2_000;
function rememberLessonCourse(userId: string, lessonId: string, courseId: string) {
  const key = `${userId}:${lessonId}`;
  if (!lessonCourseCache.has(key) && lessonCourseCache.size >= MAX_LESSON_COURSE_CACHE) {
    const oldest = lessonCourseCache.keys().next().value;
    if (oldest !== undefined) lessonCourseCache.delete(oldest);
  }
  lessonCourseCache.set(key, courseId);
}
export function clearStudyCache() {
  snapshots.clear();
  lessonCourseCache.clear();
}
export const readMetrics = { documents: 0, queries: 0, lessons: 0 };
function shared(userId: string, name: string, loader: () => Promise<Record<string, unknown>[]>) {
  const key = userId + "/" + name;
  const hit = snapshots.get(key);
  if (hit && hit.expires > Date.now()) return hit.value;
  const value = loader();
  snapshots.set(key, { value, expires: Date.now() + 30000 });
  void value.catch(() => { if (snapshots.get(key)?.value === value) snapshots.delete(key); });
  return value;
}
function view(userId: string, name: string) {
  return shared(userId, name, () => listAllCol(userId, name));
}
function moduleView(userId: string, id: string) {
  return shared(userId, "modules/" + id, () => listAllSubCol(userId, "courses", id, "modules"));
}
function lessonView(userId: string, id: string) {
  return shared(userId, "lessons/" + id, () => listAllSubCol(userId, "courses", id, "lessons"));
}

function attemptView(userId: string, id: string) {
  return shared(userId, "attempts/" + id, () => listAllSubCol(userId, "practice", id, "attempts"));
}

async function listAllCol(
  userId: string,
  name: string,
  pageSize = 500,
): Promise<Record<string, unknown>[]> {
  const path = `users/${userId}/${name}`;
  const out: Record<string, unknown>[] = [];
  let cursor: QueryDocumentSnapshot<DocumentData> | null = null;
  try {
    while (true) {
      const q: Query<DocumentData> = cursor
        ? query(
            userCol(userId, name),
            where("ownerId", "==", userId),
            startAfter(cursor),
            limit(pageSize),
          )
        : query(
            userCol(userId, name),
            where("ownerId", "==", userId),
            limit(pageSize),
          );
      const snap: QuerySnapshot<DocumentData> = await getDocs(q);
      readMetrics.queries++;
      readMetrics.documents += snap.size;
      if (path.endsWith("/lessons")) readMetrics.lessons += snap.size;
      if (snap.empty) break;
      for (const d of snap.docs) out.push(mapDoc(d.id, d.data()));
      if (snap.docs.length < pageSize) break;
      cursor = snap.docs[snap.docs.length - 1];
    }
    return out;
  } catch (e) {
    handleFirestoreError(e, OperationType.LIST, path);
  }
}

async function listAllSubCol(
  userId: string,
  parentCol: string,
  parentId: string,
  subName: string,
  pageSize = 500,
): Promise<Record<string, unknown>[]> {
  const path = `users/${userId}/${parentCol}/${parentId}/${subName}`;
  const out: Record<string, unknown>[] = [];
  let cursor: QueryDocumentSnapshot<DocumentData> | null = null;
  try {
    while (true) {
      const colRef = collection(db, "users", userId, parentCol, parentId, subName);
      const q: Query<DocumentData> = cursor
        ? query(colRef, where("ownerId", "==", userId), startAfter(cursor), limit(pageSize))
        : query(colRef, where("ownerId", "==", userId), limit(pageSize));
      const snap: QuerySnapshot<DocumentData> = await getDocs(q);
      readMetrics.queries++;
      readMetrics.documents += snap.size;
      if (path.endsWith("/lessons")) readMetrics.lessons += snap.size;
      if (snap.empty) break;
      for (const d of snap.docs) out.push(mapDoc(d.id, d.data()));
      if (snap.docs.length < pageSize) break;
      cursor = snap.docs[snap.docs.length - 1];
    }
    return out;
  } catch (e) {
    handleFirestoreError(e, OperationType.LIST, path);
  }
}

const processedImportKeys = new Map<
  string,
  { course_id: string; module_id: string; count: number; skipped?: number; first_lesson_id?: string | null }
>();
const inFlightImports = new Map<string, Promise<ImportCourseResult>>();

type BatchOp =
  | { type: "set"; ref: ReturnType<typeof doc>; data: Record<string, unknown> }
  | { type: "update"; ref: ReturnType<typeof doc>; data: Record<string, unknown> }
  | { type: "delete"; ref: ReturnType<typeof doc> };

async function commitOps(ops: BatchOp[], chunkSize = 400): Promise<void> {
  for (let i = 0; i < ops.length; i += chunkSize) {
    const batch = writeBatch(db);
    for (const op of ops.slice(i, i + chunkSize)) {
      if (op.type === "set") batch.set(op.ref, op.data);
      else if (op.type === "update") batch.update(op.ref, op.data);
      else batch.delete(op.ref);
    }
    await batch.commit();
    clearStudyCache();
  }
}

const VALID_COVERS = new Set(["Alpine", "Forest", "Dusk", "Slate"]);
const VALID_DIFFICULTIES = new Set(["Beginner", "Intermediate", "Advanced", "Mixed"]);

function validCover(v: unknown): string {
  const s = typeof v === "string" ? v : "";
  return VALID_COVERS.has(s) ? s : "Alpine";
}

function validDifficulty(v: unknown): string {
  const s = typeof v === "string" ? v : "";
  return VALID_DIFFICULTIES.has(s) ? s : "Beginner";
}

function copyTitle(base: unknown, max: number): string {
  const raw = clampStr(base, max, "Untitled").trim() || "Untitled";
  const suffix = " (Copy)";
  return raw.length + suffix.length <= max
    ? raw + suffix
    : raw.slice(0, max - suffix.length).trimEnd() + suffix;
}

async function commitOpsWithProgress(
  ops: BatchOp[],
  onProgress?: (label: string, percent: number) => void,
  label = "Updating records…",
  chunkSize = 400,
) {
  if (!ops.length) return;
  const total = ops.length;
  for (let i = 0; i < total; i += chunkSize) {
    const slice = ops.slice(i, i + chunkSize);
    const batch = writeBatch(db);
    for (const op of slice) {
      if (op.type === "set") batch.set(op.ref, op.data);
      else if (op.type === "update") batch.update(op.ref, op.data);
      else batch.delete(op.ref);
    }
    await batch.commit();
    clearStudyCache();
    onProgress?.(label, Math.min(100, Math.round(((i + slice.length) / total) * 100)));
  }
}

function buildLessonRefCleanupOps(
  userId: string,
  removedLessonIds: Set<string>,
  opts: {
    tasks: Record<string, unknown>[];
    resources: Record<string, unknown>[];
    notes: Record<string, unknown>[];
    bookmarks: Record<string, unknown>[];
    progress: Record<string, unknown>[];
    clearCourseId?: string;
  },
): BatchOp[] {
  const ops: BatchOp[] = [];
  for (const t of opts.tasks) {
    const tid = String(t.id);
    const matchLesson = t.lessonId && removedLessonIds.has(String(t.lessonId));
    const matchCourse = opts.clearCourseId && t.courseId === opts.clearCourseId;
    if (matchLesson || matchCourse) {
      ops.push({ type: "delete", ref: userDoc(userId, "tasks", tid) });
    }
  }
  for (const r of opts.resources) {
    const list = Array.isArray(r.lessons) ? r.lessons.map(String) : [];
    const filtered = list.filter((id) => !removedLessonIds.has(id));
    if (filtered.length !== list.length) {
      ops.push({
        type: "update",
        ref: userDoc(userId, "resources", String(r.id)),
        data: { lessons: filtered.slice(0, 50), updatedAt: serverTimestamp() },
      });
    }
  }
  for (const n of opts.notes) {
    const matchLesson = Boolean(n.lessonId && removedLessonIds.has(String(n.lessonId)));
    const matchCourse = Boolean(opts.clearCourseId && n.courseId === opts.clearCourseId);
    if (matchLesson || matchCourse) {
      ops.push({
        type: "update",
        ref: userDoc(userId, "notes", String(n.id)),
        data: {
          lessonId: matchLesson ? null : (n.lessonId ?? null),
          ...(matchCourse ? { courseId: null } : {}),
          updatedAt: serverTimestamp(),
        },
      });
    }
  }
  for (const b of opts.bookmarks) {
    const bid = String(b.id);
    const matchLesson = removedLessonIds.has(bid) || (b.lessonId && removedLessonIds.has(String(b.lessonId)));
    const matchCourse = opts.clearCourseId && b.courseId === opts.clearCourseId;
    if (matchLesson || matchCourse) {
      ops.push({ type: "delete", ref: userDoc(userId, "bookmarks", bid) });
    }
  }
  for (const p of opts.progress) {
    const pid = String(p.id);
    const matchLesson = removedLessonIds.has(pid) || (p.lessonId && removedLessonIds.has(String(p.lessonId)));
    const matchCourse = opts.clearCourseId && p.courseId === opts.clearCourseId;
    if (matchLesson || matchCourse) {
      ops.push({ type: "delete", ref: userDoc(userId, "progress", pid) });
    }
  }
  return ops;
}

export async function deleteCourseCascade(
  courseId: string,
  onProgress?: (label: string, percent?: number) => void,
): Promise<{
  deleted_lessons: number;
  deleted_modules: number;
  cleaned_paths: number;
  deleted_tasks: number;
  unlinked_resources: number;
  detached_notes: number;
}> {
  const userId = uid();
  onProgress?.("Inspecting course dependencies…", 8);
  const [mods, lessons, paths, tasks, resources, notes, bookmarks, progressList, routines] =
    await Promise.all([
      listAllSubCol(userId, "courses", courseId, "modules"),
      listAllSubCol(userId, "courses", courseId, "lessons"),
      listAllCol(userId, "paths"),
      listAllCol(userId, "tasks"),
      listAllCol(userId, "resources"),
      listAllCol(userId, "notes"),
      listAllCol(userId, "bookmarks"),
      listAllCol(userId, "progress"),
      listAllCol(userId, "routines").catch((error: unknown) => {
        throw new Error("Course deletion stopped before any changes. Linked routines could not be checked. " + (error instanceof Error ? error.message : "Retry when connected."));
      }),
    ]);

  const removedLessonIds = new Set(lessons.map((l) => String(l.id)));

  // Step 1: Clean up references in paths, tasks, resources, notes, bookmarks, progress BEFORE deleting course doc
  const refOps: BatchOp[] = [];
  let cleanedPaths = 0;
  for (const routine of routines.filter(r => r.courseId === courseId)) {
    refOps.push({ type:"update", ref:userDoc(userId,"routines",String(routine.id)), data:{ courseId:null, archived:true, updatedAt:serverTimestamp() } });
  }
  for (const p of paths) {
    const coursesArr = Array.isArray(p.courses) ? p.courses.map(String) : [];
    const entriesArr = Array.isArray(p.entries)
      ? (p.entries as { course_id: string; required: boolean; prerequisites?: string[] }[])
      : [];
    const hadCourse = coursesArr.includes(courseId);
    const hadEntry = entriesArr.some(
      (e) => e.course_id === courseId || (e.prerequisites || []).includes(courseId),
    );
    const stages = Array.isArray(p.milestones_list) ? p.milestones_list : [];
    const linkedStage=stages.some(m=>m?.course_id===courseId);
    if (hadCourse || hadEntry || linkedStage) {
      cleanedPaths++;
      refOps.push({
        type: "update",
        ref: userDoc(userId, "paths", String(p.id)),
        data: {
          ...(linkedStage?{milestones_list:stages.map(m=>m?.course_id===courseId?{...m,course_id:""}:m)}:{}),
          courses: coursesArr.filter((id) => id !== courseId).slice(0, 50),
          entries: entriesArr
            .filter((e) => e.course_id !== courseId)
            .map((e) => ({
              ...e,
              prerequisites: (e.prerequisites || []).filter((id) => id !== courseId),
            }))
            .slice(0, 50),
          updatedAt: serverTimestamp(),
        },
      });
    }
  }

  const lessonRefOps = buildLessonRefCleanupOps(userId, removedLessonIds, {
    tasks,
    resources,
    notes,
    bookmarks,
    progress: progressList,
    clearCourseId: courseId,
  });

  const deletedTasks = tasks.filter(
    (t) => t.courseId === courseId || (t.lessonId && removedLessonIds.has(String(t.lessonId))),
  ).length;
  const unlinkedResources = resources.filter((r) => {
    const list = Array.isArray(r.lessons) ? r.lessons.map(String) : [];
    return list.some((id) => removedLessonIds.has(id));
  }).length;
  const detachedNotes = notes.filter(
    (n) => n.courseId === courseId || (n.lessonId && removedLessonIds.has(String(n.lessonId))),
  ).length;

  await commitOpsWithProgress(
    [...refOps, ...lessonRefOps],
    (label, pct) => onProgress?.(label, 10 + Math.round(pct * 0.4)),
    "Cleaning up linked references…",
  );

  // Step 2: Delete lessons and modules
  const contentOps: BatchOp[] = [];
  for (const l of lessons) {
    contentOps.push({
      type: "delete",
      ref: doc(db, "users", userId, "courses", courseId, "lessons", String(l.id)),
    });
  }
  for (const m of mods) {
    contentOps.push({
      type: "delete",
      ref: doc(db, "users", userId, "courses", courseId, "modules", String(m.id)),
    });
  }
  await commitOpsWithProgress(
    contentOps,
    (label, pct) => onProgress?.(label, 52 + Math.round(pct * 0.4)),
    "Removing modules and lessons…",
  );

  // Step 3: Delete course document LAST so retries can safely finish partial cleanup
  onProgress?.("Finalizing course removal…", 95);
  await deleteDoc(userDoc(userId, "courses", courseId));
  clearStudyCache();
  onProgress?.("Course deleted", 100);

  return {
    deleted_lessons: lessons.length,
    deleted_modules: mods.length,
    cleaned_paths: cleanedPaths,
    deleted_tasks: deletedTasks,
    unlinked_resources: unlinkedResources,
    detached_notes: detachedNotes,
  };
}

export async function deleteModuleCascade(
  courseId: string,
  moduleId: string,
  targetModuleId?: string | null,
  onProgress?: (label: string, percent?: number) => void,
): Promise<{ moved_lessons: number; deleted_lessons: number }> {
  const userId = uid();
  onProgress?.("Reading module structure…", 10);
  const [mods, lessons] = await Promise.all([
    listAllSubCol(userId, "courses", courseId, "modules"),
    listAllSubCol(userId, "courses", courseId, "lessons"),
  ]);
  const sortedMods = [...mods].sort(
    (a, b) => Number(a.position || 0) - Number(b.position || 0),
  );
  const modLessons = lessons
    .filter((l) => l.moduleId === moduleId)
    .sort((a, b) => Number(a.position || 0) - Number(b.position || 0));

  let movedLessons = 0;
  let deletedLessons = 0;
  const ops: BatchOp[] = [];

  if (targetModuleId) {
    if (targetModuleId === moduleId) {
      throw new Error("Choose a different destination module.");
    }
    if (!sortedMods.some((m) => String(m.id) === targetModuleId)) {
      throw new Error("Destination module was not found in this course.");
    }
    const existingTargetCount = lessons.filter((l) => l.moduleId === targetModuleId).length;
    modLessons.forEach((l, idx) => {
      ops.push({
        type: "update",
        ref: doc(db, "users", userId, "courses", courseId, "lessons", String(l.id)),
        data: {
          moduleId: targetModuleId,
          position: existingTargetCount + idx,
          updatedAt: serverTimestamp(),
        },
      });
    });
    movedLessons = modLessons.length;
  } else if (modLessons.length > 0) {
    onProgress?.("Cleaning up lesson references…", 28);
    const [tasks, resources, notes, bookmarks, progressList] = await Promise.all([
      listAllCol(userId, "tasks"),
      listAllCol(userId, "resources"),
      listAllCol(userId, "notes"),
      listAllCol(userId, "bookmarks"),
      listAllCol(userId, "progress"),
    ]);
    const removedIds = new Set(modLessons.map((l) => String(l.id)));
    ops.push(
      ...buildLessonRefCleanupOps(userId, removedIds, {
        tasks,
        resources,
        notes,
        bookmarks,
        progress: progressList,
      }),
    );
    for (const l of modLessons) {
      ops.push({
        type: "delete",
        ref: doc(db, "users", userId, "courses", courseId, "lessons", String(l.id)),
      });
    }
    deletedLessons = modLessons.length;
  }

  // Recalculate remaining module positions before deleting the module doc
  const remaining = sortedMods.filter((m) => String(m.id) !== moduleId);
  remaining.forEach((m, idx) => {
    if (Number(m.position) !== idx) {
      ops.push({
        type: "update",
        ref: doc(db, "users", userId, "courses", courseId, "modules", String(m.id)),
        data: { position: idx, updatedAt: serverTimestamp() },
      });
    }
  });

  await commitOpsWithProgress(
    ops,
    (label, pct) => onProgress?.(label, 35 + Math.round(pct * 0.55)),
    targetModuleId ? "Moving lessons…" : "Removing lessons…",
  );

  onProgress?.("Deleting module…", 95);
  await deleteDoc(doc(db, "users", userId, "courses", courseId, "modules", moduleId));
  onProgress?.("Done", 100);
  return { moved_lessons: movedLessons, deleted_lessons: deletedLessons };
}

export async function clearGeneratedTasks(): Promise<{ deleted: number }> {
  const userId = uid();
  // Read fresh before deleting: another device may just have paused a course.
  const [tasks, courses] = await Promise.all([listAllCol(userId, "tasks"), listAllCol(userId, "courses")]);
  const archived = archivedCourseIds(courses);
  const ops: BatchOp[] = tasks
    .filter(t => !t.done && inSchedule(t, archived) && generatedTask(String(t.id)))
    .map((t) => ({ type: "delete", ref: userDoc(userId, "tasks", String(t.id)) }));
  await commitOps(ops);
  return { deleted: ops.length };
}

export async function manageResourceCollection(
  oldName: string,
  newName: string | null,
): Promise<{ updated: number }> {
  const userId = uid();
  const resources = await listAllCol(userId, "resources");
  const nextVal = newName ? clampStr(newName.trim(), 80) : "";
  const ops: BatchOp[] = resources
    .filter((r) => String(r.collection || "") === oldName)
    .map((r) => ({
      type: "update",
      ref: userDoc(userId, "resources", String(r.id)),
      data: { collection: nextVal, updatedAt: serverTimestamp() },
    }));
  await commitOps(ops);
  return { updated: ops.length };
}

function computeSm2(
  rating: string,
  easeFactor: number,
  interval: number,
  repetitions: number,
  lapses: number,
) {
  const map: Record<string, number> = { again: 1, hard: 3, good: 4, easy: 5 };
  const q = map[rating];
  if (!q) throw new Error("Invalid SM-2 rating.");
  let ef = easeFactor;
  let reps = repetitions;
  let nextInterval = interval;
  let nextLapses = lapses;
  if (q < 3) {
    reps = 0;
    nextInterval = 1;
    nextLapses += 1;
    ef = Math.max(1.3, Math.round((ef - 0.2) * 100) / 100);
  } else {
    if (reps === 0) nextInterval = 1;
    else if (reps === 1) nextInterval = 6;
    else nextInterval = Math.max(1, Math.round(interval * ef));
    if (rating === "hard") nextInterval = Math.max(1, Math.round(nextInterval * 0.8));
    if (rating === "easy")
      nextInterval = Math.max(nextInterval + 1, Math.round(nextInterval * 1.3));
    reps += 1;
    const delta = 0.1 - (5 - q) * (0.08 + (5 - q) * 0.02);
    ef = Math.max(1.3, Math.round((ef + delta) * 100) / 100);
  }
  return {
    ease_factor: ef,
    interval: nextInterval,
    repetitions: reps,
    lapses: nextLapses,
    due_date: addDays(todayStr(), nextInterval),
  };
}

function topoSort(
  courseIds: string[],
  entries: { course_id: string; prerequisites?: string[] }[],
): { ordered: string[]; hadCycle: boolean } {
  const allowed = new Set(courseIds);
  const deps = new Map<string, Set<string>>();
  const next = new Map<string, string[]>();
  for (const id of courseIds) {
    deps.set(id, new Set());
    next.set(id, []);
  }
  for (const entry of entries) {
    if (!allowed.has(entry.course_id)) continue;
    for (const p of entry.prerequisites || []) {
      if (allowed.has(p) && p !== entry.course_id && !deps.get(entry.course_id)!.has(p)) {
        deps.get(entry.course_id)!.add(p);
        next.get(p)!.push(entry.course_id);
      }
    }
  }
  const indeg = new Map<string, number>();
  const queue: string[] = [];
  for (const id of courseIds) {
    const d = deps.get(id)!.size;
    indeg.set(id, d);
    if (d === 0) queue.push(id);
  }
  const ordered: string[] = [];
  while (queue.length) {
    const cur = queue.shift()!;
    ordered.push(cur);
    for (const n of next.get(cur) || []) {
      const rem = (indeg.get(n) || 1) - 1;
      indeg.set(n, rem);
      if (rem === 0) queue.push(n);
    }
  }
  if (ordered.length < courseIds.length) {
    return {
      ordered: [...ordered, ...courseIds.filter((x) => !ordered.includes(x))],
      hadCycle: true,
    };
  }
  return { ordered, hadCycle: false };
}

export async function ensureUserProfile(
  userId: string,
  name: string,
  email: string,
): Promise<void> {
  const ref = doc(db, "users", userId);
  let snap;
  try {
    snap = await getDoc(ref);
  } catch (e) {
    handleFirestoreError(e, OperationType.GET, `users/${userId}`);
  }
  if (auth.currentUser?.uid === userId) setStudyZone(snap.data()?.timezone);
  if (!snap.exists()) {
    try {
      await setDoc(ref, {
        ownerId: userId,
        name: clampStr(name || email.split("@")[0] || "Learner", 120),
        email: clampStr(email, 255),
        demo: false,
        daily: 60,
        days: [1, 2, 3, 4, 5],
        auto_complete: false,
        auto_next: false,
        theme: typeof window !== "undefined" && localStorage.theme === "light" ? "light" : "dark",
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (e) {
      handleFirestoreError(e, OperationType.WRITE, `users/${userId}`);
    }
  }
}

async function buildCourseFull(
  userId: string,
  courseId: string,
  reuse = false,
): Promise<Record<string, unknown> & { modules: Record<string, unknown>[] }> {
  const courseRef = userDoc(userId, "courses", courseId);
  let snap;
  try {
    snap = await getDoc(courseRef);
  } catch (e) {
    handleFirestoreError(e, OperationType.GET, `users/${userId}/courses/${courseId}`);
  }
  if (!snap.exists()) throw new Error("Course not found.");
  const [mods, lessons, progressList] = await Promise.all([
    reuse ? moduleView(userId, courseId) : listAllSubCol(userId, "courses", courseId, "modules"),
    reuse ? lessonView(userId, courseId) : listAllSubCol(userId, "courses", courseId, "lessons"),
    reuse ? view(userId, "progress") : listAllCol(userId, "progress"),
  ]);
  const progMap = new Map(progressList.map((p: Record<string, unknown>) => [String(p.id), p]));
  const sortedMods = mods.sort((a: Record<string, unknown>, b: Record<string, unknown>) => Number(a.position || 0) - Number(b.position || 0));
  const fullModules = sortedMods.map((m: Record<string, unknown>) => {
    const modLessons = lessons
      .filter((l: Record<string, unknown>) => l.moduleId === m.id)
      .sort((a: Record<string, unknown>, b: Record<string, unknown>) => Number(a.position || 0) - Number(b.position || 0))
      .map((l: Record<string, unknown>) => {
        const p = progMap.get(String(l.id)) as Record<string, unknown> | undefined;
        return {
          ...l,
          progress: p
            ? {
                seconds: Number(p.seconds || 0),
                ended: Boolean(p.ended),
                completed: (p.completed as string | null) || null,
                understanding: normalizeUnderstanding(p.understanding),
                accessed: String(p.accessed || ""),
              }
            : undefined,
        };
      });
    return { ...m, description: typeof m.description === "string" ? m.description : "", lessons: modLessons };
  });
  return { ...mapDoc(snap.id, snap.data()), modules: fullModules };
}

async function scheduledTasks(userId: string) {
  const [tasks, courses] = await Promise.all([view(userId, "tasks"), view(userId, "courses")]);
  const archived = archivedCourseIds(courses);
  return tasks.filter(t => inSchedule(t, archived));
}

async function listCoursesSummary(userId: string) {
  const [courses, progressList] = await Promise.all([
    view(userId, "courses"),
    view(userId, "progress"),
  ]);
  const progMap = new Map(progressList.map((p: Record<string, unknown>) => [String(p.id), p]));
  const summaries = await Promise.all(
    courses.map(async (c: Record<string, unknown>) => {
      const lessons = await lessonView(userId, String(c.id));
      const last = lessons.map(l => progMap.get(String(l.id)))
        .filter(p => p?.accessed)
        .sort((a, b) => String(b?.accessed).localeCompare(String(a?.accessed)))[0];
      const required = lessons.filter((l: Record<string, unknown>) => l.required !== false);
      const done = required.filter((l: Record<string, unknown>) => {
        const p = progMap.get(String(l.id)) as Record<string, unknown> | undefined;
        return Boolean(p?.completed);
      }).length;
      const duration = lessons.reduce((sum: number, l: Record<string, unknown>) => sum + Number(l.duration || 0), 0);
      const remaining = required.reduce((sum: number, l: Record<string, unknown>) => {
        const p = progMap.get(String(l.id)) as Record<string, unknown> | undefined;
        return p?.completed ? sum : sum + Number(l.duration || 0);
      }, 0);
      return {
        ...c,
        accessed: last?.accessed,
        id: String(c.id),
        lastLessonId: last?.id,
        total: required.length,
        done,
        duration,
        remaining,
        count: lessons.length,
      };
    }),
  );
  return summaries;
}

async function lookupLesson(userId: string, courseId: string, lessonId: string) {
  const snap = await getDoc(doc(db, "users", userId, "courses", courseId, "lessons", lessonId));
  if (!snap.exists()) {
    if (lessonCourseCache.get(`${userId}:${lessonId}`) === courseId) {
      lessonCourseCache.delete(`${userId}:${lessonId}`);
    }
    return null;
  }
  rememberLessonCourse(userId, lessonId, courseId);
  return { courseId, moduleId: String(snap.data().moduleId), lesson: mapDoc(lessonId, snap.data()) };
}

async function findCourseForLesson(userId: string, lessonId: string): Promise<{ courseId: string; moduleId: string; lesson: Record<string, unknown> } | null> {
  const cachedCourseId = lessonCourseCache.get(`${userId}:${lessonId}`);
  if (cachedCourseId) {
    const hit = await lookupLesson(userId, cachedCourseId, lessonId);
    if (hit) return hit;
  }
  const courses = (await listAllCol(userId, "courses")).filter(
    (c) => String(c.id) !== cachedCourseId,
  );
  // Check remaining courses in small parallel batches to cut round-trip latency without read spikes.
  const batchSize = 5;
  for (let i = 0; i < courses.length; i += batchSize) {
    const slice = courses.slice(i, i + batchSize);
    const results = await Promise.all(
      slice.map(async (c) => {
        const ref = doc(db, "users", userId, "courses", String(c.id), "lessons", lessonId);
        const snap = await getDoc(ref);
        if (!snap.exists()) return null;
        const data = snap.data();
        const courseId = String(c.id);
        rememberLessonCourse(userId, lessonId, courseId);
        return { courseId, moduleId: String(data.moduleId), lesson: mapDoc(snap.id, data) };
      }),
    );
    const found = results.find(Boolean);
    if (found) return found;
  }
  return null;
}

function playlistCover(source?: Record<string, unknown>) {
  const url = String(source?.playlistThumbnail || "");
  if (url.length > 1000 || !/^https:\/\/i\.ytimg\.com\/\S+$/.test(url)) return {};
  return {playlistThumbnail:url, usePlaylistCover:source?.usePlaylistCover !== false};
}

function normalizeUnderstanding(value: unknown): "revisit" | "partial" | "understood" | "independent" | null {
  return value === "revisit" || value === "partial" || value === "understood" || value === "independent"
    ? value
    : null;
}

function practiceView(p: Record<string, unknown>) {
  return { ...p, has_answer: Boolean(p.correct_answer) };
}

export async function firestoreRequest<T = unknown>(rawPath: string, method = "GET", body?: unknown): Promise<T> {
  if (method === "GET") return request<T>(rawPath, method, body);
  try {
    return await request<T>(rawPath, method, body);
  } finally {
    const domain = rawPath.replace(/^\/+/, "").split("/")[0];
    const collection = domain === "attempts" ? "practice" : domain;
    if (domain === "attempts") {
      const id = (body as {practice_id?: string})?.practice_id;
      snapshots.delete(auth.currentUser?.uid + "/attempts/" + id);
    }
    if (domain === "routines") snapshots.delete(auth.currentUser?.uid + "/tasks");
    if (["notes","resources","bookmarks","tasks","sessions","practice","preferences","decks","cards","paths","routines","mistakes","feedback"].includes(collection)) {
      snapshots.delete(auth.currentUser?.uid + "/" + collection);
      if (domain === "cards") snapshots.delete(auth.currentUser?.uid + "/card_reviews");
    } else if (rawPath.endsWith("/progress") || rawPath.endsWith("/understanding")) snapshots.delete(auth.currentUser?.uid + "/progress");
    else clearStudyCache();
  }
}

async function request<T>(
  rawPath: string,
  method = "GET",
  body?: unknown,
): Promise<T> {
  const userId = uid();
  const [cleanPath, queryStr = ""] = rawPath.replace(/^\/+/, "").split("?");
  const params = new URLSearchParams(queryStr);
  const seg = cleanPath.split("/").filter(Boolean);
  const data = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
  const nowIso = new Date().toISOString();
  const bounds = {courses:50, entries:50, milestones_list:50, lessons:50, options:10, checklist:50};
  for (const [key, max] of Object.entries(bounds)) {
    const value = data[key];
    if (["paths","practice","resources"].includes(seg[0]) && Array.isArray(value) && value.length > max)
      throw new Error("Too many " + key.replace("_", " ") + ". Maximum " + max + ". Nothing was saved.");
  }

  // Preferences & profile
  if (seg[0] === "preferences") {
    const ref = doc(db, "users", userId);
    if (method === "GET") {
      const snap = await getDoc(ref);
      const d = snap.data() || {};
      const prefs = readPreferences(d);
      if (auth.currentUser?.uid === userId) setStudyZone(prefs.timezone);
      return prefs as T;
    }
    if (method === "PATCH") {
      const parsed = preferencePatch.safeParse(data);
      if (!parsed.success) throw new Error("Choose 1–1440 minutes, at least one valid weekday and a valid timezone.");
      if (parsed.data.onboarding === "pending") {
        // A late setup request must never reopen a finished account.
        await runTransaction(db, async tx=>{
          const profile = await tx.get(ref);
          if (profile.exists() && !profile.get("onboarding"))
            tx.update(ref,{onboarding:"pending",updatedAt:serverTimestamp()});
        });
        return {ok:true} as T;
      }
      await updateDoc(ref, {
        ...parsed.data,
        updatedAt: serverTimestamp(),
      });
      return { ok: true } as T;
    }
  }

  if (seg[0] === "users" && seg[1] === "me") {
    if (seg[2] === "sessions") {
      if (method === "GET") {
        return [
          {
            id: auth.currentUser?.uid || "current",
            current: true,
            created_at: auth.currentUser?.metadata.lastSignInTime || nowIso,

          },
        ] as T;
      }
      throw new Error("Session management is unavailable.");
    }
    if (seg[2] === "export" && method === "GET") {
      const safeOptionalCol = async (name: string) => {
        try {
          return { items: await listAllCol(userId, name), warning: "", failed: false };
        } catch (err) {
          const code = String((err as { code?: unknown })?.code || "");
          const msg = String((err as Error)?.message || "");
          const lower = `${code} ${msg}`.toLowerCase();
          const reason =
            lower.includes("verify your email")
              ? "Verify your email address, then retry exporting."
              : lower.includes("permission")
                ? "We couldn't access this data right now. Sign in again or retry later."
                : lower.includes("offline") || lower.includes("unavailable") || lower.includes("could not reach")
                  ? "You appear to be offline. Check your connection and retry."
                  : "A temporary problem prevented exporting this data. Retry in a moment.";
          return {
            items: [] as Record<string, unknown>[],
            warning: `${name} could not be exported: ${reason}`,
            failed: true,
          };
        }
      };
      const [rawCourses, progress, paths, notes, bookmarks, resources, tasks, sessions, decks, cards, card_reviews, practice, routines, mistakesRes, feedbackRes] =
        await Promise.all([
          listAllCol(userId, "courses"),
          listAllCol(userId, "progress"),
          listAllCol(userId, "paths"),
          listAllCol(userId, "notes"),
          listAllCol(userId, "bookmarks"),
          listAllCol(userId, "resources"),
          listAllCol(userId, "tasks"),
          listAllCol(userId, "sessions"),
          listAllCol(userId, "decks"),
          listAllCol(userId, "cards"),
          listAllCol(userId, "card_reviews"),
          listAllCol(userId, "practice"),
          readRoutineExport(() => listAllCol(userId, "routines")),
          safeOptionalCol("mistakes"),
          safeOptionalCol("feedback"),
        ]);
      const courses = await Promise.all(
        rawCourses.map(async (c) => {
          const cid = String(c.id);
          const [mods, lessons] = await Promise.all([
            listAllSubCol(userId, "courses", cid, "modules"),
            listAllSubCol(userId, "courses", cid, "lessons"),
          ]);
          const sortedMods = mods
            .sort((a, b) => Number(a.position || 0) - Number(b.position || 0))
            .map((m) => ({
              ...m,
              description: typeof m.description === "string" ? m.description : "",
              lessons: lessons
                .filter((l) => l.moduleId === m.id)
                .sort((a, b) => Number(a.position || 0) - Number(b.position || 0)),
            }));
          const moduleIds = new Set(mods.map(m => m.id));
          const unassignedLessons = lessons.filter(l => !moduleIds.has(l.moduleId));
          return { ...c, modules: sortedMods, unassignedLessons };
        }),
      );
      const profile = (await getDoc(doc(db, "users", userId))).data() || {};
      const preferences = await request("preferences", "GET");
      const withAttempts = await Promise.all(practice.map(async p => ({
        ...p, attempts: await listAllSubCol(userId, "practice", String(p.id), "attempts"),
      })));
      const failedCollections = [
        mistakesRes.failed ? "mistakes" : "",
        feedbackRes.failed ? "feedback" : "",
        routines.routineExportWarning ? "routines" : "",
      ].filter(Boolean);
      const exportWarnings = [mistakesRes.warning, feedbackRes.warning].filter(Boolean);
      return {
        version: 3,
        profile,
        preferences,
        exported_at: nowIso,
        courses,
        progress,
        paths,
        notes,
        bookmarks,
        resources,
        tasks,
        ...routines,
        sessions,
        decks,
        cards,
        card_reviews,
        practice: withAttempts,
        mistakes: mistakesRes.items,
        feedback: feedbackRes.items,
        export_notes: {
          understanding_check_ins: "Stored on each progress document under the optional understanding field.",
          quick_study_records: "Active time logs are stored in sessions; ephemeral in-progress runner state is device-local.",
          ...(failedCollections.length ? { failed_collections: failedCollections } : {}),
          ...(exportWarnings.length ? { warnings: exportWarnings } : {}),
        },
      } as T;
    }
    if (method === "PATCH") {
      const ref = doc(db, "users", userId);
      const nextName =
        data.name !== undefined
          ? nonEmptyStr(data.name, 120, "Name", false)
          : undefined;
      await updateDoc(ref, {
        ...(nextName ? { name: nextName } : {}),
        updatedAt: serverTimestamp(),
      });
      return {
        user: {
          id: userId,
          name: nextName || auth.currentUser?.displayName || "Learner",
          email: auth.currentUser?.email || "",
          demo: false,
          youtube: false,
          emailVerified: Boolean(auth.currentUser?.emailVerified),
        },
      } as T;
    }
    if (method === "DELETE") throw new Error("Use account deletion in Settings.");
  }

  // Courses
  if (seg[0] === "courses") {
    if (seg.length === 1 && method === "GET") {
      const q = (params.get("q") || "").toLowerCase();
      const category = (params.get("category") || "").toLowerCase();
      const difficulty = params.get("difficulty") || "";
      const status = params.get("status") || "";
      const archived = params.get("archived") === "true";
      const offset = Math.max(0, Number(params.get("offset") || 0));
      const lim = Math.max(1, Number(params.get("limit") || Infinity));
      const sort = params.get("sort");
      let rows = await listCoursesSummary(userId);
      rows = rows.filter((c: Record<string, unknown>) => Boolean(c.archived) === archived);
      if (q) rows = rows.filter((c: Record<string, unknown>) => `${c.title} ${c.tags || ""}`.toLowerCase().includes(q));
      if (category) rows = rows.filter((c: Record<string, unknown>) => String(c.category || "").toLowerCase().includes(category));
      if (difficulty) rows = rows.filter((c: Record<string, unknown>) => c.difficulty === difficulty);
      if (status === "completed") rows = rows.filter((c: Record<string, unknown>) => Number(c.total) > 0 && Number(c.done) === Number(c.total));
      if (status === "started") rows = rows.filter((c: Record<string, unknown>) => c.accessed && Number(c.done) < Number(c.total));
      if (status === "new") rows = rows.filter((c: Record<string, unknown>) => !c.accessed);

      if (sort === "name") rows.sort((a: Record<string, unknown>, b: Record<string, unknown>) => String(a.title).localeCompare(String(b.title)));
      else if (sort === "date") rows.sort((a: Record<string, unknown>, b: Record<string, unknown>) => String(b.created_at).localeCompare(String(a.created_at)));
      else if (sort === "progress") {
        rows.sort((a: Record<string, unknown>, b: Record<string, unknown>) => {
          const pa = Number(a.total) ? Number(a.done) / Number(a.total) : -1;
          const pb = Number(b.total) ? Number(b.done) / Number(b.total) : -1;
          return pb - pa;
        });
      } else {
        rows.sort((a: Record<string, unknown>, b: Record<string, unknown>) => String(b.accessed || "").localeCompare(String(a.accessed || "")) || String(b.updated_at).localeCompare(String(a.updated_at)));
      }
      const page = rows.slice(offset, offset + lim);
      if (params.get("modules") === "true") {
        return await Promise.all(page.map(async row => ({
          ...row, moduleCount:(await moduleView(userId, row.id)).length,
        }))) as T;
      }
      return page as T;
    }
    if (seg.length === 1 && method === "POST") {
      const id = makeId();
      const payload = {
        ownerId: userId,
        title: nonEmptyStr(data.title, 200, "Course title", false),
        description: clampStr(data.description, 5000),
        category: clampStr(data.category, 80, "General"),
        cover: ["Alpine", "Forest", "Dusk", "Slate"].includes(String(data.cover)) ? String(data.cover) : "Alpine",
        difficulty: ["Beginner", "Intermediate", "Advanced", "Mixed"].includes(String(data.difficulty)) ? String(data.difficulty) : "Beginner",
        tags: clampStr(data.tags, 255),
        objectives: clampStr(data.objectives, 2000),
        prerequisites: clampStr(data.prerequisites, 2000),
        deadline: data.deadline ? clampStr(data.deadline, 10) : null,
        archived: Boolean(data.archived),
        version: 1,
        accessed: nowIso,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      try {
        await setDoc(userDoc(userId, "courses", id), payload);
      } catch (e) {
        handleFirestoreError(e, OperationType.CREATE, `users/${userId}/courses/${id}`);
      }
      return { ...payload, id, created_at: nowIso, updated_at: nowIso } as T;
    }
    if (seg.length === 2 && seg[1] === "import" && method === "POST") {
      const courseMeta = (data.course && typeof data.course === "object" ? data.course : data) as Record<string, unknown>;
      const rawMods = Array.isArray(data.modules) ? (data.modules as Record<string, unknown>[]) : [];
      const newCourseId = makeId();
      await setDoc(userDoc(userId, "courses", newCourseId), {
        ownerId: userId,
        title: clampStr(courseMeta.title, 200, "Imported Course"),
        description: clampStr(courseMeta.description, 5000),
        category: clampStr(courseMeta.category, 80, "General"),
        ...playlistCover(courseMeta),
        cover: ["Alpine", "Forest", "Dusk", "Slate"].includes(String(courseMeta.cover)) ? String(courseMeta.cover) : "Alpine",
        difficulty: ["Beginner", "Intermediate", "Advanced", "Mixed"].includes(String(courseMeta.difficulty)) ? String(courseMeta.difficulty) : "Beginner",
        tags: clampStr(courseMeta.tags, 255),
        objectives: clampStr(courseMeta.objectives, 2000),
        prerequisites: clampStr(courseMeta.prerequisites, 2000),
        deadline: courseMeta.deadline ? clampStr(courseMeta.deadline, 10) : null,
        archived: false,
        version: 1,
        accessed: nowIso,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      const ops: BatchOp[] = [];
      rawMods.forEach((m, mi) => {
        const mTitle = clampStr(m.title, 200).trim();
        if (!mTitle) return;
        const newMid = makeId();
        ops.push({
          type: "set",
          ref: doc(db, "users", userId, "courses", newCourseId, "modules", newMid),
          data: {
            ownerId: userId,
            courseId: newCourseId,
            title: mTitle,
            ...(m.description ? { description: clampStr(m.description, 2000) } : {}),
            position: mi,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          },
        });
        const modLessons = Array.isArray(m.lessons) ? (m.lessons as Record<string, unknown>[]) : [];
        modLessons.forEach((l, li) => {
          const rawUrl = clampStr(l.url, 2000).trim();
          const safeUrl = rawUrl ? safeHttpUrl(rawUrl) : "";
          const vid = String(l.kind) === "YouTube" && safeUrl ? extractVideoId(safeUrl) : "";
          ops.push({
            type: "set",
            ref: doc(db, "users", userId, "courses", newCourseId, "lessons", makeId()),
            data: {
              ownerId: userId,
              courseId: newCourseId,
              moduleId: newMid,
              title: clampStr(l.title, 240, "Untitled lesson"),
              original: clampStr(l.original, 240),
              kind: clampStr(l.kind, 40, "Text"),
              url: safeUrl,
              description: clampStr(l.description, 40000),
              duration: Math.max(0, Math.min(604800, Number(l.duration || 0))),
              difficulty: clampStr(l.difficulty, 32),
              objectives: clampStr(l.objectives, 2000),
              required: l.required !== false,
              start: Math.max(0, Number(l.start || 0)),
              end: Math.max(0, Number(l.end || 0)),
              creator: clampStr(l.creator, 120),
              video_id: vid,
              thumbnail: clampStr(l.thumbnail, 1000),
              embeddable: l.embeddable !== false,
              position: li,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            },
          });
        });
      });
      await commitOps(ops);
      return (await buildCourseFull(userId, newCourseId)) as T;
    }
    const courseId = seg[1];
    if (seg.length === 2 && method === "GET") {
      return (await buildCourseFull(userId, courseId, true)) as T;
    }
    if (seg.length === 2 && method === "PATCH") {
      const updates: Record<string, unknown> = { updatedAt: serverTimestamp() };
      const fieldLimits: Record<string, number> = {
        description: 5000,
        category: 80,
        tags: 255,
        objectives: 2000,
        prerequisites: 2000,
      };
      if (typeof data.usePlaylistCover === "boolean") updates.usePlaylistCover = data.usePlaylistCover;
      for (const k of ["title", "description", "category", "cover", "difficulty", "tags", "objectives", "prerequisites", "deadline", "archived"]) {
        if (!(k in data)) continue;
        if (k === "archived") updates[k] = Boolean(data[k]);
        else if (k === "deadline") updates[k] = data[k] ? clampStr(data[k], 10) : null;
        else if (k === "title") updates[k] = nonEmptyStr(data[k], 200, "Course title", false);
        else if (k === "cover") updates[k] = validCover(data[k]);
        else if (k === "difficulty") updates[k] = validDifficulty(data[k]);
        else updates[k] = data[k] === null ? null : clampStr(data[k], fieldLimits[k] ?? 2000);
      }
      if (updates.archived === true && data.transfer_to) {
        const target = String(data.transfer_to);
        const today = todayStr();
        const templates = (await listAllCol(userId,"routines")).filter(r =>
          r.courseId === courseId && !r.archived && (!r.endDate || String(r.endDate) > today));
        const linked = new Set(templates.map(r => String(r.id)));
        const blocks = (await listAllCol(userId,"tasks")).filter(t =>
          t.courseId === courseId && isRoutineOccurrence(String(t.id)) &&
          linked.has(String(t.id).slice(8,-11)) && !t.done && !t.cancelled &&
          t.date && String(t.date)>today && !t.lessonId && !allocations(t).length);
        if (!linked.size || linked.size + blocks.length > 440)
          throw new Error("No eligible routines or too many blocks for one transfer. You can still archive and pause.");
        const refs = [...templates.map(r=>userDoc(userId,"routines",String(r.id))),
          ...blocks.map(t=>userDoc(userId,"tasks",String(t.id)))];
        await runTransaction(db, async tx => {
          const source = await tx.get(userDoc(userId,"courses",courseId));
          const destination = await tx.get(userDoc(userId,"courses",target));
          if (!source.exists() || source.get("archived") || !destination.exists() || destination.get("archived") || target===courseId)
            throw new Error("Choose two different active courses.");
          const snapshots = await Promise.all(refs.map(ref=>tx.get(ref)));
          const reviewed = [...templates,...blocks];
          snapshots.forEach((snap,i)=>{
            if (!snap.exists() || snap.get("courseId") !== courseId || iso(snap.get("updatedAt")) !== reviewed[i].updated_at ||
                snap.get("archived") || snap.get("done") || snap.get("cancelled") || snap.get("lessonId") || allocations(snap.data()!).length)
              throw new Error("Schedule changed. Review the transfer again.");
            tx.update(snap.ref,{courseId:target,updatedAt:serverTimestamp()});
          });
          tx.update(source.ref,updates);
        });
      } else await updateDoc(userDoc(userId, "courses", courseId), updates);
      return (await buildCourseFull(userId, courseId)) as T;
    }
    if (seg.length === 2 && method === "DELETE") {
      const summary = await deleteCourseCascade(courseId);
      return { ok: true, ...summary } as T;
    }
    if (seg[2] === "lessons" && seg[3] === "bulk" && method === "POST") {
      const action = String(data.action || "");
      const ids = Array.isArray(data.ids) ? data.ids.map(String).filter(Boolean) : [];
      if (!ids.length) return { ok: true, count: 0 } as T;
      const ops: BatchOp[] = [];
      if (action === "complete" || action === "reset") {
        const existingProg = await listAllCol(userId, "progress");
        const progMap = new Map(existingProg.map((p) => [String(p.id), p]));
        for (const lid of ids) {
          const cur = progMap.get(lid) || {};
          ops.push({
            type: "set",
            ref: userDoc(userId, "progress", lid),
            data: {
              ownerId: userId,
              courseId,
              lessonId: lid,
              seconds: Number(cur.seconds || 0),
              ended: action === "complete" ? Boolean(cur.ended) : false,
              completed: action === "complete" ? nowIso : null,
              accessed: String(cur.accessed || ""),
              updatedAt: serverTimestamp(),
            },
          });
        }
      } else if (action === "unbookmark") {
        for (const lid of ids) {
          ops.push({ type: "delete", ref: userDoc(userId, "bookmarks", lid) });
        }
      } else {
        throw new Error("Unsupported bulk lesson action.");
      }
      await commitOps(ops);
      return { ok: true, count: ids.length } as T;
    }
    if (seg[2] === "modules" && seg.length === 4 && method === "PATCH") {
      const modId = seg[3];
      const modRef = doc(db, "users", userId, "courses", courseId, "modules", modId);
      const updates: Record<string, unknown> = { updatedAt: serverTimestamp() };
      if ("title" in data) updates.title = nonEmptyStr(data.title, 200, "Module title", false);
      if ("description" in data) updates.description = clampStr(data.description, 2000);
      await updateDoc(modRef, updates);
      return { ok: true } as T;
    }
    if (seg[2] === "modules" && seg.length === 4 && method === "DELETE") {
      const modId = seg[3];
      const targetModId = params.get("move_to") || (typeof data.target_module_id === "string" ? data.target_module_id : null);
      const result = await deleteModuleCascade(courseId, modId, targetModId || null);
      return { ok: true, ...result } as T;
    }
    if (seg[2] === "modules" && method === "POST") {
      const existingMods = await listAllSubCol(userId, "courses", courseId, "modules");
      const id = makeId();
      const title = nonEmptyStr(data.title, 200, "New module");
      const description = clampStr(data.description, 2000);
      await setDoc(doc(db, "users", userId, "courses", courseId, "modules", id), {
        ownerId: userId,
        courseId,
        title,
        ...(description ? { description } : {}),
        position: existingMods.length,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return { id, course_id: courseId, title, description, position: existingMods.length } as T;
    }
    if (seg[2] === "outline" && method === "PUT") {
      const modOrder = (data.modules || {}) as Record<string, string[]>;
      const toRemove = Array.isArray(data.remove) ? data.remove.map(String) : [];
      const courseSnap = await getDoc(userDoc(userId, "courses", courseId));
      const curVersion = Number(courseSnap.data()?.version || 1);
      if (data.version !== undefined && Number(data.version) !== curVersion) {
        throw new Error("Outline changed elsewhere. Reload before editing.");
      }
      const ops: BatchOp[] = [];
      const before = (data.previous || {}) as Record<string,string[]>;
      const keys = Object.keys(before);
      Object.keys(modOrder).forEach((mid, mIdx) => {
        if(keys[mIdx]!==mid) ops.push({
          type: "update",
          ref: doc(db, "users", userId, "courses", courseId, "modules", mid),
          data: { position: mIdx, updatedAt: serverTimestamp() },
        });
        modOrder[mid].forEach((lid, lIdx) => {
          if (toRemove.includes(lid) || before[mid]?.[lIdx]===lid) return;
          ops.push({
            type: "update",
            ref: doc(db, "users", userId, "courses", courseId, "lessons", lid),
            data: { moduleId: mid, position: lIdx, updatedAt: serverTimestamp() },
          });
        });
      });
      if (toRemove.length > 0) {
        const [tasks, resources, notes, bookmarks, progressList] = await Promise.all([
          listAllCol(userId, "tasks"),
          listAllCol(userId, "resources"),
          listAllCol(userId, "notes"),
          listAllCol(userId, "bookmarks"),
          listAllCol(userId, "progress"),
        ]);
        const removedIds = new Set(toRemove);
        ops.push(
          ...buildLessonRefCleanupOps(userId, removedIds, {
            tasks,
            resources,
            notes,
            bookmarks,
            progress: progressList,
          }),
        );
        for (const lid of toRemove) {
          ops.push({ type: "delete", ref: doc(db, "users", userId, "courses", courseId, "lessons", lid) });
        }
      }
      ops.push({
        type: "update",
        ref: userDoc(userId, "courses", courseId),
        data: { version: curVersion + 1, updatedAt: serverTimestamp() },
      });
      await commitOps(ops);
      return { version: curVersion + 1 } as T;
    }
    if (seg[2] === "duplicate" && method === "POST") {
      const full = await buildCourseFull(userId, courseId);
      const newCourseId = makeId();
      await setDoc(userDoc(userId, "courses", newCourseId), {
        ownerId: userId,
        title: copyTitle(full.title, 200),
        description: clampStr(full.description, 5000),
        category: clampStr(full.category, 80, "General"),
        cover: validCover(full.cover),
        ...playlistCover(full),
        difficulty: validDifficulty(full.difficulty),
        tags: clampStr(full.tags, 255),
        objectives: clampStr(full.objectives, 2000),
        prerequisites: clampStr(full.prerequisites, 2000),
        deadline: full.deadline || null,
        archived: false,
        version: 1,
        accessed: nowIso,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      const ops: BatchOp[] = [];
      full.modules.forEach((m: Record<string, unknown>, mi: number) => {
        const newMid = makeId();
        const modDesc = clampStr(m.description, 2000);
        ops.push({
          type: "set",
          ref: doc(db, "users", userId, "courses", newCourseId, "modules", newMid),
          data: {
            ownerId: userId,
            courseId: newCourseId,
            title: clampStr(m.title, 200),
            ...(modDesc ? { description: modDesc } : {}),
            position: mi,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          },
        });
        ((m.lessons as Record<string, unknown>[]) || []).forEach((l, li) => {
          const newLid = makeId();
          ops.push({
            type: "set",
            ref: doc(db, "users", userId, "courses", newCourseId, "lessons", newLid),
            data: {
              ownerId: userId,
              courseId: newCourseId,
              moduleId: newMid,
              title: clampStr(l.title, 240),
              original: clampStr(l.original, 240),
              kind: clampStr(l.kind, 40, "Text"),
              url: clampStr(l.url, 2000),
              description: clampStr(l.description, 40000),
              duration: Number(l.duration || 0),
              difficulty: clampStr(l.difficulty, 32),
              objectives: clampStr(l.objectives, 2000),
              required: l.required !== false,
              start: Number(l.start || 0),
              end: Number(l.end || 0),
              creator: clampStr(l.creator, 120),
              video_id: clampStr(l.video_id, 32),
              thumbnail: clampStr(l.thumbnail, 1000),
              embeddable: l.embeddable !== false,
              position: li,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            },
          });
        });
      });
      await commitOps(ops);
      return (await buildCourseFull(userId, newCourseId)) as T;
    }
    if (seg[2] === "export" && method === "GET") {
      return (await buildCourseFull(userId, courseId)) as T;
    }
    if (seg[2] === "reset" && method === "POST") {
      const progList = await listAllCol(userId, "progress");
      const ops: BatchOp[] = progList
        .filter((p) => p.courseId === courseId)
        .map((p) => ({ type: "delete", ref: userDoc(userId, "progress", String(p.id)) }));
      await commitOps(ops);
      return { ok: true } as T;
    }
  }

  // Modules (by id lookup across user's courses)
  if (seg[0] === "modules") {
    const modId = seg[1];
    const courses = await listAllCol(userId, "courses");
    let targetCourseId = "";
    let modSnap: DocumentData | null = null;
    for (const c of courses) {
      const s = await getDoc(doc(db, "users", userId, "courses", String(c.id), "modules", modId));
      if (s.exists()) {
        targetCourseId = String(c.id);
        modSnap = s.data();
        break;
      }
    }
    if (!targetCourseId || !modSnap) throw new Error("Module not found.");
    if (seg[2] === "lessons" && method === "POST") {
      const lessons = await listAllSubCol(userId, "courses", targetCourseId, "lessons");
      const modLessons = lessons.filter((l: Record<string, unknown>) => l.moduleId === modId);
      const id = makeId();
      const rawUrl = clampStr(data.url, 2000).trim();
      const url = rawUrl ? safeHttpUrl(rawUrl) : "";
      const kind = clampStr(data.kind, 40, "Text");
      const videoId = kind === "YouTube" ? extractVideoId(url) : "";
      if (kind === "YouTube" && !videoId) {
        throw new Error("Enter a valid YouTube watch, Shorts, live, embed, or youtu.be URL.");
      }
      await setDoc(doc(db, "users", userId, "courses", targetCourseId, "lessons", id), {
        ownerId: userId,
        courseId: targetCourseId,
        moduleId: modId,
        title: nonEmptyStr(data.title, 240, "Lesson title", false),
        original: "",
        kind: clampStr(data.kind, 40, "Text"),
        url,
        description: clampStr(data.description, 40000),
        duration: Math.max(0, Number(data.duration || 0)),
        difficulty: clampStr(data.difficulty, 32),
        objectives: clampStr(data.objectives, 2000),
        required: data.required !== false,
        start: Math.max(0, Number(data.start || 0)),
        end: Math.max(0, Number(data.end || 0)),
        creator: clampStr(data.creator, 120),
        video_id: videoId,
        thumbnail: "",
        embeddable: true,
        position: modLessons.length,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return { id, module_id: modId, course_id: targetCourseId } as T;
    }
    if (seg[2] === "duplicate" && method === "POST") {
      const [mods, lessons] = await Promise.all([
        listAllSubCol(userId, "courses", targetCourseId, "modules"),
        listAllSubCol(userId, "courses", targetCourseId, "lessons"),
      ]);
      const newMid = makeId();
      const modTitle = copyTitle(modSnap.title, 200);
      const modDesc = clampStr(modSnap.description, 2000);
      await setDoc(doc(db, "users", userId, "courses", targetCourseId, "modules", newMid), {
        ownerId: userId,
        courseId: targetCourseId,
        title: modTitle,
        ...(modDesc ? { description: modDesc } : {}),
        position: mods.length,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      const ops: BatchOp[] = lessons
        .filter((l: Record<string, unknown>) => l.moduleId === modId)
        .sort((a, b) => Number(a.position || 0) - Number(b.position || 0))
        .map((l: Record<string, unknown>, idx: number) => ({
          type: "set" as const,
          ref: doc(db, "users", userId, "courses", targetCourseId, "lessons", makeId()),
          data: {
            ownerId: userId,
            courseId: targetCourseId,
            moduleId: newMid,
            title: clampStr(l.title, 240, "Untitled lesson"),
            original: clampStr(l.original, 240),
            kind: clampStr(l.kind, 40, "Text"),
            url: clampStr(l.url, 2000),
            description: clampStr(l.description, 40000),
            duration: Math.max(0, Number(l.duration || 0)),
            difficulty: clampStr(l.difficulty, 32),
            objectives: clampStr(l.objectives, 2000),
            required: l.required !== false,
            start: Math.max(0, Number(l.start || 0)),
            end: Math.max(0, Number(l.end || 0)),
            creator: clampStr(l.creator, 120),
            video_id: clampStr(l.video_id, 32),
            thumbnail: clampStr(l.thumbnail, 1000),
            embeddable: l.embeddable !== false,
            position: idx,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          },
        }));
      await commitOps(ops);
      return { id: newMid, title: modTitle } as T;
    }
    if (method === "PATCH") {
      const updates: Record<string, unknown> = { updatedAt: serverTimestamp() };
      if ("title" in data) updates.title = nonEmptyStr(data.title, 200, "Module title", false);
      if ("description" in data) updates.description = clampStr(data.description, 2000);
      await updateDoc(doc(db, "users", userId, "courses", targetCourseId, "modules", modId), updates);
      return { ok: true } as T;
    }
    if (method === "DELETE") {
      const targetModId = params.get("move_to") || (typeof data.target_module_id === "string" ? data.target_module_id : null);
      const result = await deleteModuleCascade(targetCourseId, modId, targetModId || null);
      return { ok: true, ...result } as T;
    }
  }

  // Lessons
  if (seg[0] === "lessons") {
    const lessonId = seg[1];
    const found = seg[2] === "progress" && typeof data.course_id === "string"
      ? await lookupLesson(userId, data.course_id, lessonId)
      : await findCourseForLesson(userId, lessonId);
    if (!found) throw new Error("Lesson not found.");
    const lRef = doc(db, "users", userId, "courses", found.courseId, "lessons", lessonId);
    const pRef = userDoc(userId, "progress", lessonId);

    if (seg[2] === "progress" && method === "PUT") {
      return await runTransaction(db, async tx => {
        const cur = (await tx.get(pRef)).data() || {};
        const next = {
          ownerId: userId, courseId: found.courseId, lessonId,
          seconds: data.seconds !== undefined ? Math.max(0, Math.floor(Number(data.seconds))) : Number(cur.seconds || 0),
          ended: data.ended !== undefined ? Boolean(data.ended) : Boolean(cur.ended),
          completed: cur.completed ?? null,
          understanding: normalizeUnderstanding(cur.understanding),
          accessed: data.active || !cur.accessed ? nowIso : cur.accessed,
          updatedAt: serverTimestamp(),
        };
        tx.set(pRef, next);
        return { ...next, updated_at: nowIso } as T;
      });
    }
    if (seg[2] === "understanding" && method === "PUT") {
      const rawLevel = data.understanding;
      const level = rawLevel === null || rawLevel === "" ? null : normalizeUnderstanding(rawLevel);
      if (rawLevel !== null && rawLevel !== "" && level === null) {
        throw new Error("Invalid understanding level.");
      }
      return await runTransaction(db, async tx => {
        const cur = (await tx.get(pRef)).data() || {};
        const next = {
          ownerId: userId, courseId: found.courseId, lessonId,
          seconds: Number(cur.seconds || 0),
          ended: Boolean(cur.ended),
          completed: cur.completed ?? null,
          understanding: level,
          accessed: String(cur.accessed || nowIso),
          updatedAt: serverTimestamp(),
        };
        tx.set(pRef, next);
        return { ok: true, understanding: level, progress: { ...next, updated_at: nowIso } } as T;
      });
    }
    if (seg[2] === "complete" && method === "POST") {
      await runTransaction(db, async tx => {
        const cur = (await tx.get(pRef)).data() || {};
        tx.set(pRef, {
          ownerId: userId, courseId: found.courseId, lessonId,
          seconds: Number(cur.seconds || 0), ended: Boolean(cur.ended),
          completed: nowIso, understanding: normalizeUnderstanding(cur.understanding),
          accessed: String(cur.accessed || ""), updatedAt: serverTimestamp(),
        });
      });
      return { ok: true } as T;
    }
    if (seg[2] === "reset" && method === "POST") {
      const pSnap = await getDoc(pRef);
      if (pSnap.exists()) {
        await updateDoc(pRef, { completed: null, ended: false, updatedAt: serverTimestamp() });
      }
      return { ok: true } as T;
    }
    if (method === "PATCH") {
      const nextKind = data.kind ? clampStr(data.kind, 40) : String(found.lesson.kind || "Text");
      const rawUrl = data.url !== undefined ? clampStr(data.url, 2000).trim() : undefined;
      const url = rawUrl !== undefined ? (rawUrl ? safeHttpUrl(rawUrl) : "") : undefined;
      const effectiveUrl = url !== undefined ? url : String(found.lesson.url || "");
      let nextVideoId: string | undefined;
      if (data.kind !== undefined || url !== undefined) {
        if (nextKind === "YouTube") {
          const parsedVid = extractVideoId(effectiveUrl);
          if (!parsedVid) {
            throw new Error("Enter a valid YouTube watch, Shorts, live, embed, or youtu.be URL.");
          }
          nextVideoId = parsedVid;
        } else {
          nextVideoId = "";
        }
      }
      await updateDoc(lRef, {
        ...(data.title !== undefined ? { title: nonEmptyStr(data.title, 240, "Lesson title", false) } : {}),
        ...(data.kind ? { kind: nextKind } : {}),
        ...(url !== undefined ? { url } : {}),
        ...(nextVideoId !== undefined ? { video_id: nextVideoId } : {}),
        ...(data.description !== undefined ? { description: clampStr(data.description, 40000) } : {}),
        ...(data.duration !== undefined ? { duration: Math.max(0, Math.min(604800, Number(data.duration || 0))) } : {}),
        ...(data.difficulty !== undefined ? { difficulty: clampStr(data.difficulty, 32) } : {}),
        ...(data.objectives !== undefined ? { objectives: clampStr(data.objectives, 2000) } : {}),
        ...(data.required !== undefined ? { required: Boolean(data.required) } : {}),
        ...(data.creator !== undefined ? { creator: clampStr(data.creator, 120) } : {}),
        ...(data.start !== undefined ? { start: Math.max(0, Math.min(604800, Number(data.start || 0))) } : {}),
        ...(data.end !== undefined ? { end: Math.max(0, Math.min(604800, Number(data.end || 0))) } : {}),
        updatedAt: serverTimestamp(),
      });
      return { ok: true } as T;
    }
    if (seg[2] === "duplicate" && method === "POST") {
      const lessons = await listAllSubCol(userId, "courses", found.courseId, "lessons");
      const modId = String(found.lesson.moduleId || found.lesson.module_id);
      const modLessons = lessons.filter((x) => x.moduleId === modId);
      const newLid = makeId();
      const title = copyTitle(found.lesson.title, 240);
      await setDoc(doc(db, "users", userId, "courses", found.courseId, "lessons", newLid), {
        ownerId: userId,
        courseId: found.courseId,
        moduleId: modId,
        title,
        original: clampStr(found.lesson.original, 240),
        kind: clampStr(found.lesson.kind, 40, "Text"),
        url: clampStr(found.lesson.url, 2000),
        description: clampStr(found.lesson.description, 40000),
        duration: Math.max(0, Number(found.lesson.duration || 0)),
        difficulty: clampStr(found.lesson.difficulty, 32),
        objectives: clampStr(found.lesson.objectives, 2000),
        required: found.lesson.required !== false,
        start: Math.max(0, Number(found.lesson.start || 0)),
        end: Math.max(0, Number(found.lesson.end || 0)),
        creator: clampStr(found.lesson.creator, 120),
        video_id: clampStr(found.lesson.video_id, 32),
        thumbnail: clampStr(found.lesson.thumbnail, 1000),
        embeddable: found.lesson.embeddable !== false,
        position: modLessons.length,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return { id: newLid, title, module_id: modId, course_id: found.courseId } as T;
    }
    if (method === "DELETE") {
      const [tasks, resources, notes, bookmarks, progressList] = await Promise.all([
        listAllCol(userId, "tasks"),
        listAllCol(userId, "resources"),
        listAllCol(userId, "notes"),
        listAllCol(userId, "bookmarks"),
        listAllCol(userId, "progress"),
      ]);
      const ops = buildLessonRefCleanupOps(userId, new Set([lessonId]), {
        tasks,
        resources,
        notes,
        bookmarks,
        progress: progressList,
      });
      ops.push({ type: "delete", ref: lRef });
      await commitOps(ops);
      return { ok: true } as T;
    }
  }

  // Learning paths + Python Backend template
  if (seg[0] === "paths") {
    if (seg[1] === "template" && seg[2] === "python-backend" && method === "POST") {
      const courseBatch = writeBatch(db);
      const moduleBatch = writeBatch(db);
      const courseIds: string[] = [];
      const entries: { course_id: string; required: boolean; prerequisites: string[] }[] = [];
      PYTHON_TEMPLATE_COURSES.forEach((title, idx) => {
        const cid = makeId();
        courseIds.push(cid);
        entries.push({ course_id: cid, required: true, prerequisites: idx > 0 ? [courseIds[idx - 1]] : [] });
        courseBatch.set(userDoc(userId, "courses", cid), {
          ownerId: userId,
          title,
          description: "Structured roadmap module ready for your own playlists, documentation, and notes.",
          category: "Backend",
          cover: ["Alpine", "Forest", "Dusk", "Slate"][idx % 4],
          difficulty: idx < 4 ? "Beginner" : idx < 9 ? "Intermediate" : "Advanced",
          tags: "python, backend",
          objectives: "",
          prerequisites: "",
          deadline: null,
          archived: false,
          version: 1,
          accessed: nowIso,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        moduleBatch.set(doc(db, "users", userId, "courses", cid, "modules", makeId()), {
          ownerId: userId,
          courseId: cid,
          title: "Core Curriculum",
          position: 0,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      });
      const pid = makeId();
      const pathDoc = {
        ownerId: userId,
        title: "Python Backend Engineer",
        description: "13-course structured roadmap starting at 0% progress.",
        courses: courseIds,
        entries,
        prerequisites: "Basic computer literacy",
        milestones: "",
        milestones_list: [
          { id: makeId(), title: "Complete Python & DSA foundations", done: false },
          { id: makeId(), title: "Ship a FastAPI + PostgreSQL/Firestore API", done: false },
          { id: makeId(), title: "Add automated tests & CI/CD pipeline", done: false },
        ],
        deadline: null,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      courseBatch.set(userDoc(userId, "paths", pid), pathDoc);
      // Commit parent course documents before creating modules so exists() rules pass
      await courseBatch.commit();
      await moduleBatch.commit();
      return { ...pathDoc, id: pid, created_at: nowIso, updated_at: nowIso } as T;
    }
    if (seg.length === 1 && method === "GET") {
      const rows = await listAllCol(userId, "paths");
      return rows.map((p) => ({ ...p, archived: Boolean(p.archived) })) as T;
    }
    if (seg.length === 1 && method === "POST") {
      const id = makeId();
      const payload = {
        ownerId: userId,
        title: clampStr(data.title, 200, "Untitled path"),
        description: clampStr(data.description, 4000),
        courses: Array.isArray(data.courses) ? data.courses.slice(0, 50) : [],
        entries: Array.isArray(data.entries) ? data.entries.slice(0, 50) : [],
        prerequisites: clampStr(data.prerequisites, 1000),
        milestones: clampStr(data.milestones, 1000),
        milestones_list: Array.isArray(data.milestones_list) ? data.milestones_list.slice(0, 50) : [],
        deadline: data.deadline ? clampStr(data.deadline, 10) : null,
        archived: Boolean(data.archived),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      await setDoc(userDoc(userId, "paths", id), payload);
      return { ...payload, id, created_at: nowIso, updated_at: nowIso } as T;
    }
    if (seg.length === 2 && method === "PATCH") {
      const updates: Record<string, unknown> = { updatedAt: serverTimestamp() };
      if ("title" in data) updates.title = nonEmptyStr(data.title, 200, "Path title", false);
      if ("description" in data) updates.description = clampStr(data.description, 4000);
      if ("prerequisites" in data) updates.prerequisites = clampStr(data.prerequisites, 1000);
      if ("milestones" in data) updates.milestones = clampStr(data.milestones, 1000);
      if ("deadline" in data) updates.deadline = data.deadline ? clampStr(data.deadline, 10) : null;
      if ("archived" in data) updates.archived = Boolean(data.archived);
      if ("courses" in data && Array.isArray(data.courses)) updates.courses = data.courses.slice(0, 50);
      if ("entries" in data && Array.isArray(data.entries)) updates.entries = data.entries.slice(0, 50);
      if ("milestones_list" in data && Array.isArray(data.milestones_list)) updates.milestones_list = data.milestones_list.slice(0, 50);
      await updateDoc(userDoc(userId, "paths", seg[1]), updates);
      return { ok: true } as T;
    }
    if (seg.length === 2 && method === "DELETE") {
      await deleteDoc(userDoc(userId, "paths", seg[1]));
      return { ok: true } as T;
    }
    if (seg[2] === "duplicate" && method === "POST") {
      const snap = await getDoc(userDoc(userId, "paths", seg[1]));
      if (!snap.exists()) throw new Error("Learning path not found.");
      const src = snap.data();
      const id = makeId();
      const payload = {
        ownerId: userId,
        title: copyTitle(src.title, 200),
        description: clampStr(src.description, 4000),
        courses: Array.isArray(src.courses) ? src.courses.slice(0, 50) : [],
        entries: Array.isArray(src.entries) ? src.entries.slice(0, 50) : [],
        prerequisites: clampStr(src.prerequisites, 1000),
        milestones: clampStr(src.milestones, 1000),
        milestones_list: Array.isArray(src.milestones_list)
          ? src.milestones_list.slice(0, 50).map((m: Record<string, unknown>) => ({
              ...m,
              id: makeId(),
              title: clampStr(m.title, 200),
              done: false,
            }))
          : [],
        deadline: src.deadline || null,
        archived: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      await setDoc(userDoc(userId, "paths", id), payload);
      return { ...payload, id, created_at: nowIso, updated_at: nowIso } as T;
    }
  }

  // Notes
  if (seg[0] === "notes") {
    if (seg.length === 1 && method === "GET") {
      let rows = await listAllCol(userId, "notes");
      const q = (params.get("q") || "").toLowerCase();
      const lid = params.get("lesson_id");
      const cid = params.get("course_id");
      if (lid) rows = rows.filter((n: Record<string, unknown>) => n.lessonId === lid);
      if (cid) rows = rows.filter((n: Record<string, unknown>) => n.courseId === cid);
      if (q) rows = rows.filter((n: Record<string, unknown>) => `${n.title} ${n.body} ${n.tags}`.toLowerCase().includes(q));
      rows.sort((a: Record<string, unknown>, b: Record<string, unknown>) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)) || String(b.updated_at).localeCompare(String(a.updated_at)));
      return rows as T;
    }
    if (seg.length === 1 && method === "POST") {
      const id = makeId();
      const lessonId = data.lesson_id ? String(data.lesson_id) : null;
      let courseId = data.course_id ? String(data.course_id) : null;
      if (lessonId && !courseId) {
        const f = await findCourseForLesson(userId, lessonId);
        courseId = f?.courseId || null;
      }
      const payload = {
        ownerId: userId,
        courseId,
        lessonId,
        title: clampStr(data.title, 200, "Untitled note"),
        body: clampStr(data.body, 60000),
        tags: clampStr(data.tags, 255),
        pinned: Boolean(data.pinned),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      await setDoc(userDoc(userId, "notes", id), payload);
      const stored = await getDoc(userDoc(userId, "notes", id));
      return mapDoc(id, stored.data()!) as T;
    }
    if (seg.length === 2 && method === "PATCH") {
      const ref = userDoc(userId, "notes", seg[1]);
      const updates: Record<string, unknown> = { updatedAt: serverTimestamp() };
      if (data.title !== undefined) updates.title = nonEmptyStr(data.title, 200, "Note title", false);
      if (data.body !== undefined) updates.body = clampStr(data.body, 60000);
      if (data.tags !== undefined) updates.tags = clampStr(data.tags, 255);
      if (data.pinned !== undefined) updates.pinned = Boolean(data.pinned);
      await runTransaction(db, async tx => {
        const before = await tx.get(ref);
        if (!before.exists()) throw new Error("Note removed. Export your draft before closing.");
        if (data.modified && data.modified !== iso(before.data().updatedAt)) {
          throw new Error("Conflict: note modified elsewhere. Export your draft and reload.");
        }
        tx.update(ref, updates);
      });
      const snap = await getDoc(ref);
      return mapDoc(snap.id, snap.data() || {}) as T;
    }
    if (seg.length === 2 && method === "DELETE") {
      await deleteDoc(userDoc(userId, "notes", seg[1]));
      return { ok: true } as T;
    }
  }

  // Bookmarks
  if (seg[0] === "bookmarks") {
    if (seg.length === 1 && method === "GET") {
      let rows = await listAllCol(userId, "bookmarks");
      const lid = params.get("lesson_id");
      if (lid) rows = rows.filter((b: Record<string, unknown>) => b.lessonId === lid);
      return rows as T;
    }
    if (seg.length === 1 && method === "POST") {
      const lessonId = String(data.lesson_id || "");
      const found = await findCourseForLesson(userId, lessonId);
      if (!found) throw new Error("Lesson not found.");
      const id = lessonId;
      const payload = {
        ownerId: userId,
        courseId: found.courseId,
        lessonId,
        title: clampStr(data.title || found.lesson.title, 240),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      await setDoc(userDoc(userId, "bookmarks", id), payload);
      return { ...payload, id, course_id: found.courseId, lesson_id: lessonId } as T;
    }
    if (seg.length === 2 && method === "DELETE") {
      await deleteDoc(userDoc(userId, "bookmarks", seg[1]));
      return { ok: true } as T;
    }
  }

  // Resources
  if (seg[0] === "resources") {
    if (seg.length === 1 && method === "GET") {
      let rows = await listAllCol(userId, "resources");
      const q = (params.get("q") || "").toLowerCase();
      if (q) rows = rows.filter((r: Record<string, unknown>) => `${r.title} ${r.tags} ${r.collection} ${r.url}`.toLowerCase().includes(q));
      if (params.get("sort") === "name") rows.sort((a: Record<string, unknown>, b: Record<string, unknown>) => String(a.title).localeCompare(String(b.title)));
      else rows.sort((a: Record<string, unknown>, b: Record<string, unknown>) => String(b.updated_at).localeCompare(String(a.updated_at)));
      return rows as T;
    }
    if (seg.length === 1 && method === "POST") {
      const url = safeHttpUrl(data.url);
      const existing = await listAllCol(userId, "resources");
      if (existing.some((r: Record<string, unknown>) => r.url === url)) {
        throw new Error("A resource with that URL already exists.");
      }
      const id = makeId();
      const payload = {
        ownerId: userId,
        title: nonEmptyStr(data.title, 200, "Resource title", false),
        url,
        kind: clampStr(data.kind, 40, "Personal link"),
        collection: clampStr(data.collection, 80),
        tags: clampStr(data.tags, 255),
        description: clampStr(data.description, 2000),
        favorite: Boolean(data.favorite),
        accessed: nowIso,
        lessons: Array.isArray(data.lessons) ? data.lessons.slice(0, 50) : [],
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      await setDoc(userDoc(userId, "resources", id), payload);
      return { ...payload, id, created_at: nowIso, updated_at: nowIso } as T;
    }
    if (seg[2] === "access" && method === "POST") {
      await updateDoc(userDoc(userId, "resources", seg[1]), { accessed: nowIso, updatedAt: serverTimestamp() });
      return { ok: true } as T;
    }
    if (seg.length === 2 && method === "PATCH") {
      const updates: Record<string, unknown> = { updatedAt: serverTimestamp() };
      if ("title" in data) updates.title = nonEmptyStr(data.title, 200, "Resource title", false);
      if ("kind" in data) updates.kind = nonEmptyStr(data.kind, 40, "Personal link");
      if ("collection" in data) updates.collection = clampStr(data.collection, 80);
      if ("tags" in data) updates.tags = clampStr(data.tags, 255);
      if ("description" in data) updates.description = clampStr(data.description, 2000);
      if ("favorite" in data) updates.favorite = Boolean(data.favorite);
      if ("lessons" in data && Array.isArray(data.lessons)) updates.lessons = data.lessons.slice(0, 50);
      if (data.url !== undefined) updates.url = safeHttpUrl(data.url);
      await updateDoc(userDoc(userId, "resources", seg[1]), updates);
      return { ok: true } as T;
    }
    if (seg.length === 2 && method === "DELETE") {
      await deleteDoc(userDoc(userId, "resources", seg[1]));
      return { ok: true } as T;
    }
  }

  // Tasks & Planner: old undated/all-day tasks remain compatible.
  if (seg[0] === "tasks") {
    const timingFrom = (v: Record<string, unknown>): Timing => ({
      date: typeof v.date === "string" && v.date ? v.date : null,
      minutes: Number(v.minutes ?? 25),
      startMinute: v.startMinute == null || v.startMinute === "" ? null : Number(v.startMinute),
      timeZone: typeof v.timeZone === "string" ? v.timeZone : null,
      reminderMinutes: v.reminderMinutes == null || v.reminderMinutes === "" ? null : Number(v.reminderMinutes),
    });
    const ensureNoOverlap = async (next: Timing, skip?: string) => {
      if (next.startMinute == null) return;
      const [tasks, courses] = await Promise.all([listAllCol(userId, "tasks"), view(userId, "courses")]);
      const archived = archivedCourseIds(courses);
      const conflict = tasks.find(t => inSchedule(t, archived) && t.id !== skip && overlaps(next, timingFrom(t)));
      if (conflict) throw new Error("This study session overlaps " + String(conflict.title) + ". Choose a different time.");
    };
    const resolveCourse = async (lessonId: string | null, courseId: unknown) => {
      if (lessonId) {
        const found = await findCourseForLesson(userId, lessonId);
        if (!found) throw new Error("The selected lesson no longer exists.");
        return found.courseId;
      }
      if (!courseId) return null;
      const id = String(courseId);
      const course = await getDoc(userDoc(userId, "courses", id));
      if (!course.exists()) throw new Error("The selected course no longer exists.");
      return id;
    };
    if (seg.length === 1 && method === "GET") return (await scheduledTasks(userId)).map(t => ({...t, generated:generatedTask(String(t.id))})) as T;
    if (seg.length === 1 && method === "POST") {
      const id = makeId();
      const lessonId = data.lesson_id ? String(data.lesson_id) : null;
      const courseId = await resolveCourse(lessonId, data.course_id);
      const timing = validateTiming(timingFrom(data));
      await ensureNoOverlap(timing);
      const payload = {
        ownerId: userId,
        courseId,
        lessonId,
        title: nonEmptyStr(data.title, 240, "Task title", false),
        kind: clampStr(data.kind, 32, "Study"),
        ...(timing.startMinute == null ? {date: timing.date, minutes: timing.minutes} : timing),
        done: Boolean(data.done),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      await setDoc(userDoc(userId, "tasks", id), payload);
      return { ...payload, id, course_id: payload.courseId, lesson_id: lessonId, created_at: nowIso, updated_at: nowIso } as T;
    }
    if (seg.length === 2 && method === "PATCH") {
      const updates: Record<string, unknown> = { updatedAt: serverTimestamp() };
      if ("title" in data) updates.title = nonEmptyStr(data.title, 240, "Task title", false);
      if ("kind" in data) updates.kind = nonEmptyStr(data.kind, 32, "Study");
      const timingKeys = ["date", "minutes", "startMinute", "timeZone", "reminderMinutes"] as const;
      if (timingKeys.some(key => key in data)) {
        const current = await getDoc(userDoc(userId, "tasks", seg[1]));
        if (!current.exists()) throw new Error("Task not found.");
        const existing = timingFrom(current.data());
        const merged = timingFrom({ ...existing, ...data });
        const timing = timingPatch(existing, merged);
        const reserved = allocations(current.data()).reduce((sum,a)=>sum+a.minutes,0);
        if (timing.minutes < reserved) throw new Error("This block already contains " + reserved + " minutes of lessons.");
        await ensureNoOverlap(timing, seg[1]);
        Object.assign(updates, existing.startMinute == null && timing.startMinute == null
          ? {date: timing.date, minutes: timing.minutes} : timing);
      }
      if ("done" in data) updates.done = Boolean(data.done);
      if ("lesson_id" in data || "course_id" in data) {
        const lid = data.lesson_id ? String(data.lesson_id) : null;
        updates.lessonId = lid;
        updates.courseId = await resolveCourse(lid, data.course_id);
      }
      const taskRef = userDoc(userId, "tasks", seg[1]);
      if ("courseId" in updates || "minutes" in updates || "kind" in updates) {
        await runTransaction(db, async tx => {
          const task = await tx.get(taskRef);
          if (!task.exists()) throw new Error("Task not found.");
          const assigned = allocations(task.data());
          if (assigned.length && (updates.lessonId || ("courseId" in updates && updates.courseId !== task.get("courseId")) ||
              ("kind" in updates && !countsTowardStudy(String(updates.kind))) ||
              Number(updates.minutes ?? task.get("minutes")) < assigned.reduce((sum,a)=>sum+a.minutes,0)))
            throw new Error("Keep this study block linked to its allocated lessons and course.");
          tx.update(taskRef, updates);
        });
      } else await updateDoc(taskRef, updates);
      return { ok: true } as T;
    }
    if (seg.length === 2 && method === "DELETE") {
      const ref = userDoc(userId, "tasks", seg[1]);
      if (isRoutineOccurrence(seg[1])) await updateDoc(ref, {cancelled:true, updatedAt:serverTimestamp()});
      else await deleteDoc(ref);
      return { ok: true } as T;
    }
  }

  // Routine templates and bounded, idempotent dated occurrences.
  if (seg[0] === "routines") {
    if (seg.length === 1 && method === "GET") {
      const archived = archivedCourseIds(await view(userId, "courses"));
      return (await view(userId, "routines")).filter(r => !archived.has(String(r.courseId))) as T;
    }
    if ((seg[1] === "preview" || seg[1] === "apply") && method === "POST") {
      const raw = data.routine as Record<string, unknown>;
      if (!raw || typeof raw !== "object") throw new Error("Missing routine.");
      const r = validateRoutine({
        id: String(raw.id || ""), title: nonEmptyStr(raw.title, 240, "Routine title", false),
        kind: nonEmptyStr(raw.kind, 32, "Study"), courseId: raw.courseId ? String(raw.courseId) : null,
        startDate: String(raw.startDate || ""), endDate: raw.endDate ? String(raw.endDate) : null,
        weekdays: Array.isArray(raw.weekdays) ? raw.weekdays.map(Number) : [],
        startMinute: Number(raw.startMinute), minutes:Number(raw.minutes),
        timeZone:String(raw.timeZone || ""), reminderMinutes:raw.reminderMinutes == null ? null : Number(raw.reminderMinutes),
        archived: false,
      });
      if (r.courseId) {
        const course = await getDoc(userDoc(userId,"courses",r.courseId));
        if (!course.exists() || course.get("archived")) throw new Error("Choose an active course.");
      }
      const from = String(data.from || todayStr());
      const templateRef = userDoc(userId,"routines",r.id);
      const current = await getDoc(templateRef);
      if (current.exists() && current.get("archived")) throw new Error("This routine is archived.");
      const existing = await listAllCol(userId,"tasks");
      const archived = archivedCourseIds(await view(userId, "courses"));
      const known = existing.map(t => ({
        id:String(t.id), title:String(t.title), kind:String(t.kind),
        date:typeof t.date === "string" ? t.date : null, minutes:Number(t.minutes),
        startMinute:t.startMinute == null ? null : Number(t.startMinute),
        timeZone:typeof t.timeZone === "string" ? t.timeZone : null,
        cancelled:!inSchedule(t, archived),
      }));
      const preview = previewRoutine(r,from,known);
      if (seg[1] === "preview") return preview as T;
      // Require the user-reviewed candidate IDs; a changed plan must be previewed again.
      const approved = Array.isArray(data.approved) ? data.approved.map(String).sort() : [];
      const actual = preview.items.map(t=>t.id).sort();
      if (JSON.stringify(approved) !== JSON.stringify(actual)) throw new Error("The schedule has changed. Preview again before saving.");
      if (preview.conflicts.length) throw new Error("Resolve overlapping or invalid slots before saving.");
      const {id: routineId, ...fields} = r;
      const refs = preview.items.map(t=>userDoc(userId,"tasks",t.id));
      const count = await runTransaction(db, async tx => {
        const template = await tx.get(templateRef);
        const snapshots = await Promise.all(refs.map(ref=>tx.get(ref)));
        if (template.exists() && (template.get("archived") || !current.exists() ||
            iso(template.get("updatedAt")) !== iso(current.get("updatedAt"))))
          throw new Error("This routine changed in another window. Preview again.");
        if (!template.exists() && current.exists()) throw new Error("Routine removed. Preview again.");
        const payload = {ownerId:userId,...fields,updatedAt:serverTimestamp()};
        if (template.exists()) tx.update(templateRef,payload);
        else tx.set(templateRef,{...payload,createdAt:serverTimestamp()});
        let created = 0;
        preview.items.forEach((item,i)=>{
          if (snapshots[i].exists()) return;
          tx.set(refs[i],{ownerId:userId,courseId:item.courseId,lessonId:null,title:item.title,kind:item.kind,
            date:item.date,minutes:item.minutes,startMinute:item.startMinute,timeZone:item.timeZone,reminderMinutes:item.reminderMinutes,
            done:false,cancelled:false,createdAt:serverTimestamp(),updatedAt:serverTimestamp()});
          created++;
        });
        return created;
      });
      return {id:routineId,count,existing:preview.existing} as T;
    }
    if (seg.length === 2 && method === "PATCH" && data.archived === true) {
      await updateDoc(userDoc(userId,"routines",seg[1]),{archived:true,updatedAt:serverTimestamp()});
      return {ok:true} as T;
    }
  }

  if (seg[0] === "planner") {
    if (seg[1] === "preview" && method === "POST") {
      const prefSnap = await getDoc(doc(db, "users", userId));
      const {daily, days, timezone} = readPreferences(prefSnap.data() || {});
      if (data.mode && !["fill","free","replace"].includes(String(data.mode)))
        throw new Error("Unknown scheduling mode.");
      const start = String(data.start || todayStr());
      const end = String(data.end || addDays(start, 14));
      const validDay = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v) &&
        Number.isFinite(Date.parse(v)) && new Date(v).toISOString().slice(0,10) === v;
      if (!validDay(start) || !validDay(end) || Date.parse(end) - Date.parse(start) > 366 * 86400000)
        throw new Error("Choose valid dates within a year of each other.");
      if (end < start) {
        throw new Error("End date must be on or after the start date.");
      }
      if (data.mode && start < studyToday(timezone)) throw new Error("Start today or on a future date.");
      const fallback = Number(data.fallback ?? 20);
      if (!Number.isInteger(fallback) || fallback < 1 || fallback > 480) throw new Error("Use 1–480 fallback minutes.");
      const includeRevision = Boolean(data.include_revision);
      const rawSequenceMode = String(data.sequence_mode || "");
      if (rawSequenceMode && !["parallel", "prerequisites", "strict"].includes(rawSequenceMode))
        throw new Error("Unknown course sequence mode.");
      const sequenceMode: SequenceMode = rawSequenceMode
        ? (rawSequenceMode as SequenceMode)
        : data.respect_prerequisites === false
          ? "parallel"
          : "strict";
      const warnings: string[] = [];

      let courseIds: string[] = [];
      const coursePrereqs: Record<string, string[]> = {};
      if (data.path_id) {
        const pSnap = await getDoc(userDoc(userId, "paths", String(data.path_id)));
        const p = pSnap.data();
        if (!p) throw new Error("Learning path not found.");
        courseIds = Array.isArray(p.courses) ? p.courses : [];
        if (Array.isArray(p.entries)) {
          for (const entry of p.entries as { course_id?: string; prerequisites?: string[] }[]) {
            if (entry.course_id && Array.isArray(entry.prerequisites)) {
              coursePrereqs[String(entry.course_id)] = entry.prerequisites.map(String);
            }
          }
        }
        if (sequenceMode !== "parallel" && Array.isArray(p.entries) && p.entries.length) {
          const sorted = topoSort(courseIds, p.entries);
          courseIds = sorted.ordered;
          if (sorted.hadCycle) warnings.push("Circular prerequisite detected; using listed order for cyclic courses.");
        }
      } else if (data.course_id) {
        courseIds = [String(data.course_id)];
      }

      const [progressList, allTasks, cards] = await Promise.all([
        listAllCol(userId, "progress"),
        listAllCol(userId, "tasks"),
        listAllCol(userId, "cards"),
      ]);
      const studyNow = studyToday(timezone);
      const approvedIds = Array.isArray(data.replace_ids) ? new Set(data.replace_ids.map(String)) : null;
      const replaceIds = data.mode === "replace" ? allTasks.filter(t =>
        generatedTask(String(t.id)) && (!approvedIds || approvedIds.has(String(t.id))) && !t.done && !t.cancelled && courseIds.includes(String(t.courseId)) &&
        String(t.date) >= start && String(t.date) > studyNow && String(t.date) <= end
      ).map(t => String(t.id)).sort() : [];
      if (data.mode === "replace" && approvedIds && !replaceIds.length)
        throw new Error("Select a future generated lesson inside this date range.");
      const tasks = allTasks.filter(t => !replaceIds.includes(String(t.id)));
      const doneSet = new Set(progressList.filter((p: Record<string, unknown>) => p.completed).map((p: Record<string, unknown>) => String(p.id)));
      const openScheduled = new Set(tasks.filter((t: Record<string, unknown>) => !t.cancelled && !t.done && t.lessonId).map((t: Record<string, unknown>) => String(t.lessonId)));
      for (const task of tasks) {
        if (!task.cancelled && !task.done) for (const a of allocations(task)) openScheduled.add(a.lessonId);
      }
      const dueCount = cards.filter((c: Record<string, unknown>) => !c.suspended && String(c.due_date) <= studyNow).length;

      const candidates: { lesson_id: string; course_id: string; title: string; minutes: number; reason: string }[] = [];
      let skippedCompleted = 0;
      let skippedScheduled = 0;
      let skippedOptional = 0;
      const archived = archivedCourseIds(await listAllCol(userId, "courses"));
      for (const cid of new Set(courseIds)) {
        if (archived.has(cid)) {
          warnings.push("Skipped an archived course.");
          continue;
        }
        let full;
        try {
          full = await buildCourseFull(userId, cid);
        } catch {
          warnings.push("Skipped a missing or deleted course referenced by this learning path.");
          continue;
        }
        for (const m of full.modules) {
          for (const l of m.lessons as Record<string, unknown>[]) {
            if (l.required === false && !data.include_optional) {
              skippedOptional++;
              continue;
            }
            if (doneSet.has(String(l.id))) {
              skippedCompleted++;
              continue;
            }
            if (openScheduled.has(String(l.id))) {
              skippedScheduled++;
              continue;
            }
            const mins = Number(l.duration || 0) > 0 ? Math.max(1, Math.ceil(Number(l.duration) / 60)) : fallback;
            candidates.push({
              lesson_id: String(l.id),
              course_id: cid,
              title: String(l.title),
              minutes: mins,
              reason: `Next incomplete lesson in ${full.title} · ${m.title}`,
            });
          }
        }
      }

      const studyDates: string[] = [];
      for (let d = start; d <= end; d = addDays(d, 1)) {
        const wd = new Date(d + "T12:00:00Z").getUTCDay();
        if (days.includes(wd)) studyDates.push(d);
      }
      if (!studyDates.length) {
        throw new Error("Choose a range that includes one of your active study days.");
      }
      const items: PlannedItem[] = [];
      const used: Record<string, number> = Object.fromEntries(studyDates.map((d) => [d, 0]));
      const revisionDates = new Set<string>();
      for (const t of tasks) {
        const date = String(t.date);
        if (!Object.hasOwn(used, date) || !inSchedule(t, archived) || !countsTowardStudy(t.kind)) continue;
        used[date] += Number(t.minutes || 0);
        if (t.kind === "Revision") revisionDates.add(date);
      }
      const capacity = Object.fromEntries(studyDates.map(d => [d, Math.max(0, daily-used[d])]));
      const fingerprint = JSON.stringify([daily, days, timezone, sequenceMode, coursePrereqs, candidates, replaceIds, dueCount,
        allTasks.filter(t => String(t.date)>=start && String(t.date)<=end).map(t=>[t.id,t.updated_at]).sort()]);
      const requiredMinutes = candidates.reduce((s, c) => s + c.minutes, 0);
      if (data.mode === "fill") {
        const fillMode: SequenceMode = data.path_id ? sequenceMode : "strict";
        const fill = fillBlocks(tasks, studyDates, candidates, fillMode, coursePrereqs);
        for (const t of tasks) {
          if (isRoutineOccurrence(String(t.id))) capacity[String(t.id)] = Number(t.minutes) - allocations(t).reduce((n,a)=>n+a.minutes,0);
        }
        if (fill.overflow) warnings.push(fill.overflow + " min still need matching blocks. Extend the range or use free capacity.");
        return { capacity, fingerprint, replaceIds, items:fill.items.map((item,slot)=>({...item,slot})), warnings,
          unrealistic:fill.overflow>0, required_minutes:requiredMinutes, available_minutes:fill.available,
          revision_minutes:0, available_lesson_minutes:fill.available,
          allocated_minutes:fill.allocated, unused_capacity_minutes:fill.unused, unused_reason:fill.unusedReason,
          skipped_completed:skippedCompleted, skipped_scheduled:skippedScheduled, skipped_optional:skippedOptional,
          sequence_mode:sequenceMode } as T;
      }
      const grossAvailable = studyDates.reduce((n, d) => n + Math.max(0, daily - used[d]), 0);
      let revisionMinutes = 0;
      if (includeRevision && dueCount > 0) {
        const revMin = Math.min(daily, Math.max(10, Math.min(25, dueCount * 2)));
        for (const d of studyDates) {
          if (revisionDates.has(d) || used[d] >= daily) continue;
          const reserved = Math.min(revMin, daily - used[d]);
          items.push({ title: `Flashcard revision (${dueCount} due)`, lesson_id: null, course_id: null, date: d, minutes: reserved, kind: "Revision", reason: "Daily spaced repetition block" });
          used[d] += reserved;
          revisionMinutes += reserved;
        }
      }
      const availableLessonMinutes = Math.max(0, grossAvailable - revisionMinutes);
      const orderedCandidates =
        sequenceMode === "parallel" ? interleaveByCourse(candidates) : candidates;
      let idx = 0;
      for (const c of orderedCandidates) {
        let rem = c.minutes;
        let part = 1;
        while (rem > 0 && idx < studyDates.length) {
          const ds = studyDates[idx];
          const free = daily - used[ds];
          if (free <= 0) {
            idx++;
            continue;
          }
          const chunk = Math.min(rem, free);
          items.push({
            title: chunk === c.minutes && part === 1 ? c.title : `${c.title} (part ${part})`,
            lesson_id: c.lesson_id,
            course_id: c.course_id,
            date: ds,
            minutes: chunk,
            kind: "Lesson",
            reason: part === 1 ? c.reason : `Split across study days (${chunk} min chunk)`,
          });
          used[ds] += chunk;
          rem -= chunk;
          part++;
          if (used[ds] >= daily) idx++;
        }
      }
      const allocatedMinutes = items.filter((it) => it.kind !== "Revision").reduce((s, it) => s + it.minutes, 0);
      const unusedCapacity = Math.max(0, availableLessonMinutes - allocatedMinutes);
      const unrealistic = requiredMinutes > availableLessonMinutes;
      if (unrealistic) warnings.push(`Extend the deadline or free up ${requiredMinutes - availableLessonMinutes} minutes before saving. Only blocks that fit are shown.`);
      if (sequenceMode === "prerequisites") {
        const missingPrereqs = findMissingPrerequisites(items, coursePrereqs);
        if (missingPrereqs.length) {
          warnings.push(
            `${missingPrereqs.length} prerequisite link${missingPrereqs.length === 1 ? " references" : "s reference"} a course outside this preview. Verify prerequisite completion before starting dependent lessons.`,
          );
        }
      }
      return { capacity, fingerprint, replaceIds, items:items.map((item,slot)=>({...item,slot})), warnings, unrealistic,
        required_minutes: requiredMinutes, available_minutes: grossAvailable,
        revision_minutes: revisionMinutes, available_lesson_minutes: availableLessonMinutes,
        allocated_minutes: allocatedMinutes, unused_capacity_minutes: unusedCapacity,
        unused_reason: unusedCapacity > 0 && !unrealistic ? "All pending lessons fit within the available study capacity." : "",
        skipped_completed: skippedCompleted, skipped_scheduled: skippedScheduled, skipped_optional: skippedOptional,
        sequence_mode: sequenceMode } as T;
    }
    if (seg[1] === "apply" && method === "POST") {
      if (!Array.isArray(body)) {
        const list = data.items as PlannedItem[];
        if (!Array.isArray(list) || !list.length || !(data.options as {mode?: string})?.mode) throw new Error("Preview your schedule first.");
        const options = data.options as {mode:string;replace_ids?:string[]};
        if (options.mode === "replace" && !options.replace_ids?.length)
          throw new Error("Select which generated tasks to replace.");
        const profile = doc(db,"users",userId);
        return await runTransaction(db, async tx => {
          const profileSnap = await tx.get(profile);
          const { timezone } = readPreferences(profileSnap.data() || {});
          const applyToday = studyToday(timezone);
          const fresh = await request<PlannerPreview>("planner/preview","POST",data.options);
          if (uid() !== userId || data.fingerprint !== fresh.fingerprint) throw new Error("Your schedule changed. Regenerate the preview.");
          const error = capacityError(list, fresh.capacity);
          if (error) throw new Error(error);
          const groups = new Map<string,Allocation[]>();
          const standalone: PlannedItem[] = [];
          const applyOptions = data.options as { path_id?: string; sequence_mode?: SequenceMode; respect_prerequisites?: boolean };
          const applyMode: SequenceMode = applyOptions.sequence_mode
            || (applyOptions.respect_prerequisites === false ? "parallel" : "strict");
          if (applyMode === "prerequisites" && applyOptions.path_id) {
            const pSnap = await tx.get(userDoc(userId, "paths", String(applyOptions.path_id)));
            const pData = pSnap.data();
            const applyPrereqs: Record<string, string[]> = {};
            if (Array.isArray(pData?.entries)) {
              for (const entry of pData.entries as { course_id?: string; prerequisites?: string[] }[]) {
                if (entry.course_id && Array.isArray(entry.prerequisites)) {
                  applyPrereqs[String(entry.course_id)] = entry.prerequisites.map(String);
                }
              }
            }
            const prereqErr = checkPrerequisiteOrder(list, applyPrereqs);
            if (prereqErr) throw new Error(prereqErr);
          }
          let previous = -1;
          let previousLessonDate = "";
          const previousDateByCourse = new Map<string, string>();
          const revisions = new Set<string>();
          for (const item of list) {
            const slot = item.slot ?? -1;
            const original = fresh.items[slot];
            if (!original || slot <= previous || original.lesson_id !== item.lesson_id ||
              original.course_id !== item.course_id || original.blockId !== item.blockId ||
              (item.blockId && original.date !== item.date)) throw new Error("Invalid or repeated block. Regenerate your plan.");
            previous = slot;
            if (original.kind === "Revision") {
              if (revisions.has(item.date)) throw new Error("Only one revision block per day.");
              revisions.add(item.date);
            } else if (applyMode === "strict") {
              if (item.date < previousLessonDate) throw new Error("Keep lessons in sequence order.");
              previousLessonDate = item.date;
            } else if (original.course_id) {
              const prevCourseDate = previousDateByCourse.get(original.course_id) || "";
              if (item.date < prevCourseDate) throw new Error("Keep lessons ordered within each course.");
              previousDateByCourse.set(original.course_id, item.date);
            }
            if (item.blockId && original.lesson_id) {
              const group = groups.get(item.blockId) || [];
              group.push({lessonId:original.lesson_id, minutes:item.minutes, title:original.title.slice(0,240)});
              groups.set(item.blockId,group);
            } else standalone.push({...original, date:item.date, minutes:item.minutes});
          }
          if (groups.size + standalone.length + fresh.replaceIds.length > 450) throw new Error("Use a shorter date range.");
          const parents = await Promise.all([...groups.keys()].map(id=>tx.get(userDoc(userId,"tasks",id))));
          const replaced = await Promise.all(fresh.replaceIds.map(id=>tx.get(userDoc(userId,"tasks",id))));
          for (const snap of replaced) {
            if (!snap.exists() || snap.get("done") || snap.get("date") <= applyToday) throw new Error("Plan changed. Preview again.");
            tx.delete(snap.ref);
          }
          for (const parent of parents) {
            const extra = groups.get(parent.id)!;
            const merged = [...allocations(parent.data() || {}), ...extra];
            if (!parent.exists() || parent.get("done") || parent.get("cancelled") ||
              merged.reduce((n,a)=>n+a.minutes,0)>parent.get("minutes")) throw new Error("Study block changed. Preview again.");
            tx.update(parent.ref,{allocations:merged,updatedAt:serverTimestamp()});
          }
          for (const item of standalone) tx.set(userDoc(userId,"tasks","plan-"+makeId()),{
            ownerId:userId,courseId:item.course_id || null,lessonId:item.lesson_id,title:item.title.slice(0,240),
            kind:item.kind,date:item.date,minutes:item.minutes,done:false,createdAt:serverTimestamp(),updatedAt:serverTimestamp()
          });
          tx.update(profile,{updatedAt:serverTimestamp()});
          return {count:list.length} as T;
        });
      }
      // Older bulk imports have no preview metadata or lesson references.
      const list = body as Record<string, unknown>[];
      if (list.some(item=>item.lesson_id || item.blockId || item.slot != null)) throw new Error("Regenerate this lesson schedule.");
      const ops: BatchOp[] = [];
      const archived = archivedCourseIds(await view(userId, "courses"));
      for (const item of list) {
        const lid = item.lesson_id ? String(item.lesson_id) : null;
        const cid = item.course_id ? String(item.course_id) : null;
        if (cid && archived.has(cid)) throw new Error("A course was archived. Preview the plan again.");
        ops.push({ type: "set", ref: userDoc(userId, "tasks", "plan-" + makeId()), data: {
          ownerId: userId,
          courseId: cid,
          lessonId: lid,
          title: nonEmptyStr(item.title, 240, "Study task"),
          kind: nonEmptyStr(item.kind, 32, "Lesson"),
          date: item.date ? clampStr(item.date, 10) : null,
          minutes: Math.max(0, Math.min(1440, Number(item.minutes || 25))),
          done: false,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        }});
      }
      await commitOps(ops);
      return { count: list.length } as T;
    }
    if (seg[1] === "recover" && method === "POST") {
      const targetStart = String(data.start || todayStr());
      const tasks = await scheduledTasks(userId);
      const overdue = tasks.filter((t: Record<string, unknown>) => !t.cancelled && !t.done && t.date && t.startMinute == null && !isRoutineOccurrence(String(t.id)) && String(t.date) < targetStart);
      const ops: BatchOp[] = overdue.map((t: Record<string, unknown>, i: number) => ({
        type: "update" as const,
        ref: userDoc(userId, "tasks", String(t.id)),
        data: {
          date: addDays(targetStart, Math.floor(i / 2)),
          updatedAt: serverTimestamp(),
        },
      }));
      await commitOps(ops);
      return { moved: overdue.length } as T;
    }
    if (seg[1] === "recover-batch" && method === "POST") {
      const rawItems = Array.isArray(data.items) ? (data.items as Record<string, unknown>[]) : [];
      if (!rawItems.length) throw new Error("Select at least one overdue task to recover.");
      if (rawItems.length > 100) throw new Error("Recover up to 100 tasks at a time.");
      const mode = String(data.action || "reschedule");
      if (!["distribute", "reschedule", "backlog"].includes(mode)) {
        throw new Error("Invalid recovery action.");
      }

      const result = {
        recovered: [] as string[],
        changed: [] as Array<{ id: string; reason: string }>,
        skipped: [] as Array<{ id: string; reason: string }>,
        failed: [] as Array<{ id: string; reason: string }>,
        unscheduled: [] as Array<{ id: string; reason: string }>,
      };

      const seen = new Set<string>();
      const reservedByDate: Record<string, number> = {};
      const dateUsageLoaded = new Map<string, number>();

      for (const raw of rawItems) {
        const id = String(raw?.id || "").trim();
        if (!id || seen.has(id)) {
          result.skipped.push({ id: id || "unknown", reason: "Duplicate or invalid task ID." });
          continue;
        }
        seen.add(id);
        if (isRoutineOccurrence(id)) {
          result.skipped.push({ id, reason: "Routine occurrences require manual rescheduling." });
          continue;
        }

        const expectedDate = typeof raw.expected_date === "string" ? raw.expected_date : null;
        const expectedMinutes =
          raw.expected_minutes !== undefined ? Number(raw.expected_minutes) : undefined;
        const expectedUpdatedAt =
          typeof raw.expected_updated_at === "string" && raw.expected_updated_at
            ? raw.expected_updated_at
            : undefined;
        const expectedAllocCount =
          raw.expected_allocations_count !== undefined
            ? Number(raw.expected_allocations_count)
            : undefined;

        let targetDate: string | null = null;
        if (mode !== "backlog") {
          try {
            targetDate = parseDate(String(raw.date || ""));
          } catch {
            result.failed.push({ id, reason: "Invalid target date." });
            continue;
          }
        }

        if (mode === "distribute" && targetDate && !dateUsageLoaded.has(targetDate)) {
          try {
            const snap = await getDocs(
              query(userCol(userId, "tasks"), where("date", "==", targetDate)),
            );
            let used = 0;
            snap.forEach((d) => {
              const t = d.data() || {};
              if (!t.cancelled && countsTowardStudy(t.kind)) {
                used += Math.max(0, Number(t.minutes || 0));
              }
            });
            dateUsageLoaded.set(targetDate, used);
          } catch {
            dateUsageLoaded.set(targetDate, 0);
          }
        }

        try {
          const outcome = await runTransaction(db, async (tx) => {
            const profileSnap = await tx.get(doc(db, "users", userId));
            const { daily, timezone } = readPreferences(profileSnap.data() || {});
            const currentToday = studyToday(timezone);
            const ref = userDoc(userId, "tasks", id);
            const snap = await tx.get(ref);
            if (!snap.exists()) {
              return { status: "skipped" as const, reason: "Task no longer exists." };
            }
            const existing = snap.data() || {};
            if (existing.ownerId && String(existing.ownerId) !== userId) {
              return { status: "failed" as const, reason: "Not authorized to update this task." };
            }
            if (existing.done) {
              return { status: "skipped" as const, reason: "Already completed." };
            }
            if (existing.cancelled) {
              return { status: "skipped" as const, reason: "Task was cancelled." };
            }
            if (existing.startMinute != null || existing.timeZone) {
              return { status: "changed" as const, reason: "Task is now timed and requires manual rescheduling." };
            }
            const currentDate = typeof existing.date === "string" ? existing.date : null;
            if (!currentDate || currentDate >= currentToday) {
              return { status: "changed" as const, reason: "Task is no longer overdue." };
            }
            if (expectedDate !== null && currentDate !== expectedDate) {
              return { status: "changed" as const, reason: "Task date changed in another session." };
            }
            if (expectedMinutes !== undefined && Number(existing.minutes || 0) !== expectedMinutes) {
              return { status: "changed" as const, reason: "Task duration changed in another session." };
            }
            if (expectedAllocCount !== undefined) {
              const curAlloc = Array.isArray(existing.allocations) ? existing.allocations.length : 0;
              if (curAlloc !== expectedAllocCount) {
                return { status: "changed" as const, reason: "Task lesson allocations changed elsewhere." };
              }
            }
            if (expectedUpdatedAt) {
              const curUpdated = iso(existing.updatedAt);
              if (curUpdated && curUpdated !== expectedUpdatedAt) {
                return { status: "changed" as const, reason: "Task was updated in another session." };
              }
            }

            if (mode === "distribute" && targetDate && countsTowardStudy(existing.kind)) {
              const existingUsed = (dateUsageLoaded.get(targetDate) || 0) + (reservedByDate[targetDate] || 0);
              const taskMinutes = Math.max(0, Number(existing.minutes || 0));
              if (existingUsed + taskMinutes > daily) {
                return { status: "unscheduled" as const, reason: `Target date ${targetDate} no longer has capacity.` };
              }
              reservedByDate[targetDate] = (reservedByDate[targetDate] || 0) + taskMinutes;
            }

            tx.update(ref, {
              date: targetDate,
              updatedAt: serverTimestamp(),
            });
            return { status: "recovered" as const };
          });

          if (outcome.status === "recovered") result.recovered.push(id);
          else if (outcome.status === "changed") result.changed.push({ id, reason: outcome.reason });
          else if (outcome.status === "skipped") result.skipped.push({ id, reason: outcome.reason });
          else if (outcome.status === "unscheduled") result.unscheduled.push({ id, reason: outcome.reason });
          else result.failed.push({ id, reason: outcome.reason });
        } catch (err) {
          result.failed.push({
            id,
            reason: err instanceof Error ? err.message : "Could not recover task.",
          });
        }
      }
      return result as T;
    }
    if (seg[1] === "clear" && method === "POST") {
      const res = await clearGeneratedTasks();
      return res as T;
    }
  }

  // Sessions
  if (seg[0] === "sessions") {
    if (seg.length === 1 && method === "GET") {
      const rows = [...await view(userId, "sessions")];
      rows.sort((a: Record<string, unknown>, b: Record<string, unknown>) => String(b.date).localeCompare(String(a.date)));
      return rows as T;
    }
    if (seg.length === 1 && method === "POST") {
      const timer = typeof data.timer_id==="string" && /^[a-zA-Z0-9_-]{16,64}$/.test(data.timer_id) ? data.timer_id : null;
      const id = timer ? "timer-"+timer : makeId();
      const payload = {
        ownerId: userId,
        lessonId: data.lesson_id ? String(data.lesson_id) : null,
        date: clampStr(data.date || todayStr(), 10),
        seconds: Math.max(1, Math.min(86400, Math.floor(Number(data.seconds || 60)))),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      const ref = userDoc(userId,"sessions",id);
      if (timer) {
        await runTransaction(db, async tx => {
          const existing = await tx.get(ref);
          if (!existing.exists()) tx.set(ref, payload);
          else if (existing.get("lessonId") !== payload.lessonId || existing.get("date") !== payload.date || existing.get("seconds") !== payload.seconds)
            throw new Error("This interval was already recorded from another tab.");
        });
      } else await setDoc(ref, payload);
      return { ...payload, id, created_at: nowIso, updated_at: nowIso } as T;
    }
    if (seg.length === 2 && method === "DELETE") {
      await deleteDoc(userDoc(userId, "sessions", seg[1]));
      return { ok: true } as T;
    }
  }

  // Practice & Attempts
  if (seg[0] === "practice") {
    if (method !== "GET" && data.kind === "Multiple choice") {
      const options = Array.isArray(data.options) ? data.options.map(String) : [];
      const check = validateMcqOptions(options.join("\n"));
      if (check.error || !check.options.includes(String(data.correct_answer || ""))) {
        throw new Error(check.error || "Select the correct answer.");
      }
      data.options = check.options;
    }
    if (seg.length === 1 && method === "GET") {
      const rows = await view(userId, "practice");
      return rows.map((p: Record<string, unknown>) => practiceView(p)) as T;
    }
    if (seg.length === 1 && method === "POST") {
      const id = makeId();
      const payload = {
        ownerId: userId,
        courseId: data.course_id ? String(data.course_id) : null,
        moduleId: data.module_id ? String(data.module_id) : null,
        lessonId: data.lesson_id ? String(data.lesson_id) : null,
        title: clampStr(data.title, 2000),
        kind: clampStr(data.kind, 40, "Coding exercise"),
        topic: clampStr(data.topic, 80),
        explanation: clampStr(data.explanation, 5000),
        options: Array.isArray(data.options) ? data.options.slice(0, 10).map(String) : [],
        correct_answer: clampStr(data.correct_answer, 500),
        language: clampStr(data.language, 40),
        scheduled_date: data.scheduled_date ? parseDate(String(data.scheduled_date)) : null,
        week:
          data.week === null || data.week === undefined || data.week === ""
            ? null
            : (() => {
                const w = Number(data.week);
                if (!Number.isInteger(w) || w < 1 || w > 999)
                  throw new Error("Week number must be a whole number between 1 and 999.");
                return w;
              })(),
        starter_code: clampStr(data.starter_code, 20000),
        examples: clampStr(data.examples, 5000),
        constraints: clampStr(data.constraints, 1000),
        draft_code: clampStr(data.draft_code, 20000),
        checklist: Array.isArray(data.checklist) ? data.checklist.slice(0, 50) : [],
        done: Boolean(data.done),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      await setDoc(userDoc(userId, "practice", id), payload);
      return practiceView({ ...payload, id, created_at: nowIso, updated_at: nowIso }) as T;
    }
    if (seg.length === 2 && method === "PATCH") {
      const updates: Record<string, unknown> = { updatedAt: serverTimestamp() };
      if ("done" in data) updates.done = Boolean(data.done);
      if ("draft_code" in data) updates.draft_code = clampStr(data.draft_code, 20000);
      if ("checklist" in data && Array.isArray(data.checklist)) updates.checklist = data.checklist.slice(0, 50);
      if ("title" in data) updates.title = nonEmptyStr(data.title, 2000, "Practice prompt", false);
      if ("kind" in data) updates.kind = nonEmptyStr(data.kind, 40, "Coding exercise");
      if ("topic" in data) updates.topic = clampStr(data.topic, 80);
      if ("explanation" in data) updates.explanation = clampStr(data.explanation, 5000);
      if ("options" in data && Array.isArray(data.options)) updates.options = data.options.slice(0, 10).map(String);
      if ("correct_answer" in data) updates.correct_answer = clampStr(data.correct_answer, 500);
      if ("language" in data) updates.language = clampStr(data.language, 40);
      if ("week" in data) {
        if (data.week === null || data.week === undefined || data.week === "") {
          updates.week = null;
        } else {
          const w = Number(data.week);
          if (!Number.isInteger(w) || w < 1 || w > 999)
            throw new Error("Week number must be a whole number between 1 and 999.");
          updates.week = w;
        }
      }
      if ("scheduled_date" in data) updates.scheduled_date = data.scheduled_date ? parseDate(String(data.scheduled_date)) : null;
      if ("starter_code" in data) updates.starter_code = clampStr(data.starter_code, 20000);
      if ("examples" in data) updates.examples = clampStr(data.examples, 5000);
      if ("constraints" in data) updates.constraints = clampStr(data.constraints, 1000);
      if ("course_id" in data) updates.courseId = data.course_id ? String(data.course_id) : null;
      if ("module_id" in data) updates.moduleId = data.module_id ? String(data.module_id) : null;
      if ("lesson_id" in data) updates.lessonId = data.lesson_id ? String(data.lesson_id) : null;
      await updateDoc(userDoc(userId, "practice", seg[1]), updates);
      return { ok: true } as T;
    }
    if (seg.length === 2 && seg[1] === "schedule-batch" && method === "POST") {
      const rawItems = Array.isArray(data.items) ? data.items : [];
      if (!rawItems.length) throw new Error("Select at least one exercise to schedule.");
      if (rawItems.length > 100) throw new Error("Schedule up to 100 exercises at a time.");
      const result: PracticeScheduleBatchResult = { scheduled: [], skipped: [], failed: [] };
      const seenIds = new Set<string>();
      for (const raw of rawItems as Record<string, unknown>[]) {
        const id = String(raw?.id || "").trim();
        if (!id || seenIds.has(id)) {
          result.skipped.push({ id: id || "unknown", reason: "Duplicate or invalid exercise ID." });
          continue;
        }
        seenIds.add(id);
        let parsedDate: string;
        try {
          parsedDate = parseDate(String(raw?.scheduled_date || ""));
        } catch {
          result.failed.push({ id, reason: "Invalid scheduled date." });
          continue;
        }
        let nextWeek: number | null | undefined = undefined;
        if ("week" in raw) {
          if (raw.week === null || raw.week === undefined || raw.week === "") {
            nextWeek = null;
          } else {
            const w = Number(raw.week);
            if (!Number.isInteger(w) || w < 1 || w > 999) {
              result.failed.push({ id, reason: "Week must be a whole number between 1 and 999." });
              continue;
            }
            nextWeek = w;
          }
        }
        const expectedWeek =
          raw.expected_week === null || raw.expected_week === undefined || raw.expected_week === ""
            ? null
            : Number(raw.expected_week);
        try {
          const outcome = await runTransaction(db, async (tx) => {
            const ref = userDoc(userId, "practice", id);
            const snap = await tx.get(ref);
            if (!snap.exists()) return { status: "skipped" as const, reason: "Exercise no longer exists." };
            const existing = snap.data() || {};
            if (existing.ownerId && String(existing.ownerId) !== userId) {
              return { status: "failed" as const, reason: "Not authorized to update this exercise." };
            }
            if (existing.done) return { status: "skipped" as const, reason: "Already completed." };
            if (existing.scheduled_date) return { status: "skipped" as const, reason: "Already scheduled." };
            const existingWeek =
              existing.week === null || existing.week === undefined || existing.week === ""
                ? null
                : Number(existing.week);
            if ("expected_week" in raw && existingWeek !== expectedWeek) {
              return { status: "skipped" as const, reason: "Exercise week changed elsewhere." };
            }
            const patch: Record<string, unknown> = {
              scheduled_date: parsedDate,
              updatedAt: serverTimestamp(),
            };
            if (nextWeek !== undefined && nextWeek !== existingWeek) {
              patch.week = nextWeek;
            }
            tx.update(ref, patch);
            return { status: "scheduled" as const };
          });
          if (outcome.status === "scheduled") result.scheduled.push(id);
          else if (outcome.status === "skipped") result.skipped.push({ id, reason: outcome.reason });
          else result.failed.push({ id, reason: outcome.reason });
        } catch (err) {
          result.failed.push({
            id,
            reason: err instanceof Error ? err.message : "Could not schedule exercise.",
          });
        }
      }
      return result as T;
    }
    if (seg.length === 2 && method === "DELETE") {
      await deleteDoc(userDoc(userId, "practice", seg[1]));
      return { ok: true } as T;
    }
  }

  if (seg[0] === "attempts") {
    if (seg.length === 1 && method === "GET") {
      const items = await view(userId, "practice");
      const batches = await Promise.all(
        items.map((p) => attemptView(userId, String(p.id)).catch(() => [])),
      );
      const all: Record<string, unknown>[] = batches.flat();
      all.sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
      return all as T;
    }
    if (seg.length === 1 && method === "POST") {
      const pid = String(data.practice_id || "");
      const pRef = userDoc(userId, "practice", pid);
      const pSnap = await getDoc(pRef);
      if (!pSnap.exists()) throw new Error("Practice item not found.");
      const p = pSnap.data();
      const answer = clampStr(data.answer, 20000);
      let correct: boolean | null = null;
      let feedback = "Attempt recorded.";
      if ((p.kind === "Multiple choice" || p.kind === "True/False") && p.correct_answer) {
        correct = answer.trim().toLowerCase() === String(p.correct_answer).trim().toLowerCase();
        feedback = correct ? "Correct answer." : "Not quite — review the explanation and retry.";
      }
      const aid = makeId();
      const batch = writeBatch(db);
      batch.set(doc(db, "users", userId, "practice", pid, "attempts", aid), {
        ownerId: userId,
        practiceId: pid,
        answer,
        correct,
        feedback,
        createdAt: serverTimestamp(),
      });
      if (correct === true) {
        batch.update(pRef, { done: true, updatedAt: serverTimestamp() });
      }
      await batch.commit();
      return { id: aid, practice_id: pid, answer, correct, feedback, created_at: nowIso } as T;
    }
  }

  // Decks & Flashcards (SM-2)
  if (seg[0] === "decks") {
    if (seg.length === 1 && method === "GET") return (await listAllCol(userId, "decks")) as T;
    if (seg.length === 1 && method === "POST") {
      const id = makeId();
      const payload = {
        ownerId: userId,
        courseId: data.course_id ? String(data.course_id) : null,
        title: nonEmptyStr(data.title, 200, "Title", false),
        description: clampStr(data.description, 2000),
        tags: clampStr(data.tags, 255),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      await setDoc(userDoc(userId, "decks", id), payload);
      return { ...payload, id, course_id: payload.courseId, created_at: nowIso, updated_at: nowIso } as T;
    }
    if (seg.length === 2 && method === "PATCH") {
      await updateDoc(userDoc(userId, "decks", seg[1]), {
        ...(data.title !== undefined ? { title: nonEmptyStr(data.title, 200, "Deck title", false) } : {}),
        ...(data.description !== undefined ? { description: clampStr(data.description, 2000) } : {}),
        ...(data.tags !== undefined ? { tags: clampStr(data.tags, 255) } : {}),
        updatedAt: serverTimestamp(),
      });
      return { ok: true } as T;
    }
    if (seg.length === 2 && method === "DELETE") {
      const cards = await listAllCol(userId, "cards");
      const ops: BatchOp[] = cards
        .filter((c) => c.deckId === seg[1])
        .map((c) => ({ type: "delete", ref: userDoc(userId, "cards", String(c.id)) }));
      ops.push({ type: "delete", ref: userDoc(userId, "decks", seg[1]) });
      await commitOps(ops);
      return { ok: true } as T;
    }
  }

  if (seg[0] === "cards") {
    if (seg[1] === "due" && method === "GET") {
      const cards = await view(userId, "cards");
      const dk = params.get("deck_id");
      const today = todayStr();
      return cards.filter((c: Record<string, unknown>) => !c.suspended && String(c.due_date) <= today && (!dk || c.deckId === dk)) as T;
    }
    if (seg[1] === "reviews" && method === "GET") {
      const rows = [...await view(userId, "card_reviews")];
      rows.sort((a: Record<string, unknown>, b: Record<string, unknown>) => String(b.reviewed_at).localeCompare(String(a.reviewed_at)));
      return rows as T;
    }
    if (seg[2] === "review" && method === "POST") {
      const cardId = seg[1];
      const cardRef = userDoc(userId, "cards", cardId);
      const cardSnap = await getDoc(cardRef);
      if (!cardSnap.exists()) throw new Error("Flashcard not found.");
      const c = cardSnap.data();
      const rating = String(data.rating || "").toLowerCase();
      const res = computeSm2(rating, Number(c.ease_factor || 2.5), Number(c.interval || 0), Number(c.repetitions || 0), Number(c.lapses || 0));
      const rid = makeId();
      const batch = writeBatch(db);
      batch.update(cardRef, {
        ease_factor: res.ease_factor,
        interval: res.interval,
        repetitions: res.repetitions,
        lapses: res.lapses,
        due_date: res.due_date,
        updatedAt: serverTimestamp(),
      });
      batch.set(userDoc(userId, "card_reviews", rid), {
        ownerId: userId,
        cardId,
        deckId: String(c.deckId),
        rating,
        previous_interval: Number(c.interval || 0),
        new_interval: res.interval,
        ease_factor: res.ease_factor,
        reviewedAt: serverTimestamp(),
      });
      await batch.commit();
      return {
        card: { ...mapDoc(cardId, c), ...res },
        review: { id: rid, card_id: cardId, deck_id: c.deckId, rating, previous_interval: Number(c.interval || 0), new_interval: res.interval, ease_factor: res.ease_factor, reviewed_at: nowIso },
      } as T;
    }
    if (seg.length === 1 && method === "GET") {
      const cards = await view(userId, "cards");
      const dk = params.get("deck_id");
      return (dk ? cards.filter((c: Record<string, unknown>) => c.deckId === dk) : cards) as T;
    }
    if (seg.length === 1 && method === "POST") {
      const deckId = nonEmptyStr(data.deck_id, 128, "Deck", false);
      const id = makeId();
      const payload = {
        ownerId: userId,
        deckId,
        lessonId: data.lesson_id ? String(data.lesson_id) : null,
        noteId: data.note_id ? String(data.note_id) : null,
        kind: ["qa", "code", "concept"].includes(String(data.kind)) ? String(data.kind) : "qa",
        front: nonEmptyStr(data.front, 5000, "Card front", false),
        back: nonEmptyStr(data.back, 10000, "Card back", false),
        code_language: clampStr(data.code_language, 40),
        ease_factor: 2.5,
        interval: 0,
        repetitions: 0,
        lapses: 0,
        due_date: todayStr(),
        suspended: Boolean(data.suspended),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      await setDoc(userDoc(userId, "cards", id), payload);
      return { ...payload, id, deck_id: payload.deckId, lesson_id: payload.lessonId, note_id: payload.noteId, created_at: nowIso, updated_at: nowIso } as T;
    }
    if (seg.length === 2 && method === "PATCH") {
      const updates: Record<string, unknown> = { updatedAt: serverTimestamp() };
      if ("deck_id" in data) updates.deckId = nonEmptyStr(data.deck_id, 128, "Deck", false);
      for (const k of ["front", "back", "kind", "code_language", "suspended"]) {
        if (!(k in data)) continue;
        if (k === "suspended") updates[k] = Boolean(data[k]);
        else if (k === "front") updates[k] = nonEmptyStr(data[k], 5000, "Card front", false);
        else if (k === "back") updates[k] = nonEmptyStr(data[k], 10000, "Card back", false);
        else updates[k] = clampStr(data[k], 10000);
      }
      await updateDoc(userDoc(userId, "cards", seg[1]), updates);
      return { ok: true } as T;
    }
    if (seg.length === 2 && method === "DELETE") {
      await deleteDoc(userDoc(userId, "cards", seg[1]));
      return { ok: true } as T;
    }
  }

  // Analytics (100% real data from Firestore)
  if (seg[0] === "analytics" && method === "GET") {
    const [sessions, tasks, allCourses, progressList, practice, cards, reviews, resources, bookmarks, notes] =
      await Promise.all([
        view(userId, "sessions"),
        view(userId, "tasks"),
        listCoursesSummary(userId),
        view(userId, "progress"),
        view(userId, "practice"),
        view(userId, "cards"),
        view(userId, "card_reviews"),
        view(userId, "resources"),
        view(userId, "bookmarks"),
        view(userId, "notes"),
      ]);
    const days: Record<string, number> = {};
    let actualTotal = 0;
    for (const s of sessions) {
      const d = String(s.date);
      const sec = Number(s.seconds || 0);
      days[d] = (days[d] || 0) + sec;
      actualTotal += sec;
    }
    const today = todayStr();
    const archived = archivedCourseIds(allCourses);
    const courses = allCourses.filter(c => !archived.has(c.id));
    const plannedDays: Record<string, number> = {};
    let plannedTotalMinutes = 0;
    for (const t of tasks) {
      if (!inSchedule(t, archived) || !countsTowardStudy(t.kind)) continue;
      if (t.date) {
        const d = String(t.date);
        plannedDays[d] = (plannedDays[d] || 0) + Number(t.minutes || 0);
        if (!t.done && d >= today) plannedTotalMinutes += Number(t.minutes || 0);
      }
    }
    const weekStart = addDays(today, -6);
    const weeklySeconds = Object.entries(days).reduce((s, [d, sec]) => (d >= weekStart && d <= today ? s + sec : s), 0);

    let streak = 0;
    for (let i = 0, count = Object.keys(days).length; i <= count; i++) {
      const d = addDays(today, -i);
      if (days[d] > 0) streak++;
      else if (i > 0) break;
    }
    const activeSorted = Object.keys(days).filter((d) => days[d] > 0).sort();
    let longest = 0;
    let cur = 0;
    for (let i = 0; i < activeSorted.length; i++) {
      cur = i > 0 && addDays(activeSorted[i - 1], 1) === activeSorted[i] ? cur + 1 : 1;
      if (cur > longest) longest = cur;
    }

    const reviewDays: Record<string, { count: number; passed: number }> = {};
    let passedReviews = 0;
    for (const r of reviews) {
      const d = String(r.reviewed_at || "").slice(0, 10) || today;
      reviewDays[d] ||= { count: 0, passed: 0 };
      reviewDays[d].count++;
      if (r.rating !== "again") {
        reviewDays[d].passed++;
        passedReviews++;
      }
    }

    let objAttempts = 0;
    let objCorrect = 0;
    const topicMap = new Map<string, { attempts: number; correct: number }>();
    const failByLesson = new Map<string, number>();
    const gradablePractice = practice.filter(
      (p) => p.kind === "Multiple choice" || p.kind === "True/False",
    );
    for (const p of gradablePractice) {
      const atts = await attemptView(userId, String(p.id));
      for (const a of atts) {
        if (typeof a.correct === "boolean") {
          objAttempts++;
          if (a.correct) objCorrect++;
          else if (p.lessonId) failByLesson.set(String(p.lessonId), (failByLesson.get(String(p.lessonId)) || 0) + 1);
          const topic = String(p.topic || "General");
          const curT = topicMap.get(topic) || { attempts: 0, correct: 0 };
          curT.attempts++;
          if (a.correct) curT.correct++;
          topicMap.set(topic, curT);
        }
      }
    }

    const bmSet = new Set(bookmarks.map((b: Record<string, unknown>) => String(b.lessonId)));
    const noteCounts = new Map<string, number>();
    notes.forEach((n: Record<string, unknown>) => {
      if (n.lessonId) noteCounts.set(String(n.lessonId), (noteCounts.get(String(n.lessonId)) || 0) + 1);
    });
    const indexedLessons = new Map<string, {courseId: string; lesson: Record<string, unknown>}>();
    for (const course of courses) {
      const courseId = String(course.id);
      for (const lesson of await lessonView(userId, courseId)) indexedLessons.set(String(lesson.id), {courseId, lesson});
    }
    const difficultLessons: Record<string, unknown>[] = [];
    for (const [lid, count] of failByLesson.entries()) {
      const f = indexedLessons.get(lid);
      if (f) {
        difficultLessons.push({
          id: lid,
          title: f.lesson.title,
          course_id: f.courseId,
          bookmarked: bmSet.has(lid),
          note_count: noteCounts.get(lid) || 0,
          failed_attempts: count,
        });
      }
    }

    const estRemaining = courses.reduce((s: number, c: Record<string, unknown>) => s + Number(c.remaining || 0), 0);
    const dueCards = cards.filter((c: Record<string, unknown>) => !c.suspended && String(c.due_date) <= today).length;
    const recentResources = [...resources]
      .sort((a: Record<string, unknown>, b: Record<string, unknown>) => String(b.accessed || "").localeCompare(String(a.accessed || "")) || String(b.updated_at).localeCompare(String(a.updated_at)))
      .slice(0, 5);

    const recentProgress = [...progressList]
      .filter((p) => p.accessed && p.courseId && indexedLessons.has(String(p.id)))
      .sort((a, b) => String(b.accessed).localeCompare(String(a.accessed)))
      .slice(0, 6);
    const recentLessons: Record<string, unknown>[] = [];
    for (const p of recentProgress) {
      const found = indexedLessons.get(String(p.id));
      if (found) recentLessons.push({
        ...found.lesson, course_id: found.courseId,
        progress: {seconds: Number(p.seconds || 0), ended: Boolean(p.ended),
          completed: p.completed || null, understanding: normalizeUnderstanding(p.understanding), accessed: p.accessed},
      });
    }

    const knownCourseIds = new Set(allCourses.map((c) => String(c.id)));
    const allIndexedLessons = new Map<string, string>();
    for (const [lid, entry] of indexedLessons.entries()) {
      allIndexedLessons.set(lid, entry.courseId);
    }
    const needsArchivedLookup = sessions.some((s) => {
      const sec = Number(s.seconds || 0);
      if (sec <= 0) return false;
      if (s.courseId && knownCourseIds.has(String(s.courseId))) return false;
      if (s.lessonId && allIndexedLessons.has(String(s.lessonId))) return false;
      return Boolean(s.lessonId);
    });
    if (needsArchivedLookup) {
      const archivedCourses = allCourses.filter((c) => archived.has(String(c.id)));
      const CONCURRENCY = 5;
      for (let i = 0; i < archivedCourses.length; i += CONCURRENCY) {
        const chunk = archivedCourses.slice(i, i + CONCURRENCY);
        const batchLessons = await Promise.all(
          chunk.map(async (course) => {
            const cid = String(course.id);
            const lessons = await lessonView(userId, cid);
            return { cid, lessons };
          }),
        );
        for (const { cid, lessons } of batchLessons) {
          for (const lesson of lessons) {
            allIndexedLessons.set(String(lesson.id), cid);
          }
        }
      }
    }
    const courseSeconds = new Map<string, number>();
    let unattributedSeconds = 0;
    for (const s of sessions) {
      const sec = Number(s.seconds || 0);
      if (sec <= 0) continue;
      const directCid =
        s.courseId && knownCourseIds.has(String(s.courseId)) ? String(s.courseId) : undefined;
      const cid = directCid || (s.lessonId ? allIndexedLessons.get(String(s.lessonId)) : undefined);
      if (cid) courseSeconds.set(cid, (courseSeconds.get(cid) || 0) + sec);
      else unattributedSeconds += sec;
    }
    const courseMetaById = new Map<string, Record<string, unknown>>();
    for (const c of allCourses) courseMetaById.set(String(c.id), c as Record<string, unknown>);
    const courseTime = [...courseSeconds.entries()]
      .map(([course_id, seconds]) => {
        const meta = courseMetaById.get(course_id);
        return {
          course_id,
          title: String(meta?.title || "Course"),
          seconds,
          archived: Boolean(meta?.archived),
        };
      })
      .sort((a, b) => b.seconds - a.seconds);

    return {
      days,
      planned_days: plannedDays,
      sessions: sessions.length,
      actual_total_seconds: actualTotal,
      planned_total_minutes: plannedTotalMinutes,
      estimated_remaining_seconds: estRemaining,
      weekly_seconds: weeklySeconds,
      streak_days: streak,
      longest_streak: longest,
      lessons: progressList.filter((p: Record<string, unknown>) => p.completed).length,
      practice: practice.filter((p: Record<string, unknown>) => p.done).length,
      practice_total: practice.length,
      objective_attempts: objAttempts,
      practice_accuracy: objAttempts ? Math.round((100 * objCorrect) / objAttempts) : null,
      topic_mastery: [...topicMap.entries()].map(([topic, v]) => ({
        topic,
        attempts: v.attempts,
        correct: v.correct,
        accuracy: Math.round((100 * v.correct) / v.attempts),
      })),
      due_cards: dueCards,
      total_cards: cards.length,
      reviews_total: reviews.length,
      review_retention: reviews.length ? Math.round((100 * passedReviews) / reviews.length) : null,
      review_days: reviewDays,
      difficult_lessons: difficultLessons,
      recent: recentLessons,
      recent_resources: recentResources,
      recent_notes: [...notes].sort((a,b)=>String(b.updated_at).localeCompare(String(a.updated_at))).slice(0,3),
      recent_bookmarks: [...bookmarks].sort((a,b)=>String(b.created_at).localeCompare(String(a.created_at))).slice(0,3),
      next_review: cards.filter(c=>!c.suspended).map(c=>String(c.due_date)).sort()[0],
      course_time: courseTime,
      unattributed_seconds: unattributedSeconds,
    } as T;
  }

  // Global 8-entity Search
  if (seg[0] === "search" && method === "GET") {
    const q = (params.get("q") || "").trim().toLowerCase();
    if (!q) return [] as T;
    const [courses, paths, notes, resources, practice, cards] = await Promise.all([
      view(userId, "courses"),
      view(userId, "paths"),
      view(userId, "notes"),
      view(userId, "resources"),
      view(userId, "practice"),
      view(userId, "cards"),
    ]);
    const hits: { id: string; title: string; kind: string; path: string }[] = [];
    for (const c of courses) {
      if (String(c.title).toLowerCase().includes(q)) hits.push({ id: String(c.id), title: String(c.title), kind: "courses", path: `/courses/${c.id}` });
      const [mods, lessons] = await Promise.all([
        listAllSubCol(userId, "courses", String(c.id), "modules"),
        lessonView(userId, String(c.id)),
      ]);
      mods.filter((m: Record<string, unknown>) => String(m.title).toLowerCase().includes(q)).forEach((m: Record<string, unknown>) => {
        hits.push({ id: String(m.id), title: String(m.title), kind: "modules", path: `/courses/${c.id}/build` });
      });
      lessons.filter((l: Record<string, unknown>) => String(l.title).toLowerCase().includes(q)).forEach((l: Record<string, unknown>) => {
        hits.push({ id: String(l.id), title: String(l.title), kind: "lessons", path: `/courses/${c.id}/learn/${l.id}` });
      });
    }
    paths.filter((p: Record<string, unknown>) => String(p.title).toLowerCase().includes(q)).forEach((p: Record<string, unknown>) => hits.push({ id: String(p.id), title: String(p.title), kind: "paths", path: "/paths" }));
    notes.filter((n: Record<string, unknown>) => `${n.title} ${n.body}`.toLowerCase().includes(q)).forEach((n: Record<string, unknown>) => hits.push({ id: String(n.id), title: String(n.title), kind: "notes", path: "/notes" }));
    resources.filter((r: Record<string, unknown>) => `${r.title} ${r.tags}`.toLowerCase().includes(q)).forEach((r: Record<string, unknown>) => hits.push({ id: String(r.id), title: String(r.title), kind: "resources", path: "/resources" }));
    practice.filter((p: Record<string, unknown>) => `${p.title} ${p.topic}`.toLowerCase().includes(q)).forEach((p: Record<string, unknown>) => hits.push({ id: String(p.id), title: String(p.title).slice(0, 80), kind: "practice", path: "/practice" }));
    cards.filter((c: Record<string, unknown>) => `${c.front} ${c.back}`.toLowerCase().includes(q)).forEach((c: Record<string, unknown>) => hits.push({ id: String(c.id), title: String(c.front).slice(0, 80), kind: "flashcards", path: "/revision" }));
    try {
      const mistakes = await view(userId, "mistakes");
      mistakes.filter((m: Record<string, unknown>) => `${m.title} ${m.topic} ${m.question}`.toLowerCase().includes(q)).forEach((m: Record<string, unknown>) => hits.push({ id: String(m.id), title: String(m.title).slice(0, 80), kind: "mistakes", path: "/mistakes" }));
    } catch {
      // Mistake rules may not be deployed yet
    }
    return hits as T;
  }

  // Mistake Notebook
  if (seg[0] === "mistakes") {
    const validCategories = ["Conceptual misunderstanding", "Incorrect approach", "Implementation mistake", "Syntax error", "Missed edge case", "Time complexity", "Calculation error", "Other"];
    const normalizeMistake = (m: Record<string, unknown>) => ({
      ...m,
      course_id: m.courseId || null,
      lesson_id: m.lessonId || null,
      practice_id: m.practiceId || null,
      question: String(m.question || ""),
      attempted_answer: String(m.attempted_answer || ""),
      correct_answer: String(m.correct_answer || ""),
      explanation: String(m.explanation || ""),
      category: validCategories.includes(String(m.category)) ? String(m.category) : "Other",
      custom_category: String(m.custom_category || ""),
      topic: String(m.topic || ""),
      difficulty: String(m.difficulty || "Medium"),
      confidence: ["low", "medium", "high"].includes(String(m.confidence)) ? String(m.confidence) : "low",
      next_review: m.next_review ? String(m.next_review) : null,
      resolved: Boolean(m.resolved),
      fingerprint: String(m.fingerprint || ""),
    });
    if (seg.length === 1 && method === "GET") {
      const rows = [...await view(userId, "mistakes")].map(normalizeMistake);
      rows.sort((a, b) => String((b as Record<string, unknown>).updated_at || "").localeCompare(String((a as Record<string, unknown>).updated_at || "")));
      return rows as T;
    }
    if (seg.length === 1 && method === "POST") {
      const title = nonEmptyStr(data.title, 240, "Mistake title", false);
      const category = validCategories.includes(String(data.category)) ? String(data.category) : "Other";
      const fp = clampStr(data.fingerprint, 280);
      if (fp) {
        const existing = await listAllCol(userId, "mistakes");
        const dup = existing.find((x) => !x.resolved && String(x.fingerprint || "") === fp);
        if (dup) {
          throw new Error("An unresolved mistake with this exact title and category already exists.");
        }
      }
      const id = makeId();
      const payload = {
        ownerId: userId,
        title,
        question: clampStr(data.question, 5000),
        attempted_answer: clampStr(data.attempted_answer, 20000),
        correct_answer: clampStr(data.correct_answer, 20000),
        explanation: clampStr(data.explanation, 5000),
        category,
        custom_category: clampStr(data.custom_category, 80),
        courseId: data.course_id ? clampStr(data.course_id, 128) : null,
        lessonId: data.lesson_id ? clampStr(data.lesson_id, 128) : null,
        practiceId: data.practice_id ? clampStr(data.practice_id, 128) : null,
        topic: clampStr(data.topic, 80),
        difficulty: clampStr(data.difficulty, 32, "Medium"),
        confidence: ["low", "medium", "high"].includes(String(data.confidence)) ? String(data.confidence) : "low",
        next_review: data.next_review ? clampStr(data.next_review, 10) : null,
        resolved: Boolean(data.resolved),
        fingerprint: fp,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      await setDoc(userDoc(userId, "mistakes", id), payload);
      return normalizeMistake({ ...payload, id, created_at: nowIso, updated_at: nowIso }) as T;
    }
    if (seg.length === 2 && method === "PATCH") {
      const ref = userDoc(userId, "mistakes", seg[1]);
      const patch: Record<string, unknown> = { updatedAt: serverTimestamp() };
      if (data.title !== undefined) patch.title = nonEmptyStr(data.title, 240, "Mistake title", false);
      if (data.question !== undefined) patch.question = clampStr(data.question, 5000);
      if (data.attempted_answer !== undefined) patch.attempted_answer = clampStr(data.attempted_answer, 20000);
      if (data.correct_answer !== undefined) patch.correct_answer = clampStr(data.correct_answer, 20000);
      if (data.explanation !== undefined) patch.explanation = clampStr(data.explanation, 5000);
      if (data.category !== undefined) patch.category = validCategories.includes(String(data.category)) ? String(data.category) : "Other";
      if (data.custom_category !== undefined) patch.custom_category = clampStr(data.custom_category, 80);
      if (data.course_id !== undefined) patch.courseId = data.course_id ? clampStr(data.course_id, 128) : null;
      if (data.lesson_id !== undefined) patch.lessonId = data.lesson_id ? clampStr(data.lesson_id, 128) : null;
      if (data.practice_id !== undefined) patch.practiceId = data.practice_id ? clampStr(data.practice_id, 128) : null;
      if (data.topic !== undefined) patch.topic = clampStr(data.topic, 80);
      if (data.difficulty !== undefined) patch.difficulty = clampStr(data.difficulty, 32, "Medium");
      if (data.confidence !== undefined) patch.confidence = ["low", "medium", "high"].includes(String(data.confidence)) ? String(data.confidence) : "low";
      if (data.next_review !== undefined) patch.next_review = data.next_review ? clampStr(data.next_review, 10) : null;
      if (data.resolved !== undefined) patch.resolved = Boolean(data.resolved);
      if (data.fingerprint !== undefined) patch.fingerprint = clampStr(data.fingerprint, 280);
      await updateDoc(ref, patch);
      return { ok: true } as T;
    }
    if (seg.length === 2 && method === "DELETE") {
      await deleteDoc(userDoc(userId, "mistakes", seg[1]));
      return { ok: true } as T;
    }
  }

  // Historical beta feedback (read-only in Firestore; new feedback is sent via direct email API only)
  if (seg[0] === "feedback") {
    if (seg.length === 1 && method === "GET") {
      const rows = [...await view(userId, "feedback")];
      rows.sort((a, b) => String(b.created_at || "").localeCompare(String(a.created_at || "")));
      return rows as T;
    }
    throw new Error("New feedback is sent directly by email and is not stored in Firestore.");
  }

  // YouTube import (manual or previewed metadata written directly to Firestore)
  if (seg[0] === "youtube" && seg[1] === "import" && method === "POST") {
    const rawItems = Array.isArray(data.items)
      ? (data.items as ImportVideoItem[])
      : [];
    const rawModules = Array.isArray(data.modules)
      ? (data.modules as ImportModulePlan[])
      : [];

    const modules: ImportModulePlan[] = rawModules.length
      ? rawModules
      : rawItems.length
        ? [
            {
              module_id: data.module_id ? String(data.module_id) : null,
              title: clampStr(data.module_title, 200, "Lessons"),
              items: rawItems,
            },
          ]
        : [];

    const result = await importStructuredCourse({
      key: typeof data.key === "string" ? data.key : undefined,
      course_id: data.course_id ? String(data.course_id) : null,
      course: {
        title: clampStr(data.course_title, 200, "Imported YouTube Course"),
        description: clampStr(data.description, 5000),
        category: clampStr(data.category, 80, "YouTube"),
        cover: clampStr(data.cover, 20, "Alpine"),
        difficulty: clampStr(data.difficulty, 20, "Beginner"),
        tags: clampStr(data.tags, 255, "youtube"),
        objectives: clampStr(data.objectives, 2000),
        prerequisites: clampStr(data.prerequisites, 2000),
        deadline: data.deadline ? clampStr(data.deadline, 10) : null,
      },
      modules,
      skip_duplicates: data.skip_duplicates !== false,
    });
    if (result.partial && result.error) {
      throw new Error(result.error);
    }
    return result as T;
  }

  throw new Error(`Unsupported Firestore path: ${method} ${cleanPath}`);
}

export type ImportVideoItem = {
  url: string;
  title?: string;
  duration?: number;
  creator?: string;
  thumbnail?: string;
  embeddable?: boolean;
  video_id?: string;
};

export type ImportModulePlan = {
  module_id?: string | null;
  title: string;
  items: ImportVideoItem[];
};

export type ImportProgress = {
  phase: "course" | "modules" | "lessons" | "done";
  completed: number;
  total: number;
  batchIndex: number;
  batchCount: number;
  message: string;
};

export type FailedImportBatch = {
  module_id: string;
  module_title: string;
  items: ImportVideoItem[];
  error: string;
};

export type ImportCourseInput = {
  key?: string;
  course_id?: string | null;
  course?: {
    title?: string;
    description?: string;
    category?: string;
    cover?: string;
    playlistThumbnail?: string;
    usePlaylistCover?: boolean;
    difficulty?: string;
    tags?: string;
    objectives?: string;
    prerequisites?: string;
    deadline?: string | null;
  };
  modules: ImportModulePlan[];
  skip_duplicates?: boolean;
};

export type ImportCourseResult = {
  course_id: string;
  module_id: string;
  module_count: number;
  count: number;
  skipped: number;
  first_lesson_id: string | null;
  created_modules: Array<{ id: string; title: string }>;
  partial: boolean;
  cancelled?: boolean;
  failed_count: number;
  failed_batches: FailedImportBatch[];
  error?: string;
};

export async function importStructuredCourse(
  input: ImportCourseInput,
  onProgress?: (p: ImportProgress) => void,
  options?: { isCancelled?: () => boolean },
): Promise<ImportCourseResult> {
  const userId = uid();
  const idempKey = input.key ? `${userId}:${input.key}` : "";
  if (idempKey && processedImportKeys.has(idempKey)) {
    const cached = processedImportKeys.get(idempKey)!;
    return {
      course_id: cached.course_id,
      module_id: cached.module_id,
      module_count: 1,
      count: cached.count,
      skipped: cached.skipped || 0,
      first_lesson_id: cached.first_lesson_id || null,
      created_modules: [],
      partial: false,
      failed_count: 0,
      failed_batches: [],
    };
  }
  if (idempKey && inFlightImports.has(idempKey)) {
    return inFlightImports.get(idempKey)!;
  }
  const run = runImportStructuredCourse(userId, idempKey, input, onProgress, options);
  if (idempKey) {
    inFlightImports.set(idempKey, run);
    const clearInFlight = () => {
      if (inFlightImports.get(idempKey) === run) inFlightImports.delete(idempKey);
    };
    run.then(clearInFlight, clearInFlight);
  }
  return run;
}

async function runImportStructuredCourse(
  userId: string,
  idempKey: string,
  input: ImportCourseInput,
  onProgress?: (p: ImportProgress) => void,
  options?: { isCancelled?: () => boolean },
): Promise<ImportCourseResult> {

  const nonEmptyModules = input.modules.filter((m) => m.items.length > 0);
  if (!nonEmptyModules.length) {
    throw new Error("Select at least one video to import.");
  }

  const nowIso = new Date().toISOString();
  const skipDuplicates = input.skip_duplicates !== false;

  type ValidLesson = {
    videoId: string;
    canonical: string;
    item: ImportVideoItem;
  };
  const validModules: Array<{
    module_id?: string | null;
    title: string;
    lessons: ValidLesson[];
  }> = [];

  for (const mod of nonEmptyModules) {
    const lessons: ValidLesson[] = [];
    for (const item of mod.items) {
      const url = safeHttpUrl(
        item.url || (item.video_id ? `https://www.youtube.com/watch?v=${item.video_id}` : ""),
      );
      const videoId =
        extractVideoId(url) ||
        (item.video_id && /^[A-Za-z0-9_-]{11}$/.test(item.video_id) ? item.video_id : "");
      if (!videoId) {
        throw new Error("Enter a valid YouTube watch, Shorts, live, embed, or youtu.be URL.");
      }
      lessons.push({
        videoId,
        canonical: `https://www.youtube.com/watch?v=${videoId}`,
        item,
      });
    }
    validModules.push({
      module_id: mod.module_id || null,
      title: clampStr(mod.title.trim(), 200, "Lessons") || "Lessons",
      lessons,
    });
  }

  let courseId = input.course_id ? String(input.course_id) : "";
  const existingVideoIds = new Set<string>();
  const existingModuleCountMap = new Map<string, number>();
  let existingModCount = 0;

  if (!courseId) {
    onProgress?.({
      phase: "course",
      completed: 0,
      total: validModules.reduce((n, m) => n + m.lessons.length, 0),
      batchIndex: 0,
      batchCount: 1,
      message: "Creating course…",
    });
    courseId = makeId();
    const cover = VALID_COVERS.has(String(input.course?.cover || ""))
      ? String(input.course!.cover)
      : "Alpine";
    const difficulty = VALID_DIFFICULTIES.has(String(input.course?.difficulty || ""))
      ? String(input.course!.difficulty)
      : "Beginner";
    try {
      await setDoc(userDoc(userId, "courses", courseId), {
        ownerId: userId,
        title: clampStr(input.course?.title?.trim(), 200, "Imported YouTube Course") || "Imported YouTube Course",
        description: clampStr(input.course?.description?.trim(), 5000),
        category: clampStr(input.course?.category?.trim(), 80, "YouTube") || "YouTube",
        cover,
        ...playlistCover(input.course),
        difficulty,
        tags: clampStr(input.course?.tags?.trim(), 255, "youtube"),
        objectives: clampStr(input.course?.objectives?.trim(), 2000),
        prerequisites: clampStr(input.course?.prerequisites?.trim(), 2000),
        deadline: input.course?.deadline ? clampStr(input.course.deadline, 10) : null,
        archived: false,
        version: 1,
        accessed: nowIso,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      clearStudyCache();
    } catch (e) {
      handleFirestoreError(e, OperationType.CREATE, `users/${userId}/courses/${courseId}`);
    }
  } else {
    const [existingMods, existingLessons] = await Promise.all([
      listAllSubCol(userId, "courses", courseId, "modules"),
      listAllSubCol(userId, "courses", courseId, "lessons"),
    ]);
    const destinations = new Set(existingMods.map(m=>m.id));
    if (validModules.some(m=>m.module_id && !destinations.has(m.module_id)))
      throw new Error("A destination module is missing. Choose an existing module and try again.");
    existingModCount = existingMods.reduce((n,m)=>Math.max(n,Number(m.position||0)+1),0);
    for (const l of existingLessons) {
      const vid = String(l.video_id || "");
      if (vid) existingVideoIds.add(vid);
      const mid = String(l.moduleId || "");
      if (mid) existingModuleCountMap.set(mid, Math.max(existingModuleCountMap.get(mid) || 0, Number(l.position||0)+1));
    }
  }

  const seenInImport = new Set<string>(skipDuplicates ? existingVideoIds : []);
  let skipped = 0;

  const resolvedPlan: Array<{
    module_id: string | null;
    title: string;
    lessons: ValidLesson[];
  }> = [];

  for (const mod of validModules) {
    const kept: ValidLesson[] = [];
    for (const entry of mod.lessons) {
      if (skipDuplicates && seenInImport.has(entry.videoId)) {
        skipped++;
        continue;
      }
      seenInImport.add(entry.videoId);
      kept.push(entry);
    }
    if (kept.length > 0) {
      resolvedPlan.push({
        module_id: mod.module_id || null,
        title: mod.title,
        lessons: kept,
      });
    }
  }

  const totalLessons = resolvedPlan.reduce((n, m) => n + m.lessons.length, 0);
  if (totalLessons === 0) {
    return {
      course_id: courseId,
      module_id: resolvedPlan[0]?.module_id || "",
      module_count: 0,
      count: 0,
      skipped,
      first_lesson_id: null,
      created_modules: [],
      partial: false,
      failed_count: 0,
      failed_batches: [],
    };
  }

  onProgress?.({
    phase: "modules",
    completed: 0,
    total: totalLessons,
    batchIndex: 0,
    batchCount: Math.max(1, Math.ceil(totalLessons / 400)),
    message: "Creating modules…",
  });

  const moduleOps: BatchOp[] = [];
  const createdModules: Array<{ id: string; title: string }> = [];
  let nextModPos = existingModCount;

  const preparedModules: Array<{
    module_id: string;
    title: string;
    startPos: number;
    lessons: ValidLesson[];
  }> = [];

  for (const mod of resolvedPlan) {
    let mid = mod.module_id || "";
    let startPos = 0;
    if (!mid) {
      mid = makeId();
      moduleOps.push({
        type: "set",
        ref: doc(db, "users", userId, "courses", courseId, "modules", mid),
        data: {
          ownerId: userId,
          courseId,
          title: mod.title,
          position: nextModPos++,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        },
      });
      createdModules.push({ id: mid, title: mod.title });
    } else {
      startPos = existingModuleCountMap.get(mid) || 0;
    }
    preparedModules.push({
      module_id: mid,
      title: mod.title,
      startPos,
      lessons: mod.lessons,
    });
  }

  // Keep the course ID and acknowledged module IDs even if a later batch fails.
  // Retrying the remaining plan then appends to this course.
  const pending = new Set(createdModules.map(m => m.id));
  for (let offset = 0; offset < moduleOps.length; offset += 400) {
    const cancelled = !!options?.isCancelled?.();
    try {
      if (cancelled) throw new Error("Cancelled before saving the next module batch.");
      const ops = moduleOps.slice(offset, offset+400);
      await commitOps(ops);
      for (const op of ops) pending.delete(op.ref.id);
    } catch (e) {
      const error = e instanceof Error ? e.message : "Could not save modules.";
      const saved = preparedModules.filter(m=>!pending.has(m.module_id));
      return {
        course_id:courseId, module_id:saved[0]?.module_id || "", module_count:saved.length,
        count:0, skipped, first_lesson_id:null, partial:true, cancelled, error,
        created_modules:createdModules.filter(m=>!pending.has(m.id)),
        failed_count:totalLessons,
        failed_batches:preparedModules.map(m=>({
          module_id:pending.has(m.module_id) ? "" : m.module_id,
          module_title:m.title, items:m.lessons.map(x=>x.item), error
        })),
      };
    }
  }

  type QueuedLesson = {
    module_id: string;
    module_title: string;
    position: number;
    lessonId: string;
    entry: ValidLesson;
  };
  const queue: QueuedLesson[] = [];
  for (const m of preparedModules) {
    m.lessons.forEach((entry, idx) => {
      queue.push({
        module_id: m.module_id,
        module_title: m.title,
        position: m.startPos + idx,
        lessonId: makeId(),
        entry,
      });
    });
  }

  const CHUNK = 400;
  const batchCount = Math.ceil(queue.length / CHUNK);
  let imported = 0;
  let firstLessonId: string | null = null;
  const failedBatches: FailedImportBatch[] = [];
  let lastErrorMsg = "";
  let cancelled = false;

  for (let i = 0; i < queue.length; i += CHUNK) {
    if (options?.isCancelled?.()) {
      cancelled = true;
      lastErrorMsg = "Import cancelled. Already-saved lessons are kept safely.";
      const byMod = new Map<string, FailedImportBatch>();
      for (const row of queue.slice(i)) {
        const existing = byMod.get(row.module_id);
        if (existing) existing.items.push(row.entry.item);
        else {
          byMod.set(row.module_id, {
            module_id: row.module_id,
            module_title: row.module_title,
            items: [row.entry.item],
            error: lastErrorMsg,
          });
        }
      }
      failedBatches.push(...byMod.values());
      break;
    }
    const batchIndex = Math.floor(i / CHUNK);
    const slice = queue.slice(i, i + CHUNK);
    onProgress?.({
      phase: "lessons",
      completed: imported,
      total: queue.length,
      batchIndex: batchIndex + 1,
      batchCount,
      message: `Saving lessons (${imported}/${queue.length}) — batch ${batchIndex + 1} of ${batchCount}`,
    });

    const batch = writeBatch(db);
    for (const row of slice) {
      const { item, canonical, videoId } = row.entry;
      batch.set(doc(db, "users", userId, "courses", courseId, "lessons", row.lessonId), {
        ownerId: userId,
        courseId,
        moduleId: row.module_id,
        title: clampStr(item.title, 240, "YouTube video") || "YouTube video",
        original: clampStr(item.title, 240),
        kind: "YouTube",
        url: canonical,
        description: "",
        duration: Math.max(0, Math.min(604800, Math.floor(Number(item.duration || 0)))),
        difficulty: "",
        objectives: "",
        required: true,
        start: 0,
        end: 0,
        creator: clampStr(item.creator, 120),
        video_id: videoId,
        thumbnail: (() => {
          try {
            return safeHttpUrl(item.thumbnail).slice(0, 1000);
          } catch {
            return "";
          }
        })(),
        embeddable: item.embeddable !== false,
        position: row.position,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    try {
      await batch.commit();
      clearStudyCache();
      if (!firstLessonId && slice.length > 0) firstLessonId = slice[0].lessonId;
      imported += slice.length;
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Batch write failed.";
      lastErrorMsg = msg;
      const byMod = new Map<string, FailedImportBatch>();
      // Stop on failure so retrying the tail preserves lesson order.
      for (const row of queue.slice(i)) {
        const existing = byMod.get(row.module_id);
        if (existing) existing.items.push(row.entry.item);
        else {
          byMod.set(row.module_id, {
            module_id: row.module_id,
            module_title: row.module_title,
            items: [row.entry.item],
            error: msg,
          });
        }
      }
      failedBatches.push(...byMod.values());
      break;
    }
  }

  const failedCount = failedBatches.reduce((n, b) => n + b.items.length, 0);
  const partial = failedCount > 0;
  const firstModId = preparedModules[0]?.module_id || "";

  onProgress?.({
    phase: "done",
    completed: imported,
    total: queue.length,
    batchIndex: batchCount,
    batchCount,
    message: cancelled
      ? `Cancelled after saving ${imported} of ${queue.length} lessons.`
      : partial
        ? `Saved ${imported} of ${queue.length} lessons (${failedCount} failed).`
        : `Saved ${imported} lesson${imported === 1 ? "" : "s"}.`,
  });

  if (idempKey && !partial) {
    processedImportKeys.set(idempKey, {
      course_id: courseId,
      module_id: firstModId,
      count: imported,
      skipped,
      first_lesson_id: firstLessonId,
    });
  }

  return {
    course_id: courseId,
    module_id: firstModId,
    module_count: preparedModules.length,
    count: imported,
    skipped,
    first_lesson_id: firstLessonId,
    created_modules: createdModules,
    partial,
    cancelled,
    failed_count: failedCount,
    failed_batches: failedBatches,
    ...(partial ? { error: lastErrorMsg } : {}),
  };
}
