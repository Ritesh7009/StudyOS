import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type DocumentData,
} from "firebase/firestore";
import { auth, db, handleFirestoreError, OperationType } from "../lib/firebase";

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
  const d = new Date();
  return new Date(+d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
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
    if (u.hostname.includes("youtube.com")) {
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

async function listCol(
  userId: string,
  name: string,
  maxItems = 200,
): Promise<Record<string, unknown>[]> {
  const path = `users/${userId}/${name}`;
  try {
    const q = query(
      userCol(userId, name),
      where("ownerId", "==", userId),
      limit(maxItems),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => mapDoc(d.id, d.data()));
  } catch (e) {
    handleFirestoreError(e, OperationType.LIST, path);
  }
}

async function listSubCol(
  userId: string,
  parentCol: string,
  parentId: string,
  subName: string,
  maxItems = 500,
): Promise<Record<string, unknown>[]> {
  const path = `users/${userId}/${parentCol}/${parentId}/${subName}`;
  try {
    const q = query(
      collection(db, "users", userId, parentCol, parentId, subName),
      where("ownerId", "==", userId),
      limit(maxItems),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => mapDoc(d.id, d.data()));
  } catch (e) {
    handleFirestoreError(e, OperationType.LIST, path);
  }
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
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        ownerId: userId,
        name: clampStr(name || email.split("@")[0] || "Learner", 120),
        email: clampStr(email, 255),
        demo: false,
        daily: 60,
        days: [1, 2, 3, 4, 5],
        auto_complete: false,
        auto_next: false,
        theme: localStorage.theme === "light" ? "light" : "dark",
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (e) {
    handleFirestoreError(e, OperationType.WRITE, `users/${userId}`);
  }
}

async function buildCourseFull(
  userId: string,
  courseId: string,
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
    listSubCol(userId, "courses", courseId, "modules", 200),
    listSubCol(userId, "courses", courseId, "lessons", 500),
    listCol(userId, "progress", 500),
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
                accessed: String(p.accessed || ""),
              }
            : undefined,
        };
      });
    return { ...m, lessons: modLessons };
  });
  return { ...mapDoc(snap.id, snap.data()), modules: fullModules };
}

async function listCoursesSummary(userId: string, maxItems = 200) {
  const [courses, progressList] = await Promise.all([
    listCol(userId, "courses", maxItems),
    listCol(userId, "progress", 500),
  ]);
  const progMap = new Map(progressList.map((p: Record<string, unknown>) => [String(p.id), p]));
  const summaries = await Promise.all(
    courses.map(async (c: Record<string, unknown>) => {
      const lessons = await listSubCol(userId, "courses", String(c.id), "lessons", 500);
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

async function findCourseForLesson(userId: string, lessonId: string): Promise<{ courseId: string; moduleId: string; lesson: Record<string, unknown> } | null> {
  const courses = await listCol(userId, "courses", 100);
  for (const c of courses) {
    const ref = doc(db, "users", userId, "courses", String(c.id), "lessons", lessonId);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const data = snap.data();
      return { courseId: String(c.id), moduleId: String(data.moduleId), lesson: mapDoc(snap.id, data) };
    }
  }
  return null;
}

function sanitizePractice(p: Record<string, unknown>) {
  const { correct_answer, ...rest } = p;
  return { ...rest, has_answer: Boolean(correct_answer) };
}

export async function firestoreRequest<T = unknown>(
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

  // Preferences & profile
  if (seg[0] === "preferences") {
    const ref = doc(db, "users", userId);
    if (method === "GET") {
      const snap = await getDoc(ref);
      const d = snap.data() || {};
      return {
        daily: Number(d.daily ?? 60),
        days: Array.isArray(d.days) ? d.days : [1, 2, 3, 4, 5],
        auto_complete: Boolean(d.auto_complete),
        auto_next: Boolean(d.auto_next),
        theme: d.theme === "light" ? "light" : "dark",
      } as T;
    }
    if (method === "PATCH") {
      await updateDoc(ref, {
        ...(data.daily !== undefined ? { daily: Math.max(1, Math.min(1440, Number(data.daily))) } : {}),
        ...(Array.isArray(data.days) ? { days: data.days.map(Number).filter((x) => x >= 0 && x <= 6).slice(0, 7) } : {}),
        ...(data.auto_complete !== undefined ? { auto_complete: Boolean(data.auto_complete) } : {}),
        ...(data.auto_next !== undefined ? { auto_next: Boolean(data.auto_next) } : {}),
        ...(data.theme === "dark" || data.theme === "light" ? { theme: data.theme } : {}),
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
            expires_at: new Date(Date.now() + 3600_000).toISOString(),
          },
        ] as T;
      }
      return { revoked: 0, ok: true } as T;
    }
    if (seg[2] === "export" && method === "GET") {
      const [courses, progress, paths, notes, bookmarks, resources, tasks, sessions, decks, cards, card_reviews, practice] =
        await Promise.all([
          listCol(userId, "courses", 200),
          listCol(userId, "progress", 500),
          listCol(userId, "paths", 100),
          listCol(userId, "notes", 500),
          listCol(userId, "bookmarks", 200),
          listCol(userId, "resources", 500),
          listCol(userId, "tasks", 500),
          listCol(userId, "sessions", 500),
          listCol(userId, "decks", 100),
          listCol(userId, "cards", 500),
          listCol(userId, "card_reviews", 500),
          listCol(userId, "practice", 500),
        ]);
      return { exported_at: nowIso, courses, progress, paths, notes, bookmarks, resources, tasks, sessions, decks, cards, card_reviews, practice } as T;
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
    if (method === "DELETE") {
      // Cascade delete all mutable user subcollections before deleting the profile document.
      // Only run when emailVerified is true because firestore.rules requires isVerifiedOwner for content deletes.
      // Append-only audit collections (card_reviews, practice/*/attempts) remain protected by firestore.rules.
      if (auth.currentUser?.emailVerified) {
        const courses = await listCol(userId, "courses", 200);
        for (const c of courses) {
          const cid = String(c.id);
          const [mods, lessons] = await Promise.all([
            listSubCol(userId, "courses", cid, "modules", 200),
            listSubCol(userId, "courses", cid, "lessons", 500),
          ]);
          const refs = [
            ...lessons.map((l) => doc(db, "users", userId, "courses", cid, "lessons", String(l.id))),
            ...mods.map((m) => doc(db, "users", userId, "courses", cid, "modules", String(m.id))),
            userDoc(userId, "courses", cid),
          ];
          for (let i = 0; i < refs.length; i += 400) {
            const batch = writeBatch(db);
            refs.slice(i, i + 400).forEach((r) => batch.delete(r));
            await batch.commit();
          }
        }
        for (const colName of ["progress", "paths", "notes", "bookmarks", "resources", "tasks", "sessions", "decks", "cards", "practice"]) {
          const items = await listCol(userId, colName, 500);
          for (let i = 0; i < items.length; i += 400) {
            const batch = writeBatch(db);
            items.slice(i, i + 400).forEach((it) => batch.delete(userDoc(userId, colName, String(it.id))));
            await batch.commit();
          }
        }
      }
      await deleteDoc(doc(db, "users", userId));
      return { ok: true } as T;
    }
  }

  // Courses
  if (seg[0] === "courses") {
    if (seg.length === 1 && method === "GET") {
      let rows = await listCoursesSummary(userId, 200);
      const q = (params.get("q") || "").toLowerCase();
      const category = (params.get("category") || "").toLowerCase();
      const difficulty = params.get("difficulty") || "";
      const status = params.get("status") || "";
      const archived = params.get("archived") === "true";
      const offset = Math.max(0, Number(params.get("offset") || 0));
      const lim = Math.min(200, Math.max(1, Number(params.get("limit") || 200)));

      rows = rows.filter((c: Record<string, unknown>) => Boolean(c.archived) === archived);
      if (q) rows = rows.filter((c: Record<string, unknown>) => `${c.title} ${c.tags || ""}`.toLowerCase().includes(q));
      if (category) rows = rows.filter((c: Record<string, unknown>) => String(c.category || "").toLowerCase().includes(category));
      if (difficulty) rows = rows.filter((c: Record<string, unknown>) => c.difficulty === difficulty);
      if (status === "completed") rows = rows.filter((c: Record<string, unknown>) => Number(c.total) > 0 && Number(c.done) === Number(c.total));
      if (status === "started") rows = rows.filter((c: Record<string, unknown>) => c.accessed && Number(c.done) < Number(c.total));
      if (status === "new") rows = rows.filter((c: Record<string, unknown>) => !c.accessed);

      const sort = params.get("sort");
      if (sort === "name") rows.sort((a: Record<string, unknown>, b: Record<string, unknown>) => String(a.title).localeCompare(String(b.title)));
      else if (sort === "date") rows.sort((a: Record<string, unknown>, b: Record<string, unknown>) => String(b.created_at).localeCompare(String(a.created_at)));
      else if (sort === "progress") {
        rows.sort((a: Record<string, unknown>, b: Record<string, unknown>) => {
          const pa = Number(a.total) ? Number(a.done) / Number(a.total) : -1;
          const pb = Number(b.total) ? Number(b.done) / Number(b.total) : -1;
          return pb - pa;
        });
      } else {
        rows.sort((a: Record<string, unknown>, b: Record<string, unknown>) => String(b.accessed || b.updated_at).localeCompare(String(a.accessed || a.updated_at)));
      }
      return rows.slice(offset, offset + lim) as T;
    }
    if (seg.length === 1 && method === "POST") {
      const id = makeId();
      const payload = {
        ownerId: userId,
        title: clampStr(data.title, 200, "Untitled Course"),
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
      const batch = writeBatch(db);
      rawMods.forEach((m, mi) => {
        const mTitle = clampStr(m.title, 200).trim();
        if (!mTitle) return;
        const newMid = makeId();
        batch.set(doc(db, "users", userId, "courses", newCourseId, "modules", newMid), {
          ownerId: userId,
          courseId: newCourseId,
          title: mTitle,
          position: mi,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        const modLessons = Array.isArray(m.lessons) ? (m.lessons as Record<string, unknown>[]) : [];
        modLessons.forEach((l, li) => {
          const rawUrl = clampStr(l.url, 2000).trim();
          const safeUrl = rawUrl ? safeHttpUrl(rawUrl) : "";
          const vid = String(l.kind) === "YouTube" && safeUrl ? extractVideoId(safeUrl) : "";
          batch.set(doc(db, "users", userId, "courses", newCourseId, "lessons", makeId()), {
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
          });
        });
      });
      await batch.commit();
      return (await buildCourseFull(userId, newCourseId)) as T;
    }
    const courseId = seg[1];
    if (seg.length === 2 && method === "GET") {
      return (await buildCourseFull(userId, courseId)) as T;
    }
    if (seg.length === 2 && method === "PATCH") {
      const updates: Record<string, unknown> = { updatedAt: serverTimestamp() };
      for (const k of ["title", "description", "category", "cover", "difficulty", "tags", "objectives", "prerequisites", "deadline", "archived"]) {
        if (!(k in data)) continue;
        if (k === "archived") updates[k] = Boolean(data[k]);
        else if (k === "deadline") updates[k] = data[k] ? clampStr(data[k], 10) : null;
        else if (k === "title") updates[k] = nonEmptyStr(data[k], 200, "Course title", false);
        else updates[k] = data[k] === null ? null : clampStr(data[k], 5000);
      }
      await updateDoc(userDoc(userId, "courses", courseId), updates);
      return (await buildCourseFull(userId, courseId)) as T;
    }
    if (seg.length === 2 && method === "DELETE") {
      const [mods, lessons] = await Promise.all([
        listSubCol(userId, "courses", courseId, "modules", 200),
        listSubCol(userId, "courses", courseId, "lessons", 500),
      ]);
      const batch = writeBatch(db);
      for (const l of lessons) batch.delete(doc(db, "users", userId, "courses", courseId, "lessons", String(l.id)));
      for (const m of mods) batch.delete(doc(db, "users", userId, "courses", courseId, "modules", String(m.id)));
      batch.delete(userDoc(userId, "courses", courseId));
      await batch.commit();
      return { ok: true } as T;
    }
    if (seg[2] === "modules" && method === "POST") {
      const existingMods = await listSubCol(userId, "courses", courseId, "modules", 200);
      const id = makeId();
      await setDoc(doc(db, "users", userId, "courses", courseId, "modules", id), {
        ownerId: userId,
        courseId,
        title: clampStr(data.title, 200, "New module"),
        position: existingMods.length,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return { id, course_id: courseId, title: clampStr(data.title, 200, "New module"), position: existingMods.length } as T;
    }
    if (seg[2] === "outline" && method === "PUT") {
      const modOrder = (data.modules || {}) as Record<string, string[]>;
      const toRemove = Array.isArray(data.remove) ? data.remove.map(String) : [];
      const courseSnap = await getDoc(userDoc(userId, "courses", courseId));
      const curVersion = Number(courseSnap.data()?.version || 1);
      if (data.version !== undefined && Number(data.version) !== curVersion) {
        throw new Error("Outline changed elsewhere. Reload before editing.");
      }
      const batch = writeBatch(db);
      Object.keys(modOrder).forEach((mid, mIdx) => {
        batch.update(doc(db, "users", userId, "courses", courseId, "modules", mid), {
          position: mIdx,
          updatedAt: serverTimestamp(),
        });
        modOrder[mid].forEach((lid, lIdx) => {
          if (toRemove.includes(lid)) return;
          batch.update(doc(db, "users", userId, "courses", courseId, "lessons", lid), {
            moduleId: mid,
            position: lIdx,
            updatedAt: serverTimestamp(),
          });
        });
      });
      for (const lid of toRemove) {
        batch.delete(doc(db, "users", userId, "courses", courseId, "lessons", lid));
      }
      batch.update(userDoc(userId, "courses", courseId), {
        version: curVersion + 1,
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
      return { version: curVersion + 1 } as T;
    }
    if (seg[2] === "duplicate" && method === "POST") {
      const full = await buildCourseFull(userId, courseId);
      const newCourseId = makeId();
      await setDoc(userDoc(userId, "courses", newCourseId), {
        ownerId: userId,
        title: clampStr(`${full.title} (Copy)`, 200),
        description: clampStr(full.description, 5000),
        category: clampStr(full.category, 80, "General"),
        cover: full.cover || "Alpine",
        difficulty: full.difficulty || "Beginner",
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
      const batch = writeBatch(db);
      full.modules.forEach((m: Record<string, unknown>, mi: number) => {
        const newMid = makeId();
        batch.set(doc(db, "users", userId, "courses", newCourseId, "modules", newMid), {
          ownerId: userId,
          courseId: newCourseId,
          title: clampStr(m.title, 200),
          position: mi,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        ((m.lessons as Record<string, unknown>[]) || []).forEach((l, li) => {
          const newLid = makeId();
          batch.set(doc(db, "users", userId, "courses", newCourseId, "lessons", newLid), {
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
          });
        });
      });
      await batch.commit();
      return (await buildCourseFull(userId, newCourseId)) as T;
    }
    if (seg[2] === "export" && method === "GET") {
      return (await buildCourseFull(userId, courseId)) as T;
    }
    if (seg[2] === "reset" && method === "POST") {
      const progList = await listCol(userId, "progress", 500);
      const batch = writeBatch(db);
      for (const p of progList) {
        if (p.courseId === courseId) batch.delete(userDoc(userId, "progress", String(p.id)));
      }
      await batch.commit();
      return { ok: true } as T;
    }
  }

  // Modules (by id lookup across user's courses)
  if (seg[0] === "modules") {
    const modId = seg[1];
    const courses = await listCol(userId, "courses", 100);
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
      const lessons = await listSubCol(userId, "courses", targetCourseId, "lessons", 500);
      const modLessons = lessons.filter((l: Record<string, unknown>) => l.moduleId === modId);
      const id = makeId();
      const rawUrl = clampStr(data.url, 2000).trim();
      const url = rawUrl ? safeHttpUrl(rawUrl) : "";
      const videoId = String(data.kind) === "YouTube" && url ? extractVideoId(url) : "";
      await setDoc(doc(db, "users", userId, "courses", targetCourseId, "lessons", id), {
        ownerId: userId,
        courseId: targetCourseId,
        moduleId: modId,
        title: clampStr(data.title, 240, "Untitled lesson"),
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
        listSubCol(userId, "courses", targetCourseId, "modules", 200),
        listSubCol(userId, "courses", targetCourseId, "lessons", 500),
      ]);
      const newMid = makeId();
      const batch = writeBatch(db);
      batch.set(doc(db, "users", userId, "courses", targetCourseId, "modules", newMid), {
        ownerId: userId,
        courseId: targetCourseId,
        title: clampStr(`${modSnap.title} (Copy)`, 200),
        position: mods.length,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      lessons
        .filter((l: Record<string, unknown>) => l.moduleId === modId)
        .forEach((l: Record<string, unknown>, idx: number) => {
          batch.set(doc(db, "users", userId, "courses", targetCourseId, "lessons", makeId()), {
            ownerId: userId,
            courseId: targetCourseId,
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
            position: idx,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        });
      await batch.commit();
      return { id: newMid } as T;
    }
    if (method === "PATCH") {
      await updateDoc(doc(db, "users", userId, "courses", targetCourseId, "modules", modId), {
        title: clampStr(data.title, 200, String(modSnap.title)),
        updatedAt: serverTimestamp(),
      });
      return { ok: true } as T;
    }
    if (method === "DELETE") {
      const lessons = await listSubCol(userId, "courses", targetCourseId, "lessons", 500);
      const batch = writeBatch(db);
      lessons
        .filter((l: Record<string, unknown>) => l.moduleId === modId)
        .forEach((l: Record<string, unknown>) => {
          batch.delete(doc(db, "users", userId, "courses", targetCourseId, "lessons", String(l.id)));
        });
      batch.delete(doc(db, "users", userId, "courses", targetCourseId, "modules", modId));
      await batch.commit();
      return { ok: true } as T;
    }
  }

  // Lessons
  if (seg[0] === "lessons") {
    const lessonId = seg[1];
    const found = await findCourseForLesson(userId, lessonId);
    if (!found) throw new Error("Lesson not found.");
    const lRef = doc(db, "users", userId, "courses", found.courseId, "lessons", lessonId);
    const pRef = userDoc(userId, "progress", lessonId);

    if (seg[2] === "progress" && method === "PUT") {
      const pSnap = await getDoc(pRef);
      const cur = pSnap.data() || {};
      const next = {
        ownerId: userId,
        courseId: found.courseId,
        lessonId,
        seconds: data.seconds !== undefined ? Math.max(0, Math.floor(Number(data.seconds))) : Number(cur.seconds || 0),
        ended: data.ended !== undefined ? Boolean(data.ended) : Boolean(cur.ended),
        completed: (cur.completed as string | null) ?? null,
        accessed: nowIso,
        updatedAt: serverTimestamp(),
      };
      await setDoc(pRef, next);
      await updateDoc(userDoc(userId, "courses", found.courseId), {
        accessed: nowIso,
        updatedAt: serverTimestamp(),
      });
      return { ...next, updated_at: nowIso } as T;
    }
    if (seg[2] === "complete" && method === "POST") {
      const pSnap = await getDoc(pRef);
      const cur = pSnap.data() || {};
      await setDoc(pRef, {
        ownerId: userId,
        courseId: found.courseId,
        lessonId,
        seconds: Number(cur.seconds || 0),
        ended: Boolean(cur.ended),
        completed: nowIso,
        accessed: nowIso,
        updatedAt: serverTimestamp(),
      });
      return { ok: true } as T;
    }
    if (seg[2] === "reset" && method === "POST") {
      const pSnap = await getDoc(pRef);
      if (pSnap.exists()) {
        await updateDoc(pRef, { completed: null, ended: false, accessed: nowIso, updatedAt: serverTimestamp() });
      }
      return { ok: true } as T;
    }
    if (method === "PATCH") {
      const rawUrl = data.url !== undefined ? clampStr(data.url, 2000).trim() : undefined;
      const url = rawUrl !== undefined ? (rawUrl ? safeHttpUrl(rawUrl) : "") : undefined;
      await updateDoc(lRef, {
        ...(data.title ? { title: clampStr(data.title, 240) } : {}),
        ...(data.kind ? { kind: clampStr(data.kind, 40) } : {}),
        ...(url !== undefined ? { url, video_id: extractVideoId(url) || String(found.lesson.video_id || "") } : {}),
        ...(data.description !== undefined ? { description: clampStr(data.description, 40000) } : {}),
        ...(data.duration !== undefined ? { duration: Math.max(0, Number(data.duration || 0)) } : {}),
        ...(data.difficulty !== undefined ? { difficulty: clampStr(data.difficulty, 32) } : {}),
        ...(data.objectives !== undefined ? { objectives: clampStr(data.objectives, 2000) } : {}),
        ...(data.required !== undefined ? { required: Boolean(data.required) } : {}),
        ...(data.creator !== undefined ? { creator: clampStr(data.creator, 120) } : {}),
        ...(data.start !== undefined ? { start: Math.max(0, Number(data.start || 0)) } : {}),
        ...(data.end !== undefined ? { end: Math.max(0, Number(data.end || 0)) } : {}),
        updatedAt: serverTimestamp(),
      });
      return { ok: true } as T;
    }
    if (method === "DELETE") {
      const batch = writeBatch(db);
      batch.delete(lRef);
      batch.delete(pRef);
      batch.delete(userDoc(userId, "bookmarks", lessonId));
      await batch.commit();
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
    if (seg.length === 1 && method === "GET") return (await listCol(userId, "paths", 100)) as T;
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
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      await setDoc(userDoc(userId, "paths", id), payload);
      return { ...payload, id, created_at: nowIso, updated_at: nowIso } as T;
    }
    if (seg.length === 2 && method === "PATCH") {
      const updates: Record<string, unknown> = { updatedAt: serverTimestamp() };
      for (const k of ["title", "description", "courses", "entries", "prerequisites", "milestones", "milestones_list", "deadline"]) {
        if (k in data) updates[k] = Array.isArray(data[k]) ? (data[k] as unknown[]).slice(0, 50) : data[k];
      }
      await updateDoc(userDoc(userId, "paths", seg[1]), updates);
      return { ok: true } as T;
    }
    if (seg.length === 2 && method === "DELETE") {
      await deleteDoc(userDoc(userId, "paths", seg[1]));
      return { ok: true } as T;
    }
  }

  // Notes
  if (seg[0] === "notes") {
    if (seg.length === 1 && method === "GET") {
      let rows = await listCol(userId, "notes", 500);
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
      return { ...payload, id, course_id: courseId, lesson_id: lessonId, created_at: nowIso, updated_at: nowIso } as T;
    }
    if (seg.length === 2 && method === "PATCH") {
      const ref = userDoc(userId, "notes", seg[1]);
      if (typeof data.modified === "string" && data.modified) {
        const curSnap = await getDoc(ref);
        if (curSnap.exists()) {
          const curUpdated = iso(curSnap.data()?.updatedAt ?? curSnap.data()?.updated_at);
          const clientMs = Date.parse(data.modified);
          const serverMs = Date.parse(curUpdated);
          if (!Number.isNaN(clientMs) && !Number.isNaN(serverMs) && serverMs - clientMs > 2000) {
            throw new Error("This note was updated elsewhere. Reload before saving.");
          }
        }
      }
      const updates: Record<string, unknown> = { updatedAt: serverTimestamp() };
      if (data.title !== undefined) updates.title = nonEmptyStr(data.title, 200, "Note title", false);
      if (data.body !== undefined) updates.body = clampStr(data.body, 60000);
      if (data.tags !== undefined) updates.tags = clampStr(data.tags, 255);
      if (data.pinned !== undefined) updates.pinned = Boolean(data.pinned);
      await updateDoc(ref, updates);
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
      let rows = await listCol(userId, "bookmarks", 200);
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
      let rows = await listCol(userId, "resources", 500);
      const q = (params.get("q") || "").toLowerCase();
      if (q) rows = rows.filter((r: Record<string, unknown>) => `${r.title} ${r.tags} ${r.collection} ${r.url}`.toLowerCase().includes(q));
      if (params.get("sort") === "name") rows.sort((a: Record<string, unknown>, b: Record<string, unknown>) => String(a.title).localeCompare(String(b.title)));
      else rows.sort((a: Record<string, unknown>, b: Record<string, unknown>) => String(b.updated_at).localeCompare(String(a.updated_at)));
      return rows as T;
    }
    if (seg.length === 1 && method === "POST") {
      const url = safeHttpUrl(data.url);
      const existing = await listCol(userId, "resources", 500);
      if (existing.some((r: Record<string, unknown>) => r.url === url)) {
        throw new Error("A resource with that URL already exists.");
      }
      const id = makeId();
      const payload = {
        ownerId: userId,
        title: clampStr(data.title, 200),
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
      for (const k of ["title", "kind", "collection", "tags", "description", "favorite", "lessons"]) {
        if (k in data) updates[k] = k === "favorite" ? Boolean(data[k]) : k === "lessons" && Array.isArray(data[k]) ? data[k].slice(0, 50) : clampStr(data[k], 2000);
      }
      if (data.url !== undefined) updates.url = safeHttpUrl(data.url);
      await updateDoc(userDoc(userId, "resources", seg[1]), updates);
      return { ok: true } as T;
    }
    if (seg.length === 2 && method === "DELETE") {
      await deleteDoc(userDoc(userId, "resources", seg[1]));
      return { ok: true } as T;
    }
  }

  // Tasks & Planner
  if (seg[0] === "tasks") {
    if (seg.length === 1 && method === "GET") return (await listCol(userId, "tasks", 500)) as T;
    if (seg.length === 1 && method === "POST") {
      const id = makeId();
      const lessonId = data.lesson_id ? String(data.lesson_id) : null;
      const found = lessonId ? await findCourseForLesson(userId, lessonId) : null;
      const payload = {
        ownerId: userId,
        courseId: found?.courseId || null,
        lessonId,
        title: clampStr(data.title, 240),
        kind: clampStr(data.kind, 32, "Study"),
        date: data.date ? clampStr(data.date, 10) : null,
        minutes: Math.max(0, Math.min(1440, Number(data.minutes || 25))),
        done: Boolean(data.done),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      await setDoc(userDoc(userId, "tasks", id), payload);
      return { ...payload, id, course_id: payload.courseId, lesson_id: lessonId, created_at: nowIso, updated_at: nowIso } as T;
    }
    if (seg.length === 2 && method === "PATCH") {
      const updates: Record<string, unknown> = { updatedAt: serverTimestamp() };
      for (const k of ["title", "kind", "date", "minutes", "done"]) {
        if (k in data) updates[k] = k === "done" ? Boolean(data[k]) : k === "minutes" ? Math.max(0, Math.min(1440, Number(data[k]))) : data[k];
      }
      await updateDoc(userDoc(userId, "tasks", seg[1]), updates);
      return { ok: true } as T;
    }
    if (seg.length === 2 && method === "DELETE") {
      await deleteDoc(userDoc(userId, "tasks", seg[1]));
      return { ok: true } as T;
    }
  }

  if (seg[0] === "planner") {
    if (seg[1] === "preview" && method === "POST") {
      const prefSnap = await getDoc(doc(db, "users", userId));
      const daily = Math.max(1, Number(prefSnap.data()?.daily || 60));
      const days: number[] = Array.isArray(prefSnap.data()?.days) ? prefSnap.data()!.days : [1, 2, 3, 4, 5];
      const start = String(data.start || todayStr());
      const end = String(data.end || addDays(start, 14));
      const fallback = Math.max(1, Number(data.fallback || 20));
      const includeRevision = Boolean(data.include_revision);
      const respectPrereqs = Boolean(data.respect_prerequisites ?? true);
      const warnings: string[] = [];

      let courseIds: string[] = [];
      if (data.path_id) {
        const pSnap = await getDoc(userDoc(userId, "paths", String(data.path_id)));
        const p = pSnap.data();
        if (!p) throw new Error("Learning path not found.");
        courseIds = Array.isArray(p.courses) ? p.courses : [];
        if (respectPrereqs && Array.isArray(p.entries) && p.entries.length) {
          const sorted = topoSort(courseIds, p.entries);
          courseIds = sorted.ordered;
          if (sorted.hadCycle) warnings.push("Circular prerequisite detected; using listed order for cyclic courses.");
        }
      } else if (data.course_id) {
        courseIds = [String(data.course_id)];
      }

      const [progressList, tasks, cards] = await Promise.all([
        listCol(userId, "progress", 500),
        listCol(userId, "tasks", 500),
        listCol(userId, "cards", 500),
      ]);
      const doneSet = new Set(progressList.filter((p: Record<string, unknown>) => p.completed).map((p: Record<string, unknown>) => String(p.id)));
      const openScheduled = new Set(tasks.filter((t: Record<string, unknown>) => !t.done && t.lessonId).map((t: Record<string, unknown>) => String(t.lessonId)));
      const dueCount = cards.filter((c: Record<string, unknown>) => !c.suspended && String(c.due_date) <= todayStr()).length;

      const candidates: { lesson_id: string; title: string; minutes: number; reason: string }[] = [];
      let skippedCompleted = 0;
      let skippedScheduled = 0;
      for (const cid of courseIds) {
        const full = await buildCourseFull(userId, cid);
        for (const m of full.modules) {
          for (const l of m.lessons as Record<string, unknown>[]) {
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
        studyDates.push(start);
        warnings.push("No active study weekdays in range; placed schedule on start date.");
      }
      const items: { title: string; lesson_id: string | null; date: string; minutes: number; kind: string; reason: string }[] = [];
      const used: Record<string, number> = Object.fromEntries(studyDates.map((d) => [d, 0]));
      if (includeRevision && dueCount > 0) {
        const revMin = Math.min(daily, Math.max(10, Math.min(25, dueCount * 2)));
        for (const d of studyDates) {
          items.push({ title: `Flashcard revision (${dueCount} due)`, lesson_id: null, date: d, minutes: revMin, kind: "Revision", reason: "Daily SM-2 revision block" });
          used[d] += revMin;
        }
      }
      let idx = 0;
      const requiredMinutes = candidates.reduce((s, c) => s + c.minutes, 0);
      const availableMinutes = studyDates.length * daily;
      for (const c of candidates) {
        let rem = c.minutes;
        let part = 1;
        while (rem > 0) {
          if (idx >= studyDates.length) idx = studyDates.length - 1;
          const ds = studyDates[idx];
          const free = daily - used[ds];
          if (free <= 0 && idx < studyDates.length - 1) {
            idx++;
            continue;
          }
          const chunk = idx === studyDates.length - 1 && free <= 0 ? rem : Math.min(rem, free);
          items.push({
            title: chunk === c.minutes && part === 1 ? c.title : `${c.title} (part ${part})`,
            lesson_id: c.lesson_id,
            date: ds,
            minutes: chunk,
            kind: "Lesson",
            reason: part === 1 ? c.reason : `Split across study days (${chunk} min chunk)`,
          });
          used[ds] += chunk;
          rem -= chunk;
          part++;
          if (used[ds] >= daily && idx < studyDates.length - 1) idx++;
        }
      }
      const unrealistic = requiredMinutes > availableMinutes;
      if (unrealistic) warnings.push(`Deadline warning: ${requiredMinutes} min needed vs ${availableMinutes} min available.`);
      return { items, warnings, unrealistic, required_minutes: requiredMinutes, available_minutes: availableMinutes, skipped_completed: skippedCompleted, skipped_scheduled: skippedScheduled } as T;
    }
    if (seg[1] === "apply" && method === "POST") {
      const list = Array.isArray(body) ? (body as Record<string, unknown>[]) : [];
      const batch = writeBatch(db);
      for (const item of list.slice(0, 200)) {
        const lid = item.lesson_id ? String(item.lesson_id) : null;
        batch.set(userDoc(userId, "tasks", makeId()), {
          ownerId: userId,
          courseId: null,
          lessonId: lid,
          title: clampStr(item.title, 240),
          kind: clampStr(item.kind, 32, "Lesson"),
          date: item.date ? clampStr(item.date, 10) : null,
          minutes: Math.max(0, Math.min(1440, Number(item.minutes || 25))),
          done: false,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
      return { count: list.length } as T;
    }
    if (seg[1] === "recover" && method === "POST") {
      const targetStart = String(data.start || todayStr());
      const tasks = await listCol(userId, "tasks", 500);
      const overdue = tasks.filter((t: Record<string, unknown>) => !t.done && t.date && String(t.date) < targetStart);
      const batch = writeBatch(db);
      overdue.forEach((t: Record<string, unknown>, i: number) => {
        batch.update(userDoc(userId, "tasks", String(t.id)), {
          date: addDays(targetStart, Math.floor(i / 2)),
          updatedAt: serverTimestamp(),
        });
      });
      await batch.commit();
      return { moved: overdue.length } as T;
    }
  }

  // Sessions
  if (seg[0] === "sessions") {
    if (seg.length === 1 && method === "GET") {
      const rows = await listCol(userId, "sessions", 500);
      rows.sort((a: Record<string, unknown>, b: Record<string, unknown>) => String(b.date).localeCompare(String(a.date)));
      return rows as T;
    }
    if (seg.length === 1 && method === "POST") {
      const id = makeId();
      const payload = {
        ownerId: userId,
        lessonId: data.lesson_id ? String(data.lesson_id) : null,
        date: clampStr(data.date || todayStr(), 10),
        seconds: Math.max(1, Math.min(86400, Math.floor(Number(data.seconds || 60)))),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      await setDoc(userDoc(userId, "sessions", id), payload);
      return { ...payload, id, created_at: nowIso, updated_at: nowIso } as T;
    }
    if (seg.length === 2 && method === "DELETE") {
      await deleteDoc(userDoc(userId, "sessions", seg[1]));
      return { ok: true } as T;
    }
  }

  // Practice & Attempts
  if (seg[0] === "practice") {
    if (seg.length === 1 && method === "GET") {
      const rows = await listCol(userId, "practice", 500);
      return rows.map((p: Record<string, unknown>) => sanitizePractice(p)) as T;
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
      return sanitizePractice({ ...payload, id, created_at: nowIso, updated_at: nowIso }) as T;
    }
    if (seg.length === 2 && method === "PATCH") {
      const updates: Record<string, unknown> = { updatedAt: serverTimestamp() };
      for (const k of ["done", "draft_code", "checklist", "title", "explanation"]) {
        if (k in data) updates[k] = data[k];
      }
      await updateDoc(userDoc(userId, "practice", seg[1]), updates);
      return { ok: true } as T;
    }
    if (seg.length === 2 && method === "DELETE") {
      await deleteDoc(userDoc(userId, "practice", seg[1]));
      return { ok: true } as T;
    }
  }

  if (seg[0] === "attempts") {
    if (seg.length === 1 && method === "GET") {
      const items = await listCol(userId, "practice", 100);
      const all: Record<string, unknown>[] = [];
      for (const p of items) {
        const atts = await listSubCol(userId, "practice", String(p.id), "attempts", 50);
        all.push(...atts);
      }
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
    if (seg.length === 1 && method === "GET") return (await listCol(userId, "decks", 100)) as T;
    if (seg.length === 1 && method === "POST") {
      const id = makeId();
      const payload = {
        ownerId: userId,
        courseId: data.course_id ? String(data.course_id) : null,
        title: clampStr(data.title, 200),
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
        ...(data.title !== undefined ? { title: clampStr(data.title, 200) } : {}),
        ...(data.description !== undefined ? { description: clampStr(data.description, 2000) } : {}),
        ...(data.tags !== undefined ? { tags: clampStr(data.tags, 255) } : {}),
        updatedAt: serverTimestamp(),
      });
      return { ok: true } as T;
    }
    if (seg.length === 2 && method === "DELETE") {
      const cards = await listCol(userId, "cards", 500);
      const batch = writeBatch(db);
      cards
        .filter((c) => c.deckId === seg[1])
        .slice(0, 399)
        .forEach((c) => batch.delete(userDoc(userId, "cards", String(c.id))));
      batch.delete(userDoc(userId, "decks", seg[1]));
      await batch.commit();
      return { ok: true } as T;
    }
  }

  if (seg[0] === "cards") {
    if (seg[1] === "due" && method === "GET") {
      const cards = await listCol(userId, "cards", 500);
      const dk = params.get("deck_id");
      const today = todayStr();
      return cards.filter((c: Record<string, unknown>) => !c.suspended && String(c.due_date) <= today && (!dk || c.deckId === dk)) as T;
    }
    if (seg[1] === "reviews" && method === "GET") {
      const rows = await listCol(userId, "card_reviews", 200);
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
      const cards = await listCol(userId, "cards", 500);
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
    const [sessions, tasks, courses, progressList, practice, cards, reviews, resources, bookmarks, notes] =
      await Promise.all([
        listCol(userId, "sessions", 500),
        listCol(userId, "tasks", 500),
        listCoursesSummary(userId, 100),
        listCol(userId, "progress", 500),
        listCol(userId, "practice", 500),
        listCol(userId, "cards", 500),
        listCol(userId, "card_reviews", 500),
        listCol(userId, "resources", 100),
        listCol(userId, "bookmarks", 100),
        listCol(userId, "notes", 200),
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
    const plannedDays: Record<string, number> = {};
    let plannedTotalMinutes = 0;
    for (const t of tasks) {
      if (t.date) {
        const d = String(t.date);
        plannedDays[d] = (plannedDays[d] || 0) + Number(t.minutes || 0);
        if (!t.done && d >= today) plannedTotalMinutes += Number(t.minutes || 0);
      }
    }
    const weekStart = addDays(today, -6);
    const weeklySeconds = Object.entries(days).reduce((s, [d, sec]) => (d >= weekStart ? s + sec : s), 0);

    let streak = 0;
    for (let i = 0; i < 365; i++) {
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
    for (const p of practice.slice(0, 60)) {
      const atts = await listSubCol(userId, "practice", String(p.id), "attempts", 50);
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
    const difficultLessons: Record<string, unknown>[] = [];
    for (const [lid, count] of failByLesson.entries()) {
      const f = await findCourseForLesson(userId, lid);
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
      .sort((a: Record<string, unknown>, b: Record<string, unknown>) => String(b.accessed || b.updated_at).localeCompare(String(a.accessed || a.updated_at)))
      .slice(0, 5);

    const recentProgress = [...progressList]
      .filter((p) => p.accessed && p.courseId)
      .sort((a, b) => String(b.accessed).localeCompare(String(a.accessed)))
      .slice(0, 6);
    const recentLessons: Record<string, unknown>[] = [];
    for (const p of recentProgress) {
      try {
        const cid = String(p.courseId);
        const lid = String(p.id);
        const snap = await getDoc(doc(db, "users", userId, "courses", cid, "lessons", lid));
        if (snap.exists()) {
          recentLessons.push({
            ...mapDoc(snap.id, snap.data()),
            course_id: cid,
            progress: {
              seconds: Number(p.seconds || 0),
              ended: Boolean(p.ended),
              completed: (p.completed as string | null) || null,
              accessed: String(p.accessed || ""),
            },
          });
        }
      } catch {
        // Skip deleted or inaccessible lessons safely
      }
    }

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
    } as T;
  }

  // Global 8-entity Search
  if (seg[0] === "search" && method === "GET") {
    const q = (params.get("q") || "").trim().toLowerCase();
    if (!q) return [] as T;
    const [courses, paths, notes, resources, practice, cards] = await Promise.all([
      listCol(userId, "courses", 100),
      listCol(userId, "paths", 50),
      listCol(userId, "notes", 200),
      listCol(userId, "resources", 200),
      listCol(userId, "practice", 200),
      listCol(userId, "cards", 200),
    ]);
    const hits: { id: string; title: string; kind: string; path: string }[] = [];
    for (const c of courses) {
      if (String(c.title).toLowerCase().includes(q)) hits.push({ id: String(c.id), title: String(c.title), kind: "courses", path: `/courses/${c.id}` });
      const [mods, lessons] = await Promise.all([
        listSubCol(userId, "courses", String(c.id), "modules", 50),
        listSubCol(userId, "courses", String(c.id), "lessons", 100),
      ]);
      mods.filter((m: Record<string, unknown>) => String(m.title).toLowerCase().includes(q)).slice(0, 5).forEach((m: Record<string, unknown>) => {
        hits.push({ id: String(m.id), title: String(m.title), kind: "modules", path: `/courses/${c.id}/build` });
      });
      lessons.filter((l: Record<string, unknown>) => String(l.title).toLowerCase().includes(q)).slice(0, 8).forEach((l: Record<string, unknown>) => {
        hits.push({ id: String(l.id), title: String(l.title), kind: "lessons", path: `/courses/${c.id}/learn/${l.id}` });
      });
    }
    paths.filter((p: Record<string, unknown>) => String(p.title).toLowerCase().includes(q)).slice(0, 5).forEach((p: Record<string, unknown>) => hits.push({ id: String(p.id), title: String(p.title), kind: "paths", path: "/paths" }));
    notes.filter((n: Record<string, unknown>) => `${n.title} ${n.body}`.toLowerCase().includes(q)).slice(0, 8).forEach((n: Record<string, unknown>) => hits.push({ id: String(n.id), title: String(n.title), kind: "notes", path: "/notes" }));
    resources.filter((r: Record<string, unknown>) => `${r.title} ${r.tags}`.toLowerCase().includes(q)).slice(0, 8).forEach((r: Record<string, unknown>) => hits.push({ id: String(r.id), title: String(r.title), kind: "resources", path: "/resources" }));
    practice.filter((p: Record<string, unknown>) => `${p.title} ${p.topic}`.toLowerCase().includes(q)).slice(0, 8).forEach((p: Record<string, unknown>) => hits.push({ id: String(p.id), title: String(p.title).slice(0, 80), kind: "practice", path: "/practice" }));
    cards.filter((c: Record<string, unknown>) => `${c.front} ${c.back}`.toLowerCase().includes(q)).slice(0, 8).forEach((c: Record<string, unknown>) => hits.push({ id: String(c.id), title: String(c.front).slice(0, 80), kind: "flashcards", path: "/revision" }));
    return hits as T;
  }

  // YouTube import (manual or previewed metadata written directly to Firestore)
  if (seg[0] === "youtube" && seg[1] === "import" && method === "POST") {
    const rawItems = Array.isArray(data.items)
      ? (data.items as Record<string, unknown>[])
      : [];
    if (!rawItems.length) throw new Error("Provide at least one video to import.");

    let courseId = data.course_id ? String(data.course_id) : "";
    let moduleId = data.module_id ? String(data.module_id) : "";

    if (!courseId) {
      courseId = makeId();
      await setDoc(userDoc(userId, "courses", courseId), {
        ownerId: userId,
        title: clampStr(data.course_title, 200, "Imported YouTube Course"),
        description: "",
        category: "YouTube",
        cover: "Alpine",
        difficulty: "Beginner",
        tags: "youtube",
        objectives: "",
        prerequisites: "",
        deadline: null,
        archived: false,
        version: 1,
        accessed: nowIso,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    let startPosition = 0;
    if (!moduleId) {
      const existingMods = await listSubCol(userId, "courses", courseId, "modules", 200);
      moduleId = makeId();
      await setDoc(doc(db, "users", userId, "courses", courseId, "modules", moduleId), {
        ownerId: userId,
        courseId,
        title: clampStr(data.module_title, 200, "Lessons"),
        position: existingMods.length,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      const existingLessons = await listSubCol(userId, "courses", courseId, "lessons", 500);
      startPosition = existingLessons.filter((l: Record<string, unknown>) => l.moduleId === moduleId).length;
    }

    const CHUNK = 400;
    let imported = 0;
    for (let i = 0; i < rawItems.length; i += CHUNK) {
      const slice = rawItems.slice(i, i + CHUNK);
      const batch = writeBatch(db);
      slice.forEach((item, offset) => {
        const url = safeHttpUrl(item.url);
        const videoId = extractVideoId(url);
        if (!videoId) {
          throw new Error("Enter a valid YouTube watch, Shorts, live, embed, or youtu.be URL.");
        }
        const canonical = `https://www.youtube.com/watch?v=${videoId}`;
        const lid = makeId();
        batch.set(doc(db, "users", userId, "courses", courseId, "lessons", lid), {
          ownerId: userId,
          courseId,
          moduleId,
          title: clampStr(item.title, 240, "YouTube video"),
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
          thumbnail: clampStr(item.thumbnail, 1000),
          embeddable: item.embeddable !== false,
          position: startPosition + i + offset,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        imported++;
      });
      await batch.commit();
    }
    return { course_id: courseId, module_id: moduleId, count: imported } as T;
  }

  throw new Error(`Unsupported Firestore path: ${method} ${cleanPath}`);
}
