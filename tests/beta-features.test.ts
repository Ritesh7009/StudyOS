import { test } from "node:test";
import assert from "node:assert/strict";
import {
  buildAuthRedirect,
  readSafeNext,
  sanitizeRoutePath,
} from "../src/lib/safeRedirect.ts";
import { buildQuickStudyPlan } from "../src/lib/quickStudy.ts";
import {
  formatFeedbackMarkdown,
  formatMistakesMarkdown,
  mistakeFingerprint,
} from "../src/lib/mistakeHelpers.ts";
import { templates } from "../src/features/learning-paths/templates.ts";
import {
  isLessonTimerRunning,
  isQuickStudyRunning,
  parseStudyInterval,
} from "../src/lib/studyClock.ts";
import {
  clearUserBrowserStorage,
  collectDeviceDrafts,
  effectiveDesktopAlerts,
  hasOfflineNote,
  readOfflineNotes,
  removeOfflineNote,
  writeOfflineNote,
  type StorageLike,
} from "../src/lib/storage.ts";
import {
  classifyAppError,
  formatDays,
  formatDurationMinutes,
  formatDurationSeconds,
  pluralize,
} from "../src/lib/format.ts";

function memoryStorage(initial: Record<string, string> = {}, failWrites = false): StorageLike & { dump(): Record<string, string> } {
  const map = new Map(Object.entries(initial));
  return {
    get length() {
      return map.size;
    },
    key(i: number) {
      return Array.from(map.keys())[i] ?? null;
    },
    getItem(k: string) {
      return map.has(k) ? map.get(k)! : null;
    },
    setItem(k: string, v: string) {
      if (failWrites) throw new Error("QuotaExceededError");
      map.set(k, v);
    },
    removeItem(k: string) {
      map.delete(k);
    },
    dump() {
      return Object.fromEntries(map.entries());
    },
  };
}

test("safeRedirect preserves valid internal deep links, query strings, and hashes", () => {
  assert.equal(
    readSafeNext("/courses/import?method=playlist#step-2"),
    "/courses/import?method=playlist#step-2",
  );
  assert.equal(readSafeNext("/notes?note=abc123"), "/notes?note=abc123");
  assert.equal(
    buildAuthRedirect("/courses/import", "?method=playlist", "#top"),
    "/login?next=%2Fcourses%2Fimport%3Fmethod%3Dplaylist%23top",
  );
});

test("safeRedirect rejects external, protocol-relative, backslash, and auth-loop targets", () => {
  for (const bad of [
    "https://evil.example/steal",
    "//evil.example/steal",
    "/\\evil.example",
    "/login",
    "/signin?next=/courses",
    "/signup",
    "/register/complete",
    "javascript:alert(1)",
    "",
  ]) {
    assert.equal(readSafeNext(bad), "/", `Expected "${bad}" to resolve to "/"`);
  }
});

test("sanitizeRoutePath strips query strings and hashes for private feedback", () => {
  assert.equal(
    sanitizeRoutePath("/courses/abc/learn/123?token=secret#frag"),
    "/courses/abc/learn/123",
  );
  assert.equal(sanitizeRoutePath("notes?q=private"), "/notes");
  assert.equal(sanitizeRoutePath("   "), "/");
  assert.equal(sanitizeRoutePath(""), "/");
  const longNoSlash = "a".repeat(200) + "?token=secret#top";
  const clamped = sanitizeRoutePath(longNoSlash);
  assert.equal(clamped.length, 160);
  assert.ok(clamped.startsWith("/"));
  assert.ok(!clamped.includes("?"));
  assert.ok(!clamped.includes("#"));
});

test("buildQuickStudyPlan returns useful fallback for new accounts", () => {
  const plan = buildQuickStudyPlan({ targetMinutes: 30 });
  assert.ok(plan.length >= 1);
  assert.equal(
    plan.reduce((s, p) => s + p.minutes, 0),
    30,
  );
  assert.ok(plan.some((p) => p.href.includes("/courses/import")));
});

test("buildQuickStudyPlan prioritizes lesson, practice, mistakes, and due cards within target budget", () => {
  const plan = buildQuickStudyPlan({
    targetMinutes: 30,
    currentCourse: {
      id: "c1",
      title: "Python & FastAPI",
      category: "Programming",
      cover: "Alpine",
      archived: false,
      difficulty: "Beginner",
      tags: "",
      description: "",
      objectives: "",
      prerequisites: "",
      deadline: null,
      version: 1,
      total: 10,
      done: 2,
      duration: 3600,
      remaining: 2400,
      count: 10,
      created_at: "",
      updated_at: "",
    },
    currentLesson: { id: "l1", title: "Dependency Injection", duration: 1200, seconds: 120 },
    pendingPractice: [{ id: "p1", title: "Validate request schema" }],
    unresolvedMistakes: [{ id: "m1", title: "Async session leak", topic: "FastAPI" }],
    dueCards: 12,
  });
  assert.equal(plan[0].kind, "lesson");
  assert.ok(plan.some((p) => p.kind === "practice"));
  assert.ok(plan.some((p) => p.kind === "mistakes"));
  assert.ok(plan.some((p) => p.kind === "revision"));
  assert.equal(
    plan.reduce((s, p) => s + p.minutes, 0),
    30,
  );
});

test("mistakeFingerprint normalizes duplicates and markdown exports escape structure cleanly", () => {
  const fp1 = mistakeFingerprint({
    title: " Two Sum — Edge Case ",
    topic: "Arrays",
    category: "Missed edge case",
  });
  const fp2 = mistakeFingerprint({
    title: "two sum - edge case",
    topic: "arrays",
    category: "Missed edge case",
  });
  assert.equal(fp1, fp2);

  const fbMd = formatFeedbackMarkdown([
    {
      id: "f1",
      title: "Sidebar mobile spacing",
      description: "Looks tight on 360px.",
      category: "Visual problem",
      priority: "medium",
      route: "/planner",
      repro_steps: "Resize to 360px.",
      resolved: false,
      created_at: "2026-12-28T00:00:00Z",
      updated_at: "2026-12-28T00:00:00Z",
    },
  ]);
  assert.match(fbMd, /Sidebar mobile spacing/);
  assert.match(fbMd, /\/planner/);

  const mMd = formatMistakesMarkdown([
    {
      id: "m1",
      title: "Binary search overflow",
      question: "Compute mid safely",
      attempted_answer: "(l + r) / 2",
      correct_answer: "l + (r - l) / 2",
      explanation: "Avoid integer overflow",
      category: "Missed edge case",
      custom_category: "",
      course_id: null,
      lesson_id: null,
      practice_id: null,
      topic: "Binary Search",
      difficulty: "Medium",
      confidence: "low",
      next_review: "2026-12-29",
      resolved: false,
      fingerprint: fp1,
      created_at: "2026-12-28T00:00:00Z",
      updated_at: "2026-12-28T00:00:00Z",
    },
  ]);
  assert.match(mMd, /Binary search overflow/);
  assert.match(mMd, /Missed edge case/);
});

test("templates include requested non-programming customizable learning outlines", () => {
  const titles = new Set(templates.map((t) => t.title));
  for (const required of [
    "Video editing",
    "Photography",
    "Graphic design",
    "Spoken English",
    "University semester preparation",
    "General examination preparation",
  ]) {
    assert.ok(titles.has(required), `Missing template: ${required}`);
  }
});

test("studyClock detects real running lesson timers and active Quick Study sessions", () => {
  const now = 1_700_000_000_000;
  const active = JSON.stringify({
    id: "t1",
    lesson: "l1",
    date: "2026-12-29",
    mode: "Focus",
    limit: 25 * 60_000,
    accumulated: 60_000,
    since: now - 5_000,
  });
  const pausedInterval = JSON.stringify({
    id: "t1",
    lesson: "l1",
    date: "2026-12-29",
    mode: "Focus",
    limit: 25 * 60_000,
    accumulated: 60_000,
    since: null,
  });
  const finishedInterval = JSON.stringify({
    id: "t1",
    lesson: "l1",
    date: "2026-12-29",
    mode: "Focus",
    limit: 60_000,
    accumulated: 60_000,
    since: now - 5_000,
  });
  assert.ok(parseStudyInterval(active));
  assert.equal(parseStudyInterval('{"running":true}'), null);
  assert.equal(isLessonTimerRunning(active, now), true);
  assert.equal(isLessonTimerRunning(pausedInterval, now), false);
  assert.equal(isLessonTimerRunning(finishedInterval, now), false);
  assert.equal(isLessonTimerRunning("not-json", now), false);

  assert.equal(isQuickStudyRunning(JSON.stringify({ running: true })), true);
  assert.equal(isQuickStudyRunning(JSON.stringify({ running: false })), false);
  assert.equal(isQuickStudyRunning(JSON.stringify({ running: true, pendingSave: true })), false);
  assert.equal(isQuickStudyRunning("invalid"), false);
});

test("clearUserBrowserStorage clears all learner keys on sign-out and isolates user keys on deletion", () => {
  const makeLocal = () =>
    memoryStorage({
      "currio:timer:u1": '{"id":"1"}',
      "currio:quick-study:u1": '{"running":false}',
      "currio:study-reminders:u1:desktop": "1",
      "currio:study-reminders:u1:sent": '{"k":1}',
      "currio:onboarding-dismissed:u1": "1",
      "currio:note-draft:u1:n1": '{"title":"a"}',
      "currio:note-cache:u1:n1": '{"uid":"u1","note":{"id":"n1"}}',
      "currio:practice-draft:u1:p1": "print(1)",
      "studyos:lastLesson:u1": "c1/l1",
      "note:n1": JSON.stringify({ uid: "u1", note: { id: "n1" } }),
      "currio:timer:u2": '{"id":"2"}',
      "currio:quick-study:u2": '{"running":true}',
      "note:n2": JSON.stringify({ uid: "u2", note: { id: "n2" } }),
      "theme-pref": "dark",
    });
  const makeSession = () =>
    memoryStorage({
      "studyos:courses-filters:u1": "{}",
      "studyos:courses-filters:u2": "{}",
      "unrelated": "keep",
    });

  // Account deletion scoped to u1 must preserve u2 and unrelated keys.
  const localDelete = makeLocal();
  const sessionDelete = makeSession();
  clearUserBrowserStorage("u1", localDelete, sessionDelete);
  assert.deepEqual(Object.keys(localDelete.dump()).sort(), [
    "currio:quick-study:u2",
    "currio:timer:u2",
    "note:n2",
    "theme-pref",
  ]);
  assert.deepEqual(Object.keys(sessionDelete.dump()).sort(), [
    "studyos:courses-filters:u2",
    "unrelated",
  ]);

  // Sign-out clear removes all learner-scoped keys but preserves non-learner keys.
  const localSignOut = makeLocal();
  const sessionSignOut = makeSession();
  clearUserBrowserStorage(undefined, localSignOut, sessionSignOut);
  assert.deepEqual(Object.keys(localSignOut.dump()), ["theme-pref"]);
  assert.deepEqual(Object.keys(sessionSignOut.dump()), ["unrelated"]);
});

test("scoped offline note cache supports legacy reads, migrates cleanly, and handles quota errors", () => {
  const sampleNote = {
    id: "n1",
    course_id: null,
    lesson_id: null,
    title: "FastAPI Notes",
    body: "Use Pydantic models.",
    tags: "",
    pinned: false,
    created_at: "2026-12-29T00:00:00Z",
    updated_at: "2026-12-29T00:00:00Z",
  };
  const storage = memoryStorage({
    "note:n1": JSON.stringify({ uid: "u1", note: sampleNote, draft: "legacy draft" }),
    "note:n2": JSON.stringify({ uid: "u2", note: { ...sampleNote, id: "n2" } }),
  });

  assert.equal(hasOfflineNote("u1", "n1", storage), true);
  assert.equal(readOfflineNotes("u1", storage).length, 1);
  assert.equal(readOfflineNotes("u1", storage)[0].legacy, true);
  assert.equal(readOfflineNotes("u1", storage)[0].entry.draft, "legacy draft");

  // Writing scoped entry removes legacy duplicate for the same note id.
  assert.equal(writeOfflineNote({ uid: "u1", note: sampleNote, draft: "new draft" }, storage), true);
  assert.equal(storage.getItem("note:n1"), null);
  assert.equal(readOfflineNotes("u1", storage)[0].legacy, false);
  assert.equal(readOfflineNotes("u1", storage)[0].entry.draft, "new draft");

  removeOfflineNote("u1", "n1", storage);
  assert.equal(hasOfflineNote("u1", "n1", storage), false);

  // Quota errors fail safely without throwing.
  assert.equal(hasOfflineNote("u1", "n2", storage), false);
  const peer = storage.getItem("note:n2");
  assert.ok(peer);
  writeOfflineNote({ uid: "u1", note: { ...sampleNote, id: "n2" } }, storage);
  removeOfflineNote("u1", "n2", storage);
  assert.equal(storage.getItem("note:n2"), peer);
  const fullStorage = memoryStorage({}, true);
  assert.equal(writeOfflineNote({ uid: "u1", note: sampleNote }, fullStorage), false);
});

test("collectDeviceDrafts includes Quick Study and scoped offline caches while skipping corrupt unscoped notes", () => {
  const storage = memoryStorage({
    "currio:timer:u1": '{"id":"t1"}',
    "currio:quick-study:u1": '{"id":"qs1","pendingSave":true}',
    "currio:note-draft:u1:n1": '{"title":"draft"}',
    "currio:note-cache:u1:n2": '{"uid":"u1","note":{"id":"n2"}}',
    "currio:practice-draft:u1:p1": "def solve(): pass",
    "note:legacy-u1": JSON.stringify({ uid: "u1", note: { id: "legacy-u1" } }),
    "note:legacy-u2": JSON.stringify({ uid: "u2", note: { id: "legacy-u2" } }),
    "note:corrupt": "{not-valid-json",
    "currio:quick-study:u2": '{"id":"qs2"}',
  });
  const keys = collectDeviceDrafts("u1", storage).map((d) => d.key).sort();
  assert.deepEqual(keys, [
    "currio:note-cache:u1:n2",
    "currio:note-draft:u1:n1",
    "currio:practice-draft:u1:p1",
    "currio:quick-study:u1",
    "currio:timer:u1",
    "note:legacy-u1",
  ]);
});

test("effectiveDesktopAlerts reflects live browser notification permission", () => {
  assert.equal(effectiveDesktopAlerts(true, "granted"), true);
  assert.equal(effectiveDesktopAlerts(true, "denied"), false);
  assert.equal(effectiveDesktopAlerts(true, "default"), false);
  assert.equal(effectiveDesktopAlerts(true, "unsupported"), false);
  assert.equal(effectiveDesktopAlerts(false, "granted"), false);
});

test("formatDurationMinutes and formatDurationSeconds handle edge cases and large durations cleanly", () => {
  assert.equal(formatDurationMinutes(0), "0 min");
  assert.equal(formatDurationMinutes(1), "1 min");
  assert.equal(formatDurationMinutes(45), "45 min");
  assert.equal(formatDurationMinutes(60), "1h");
  assert.equal(formatDurationMinutes(90), "1h 30m");
  assert.equal(formatDurationMinutes(14370), "239h 30m");
  assert.equal(formatDurationMinutes(-15), "0 min");
  assert.equal(formatDurationMinutes(Number.NaN), "0 min");
  assert.equal(formatDurationMinutes(null), "0 min");
  assert.equal(formatDurationMinutes(undefined), "0 min");

  assert.equal(formatDurationSeconds(0), "0 min");
  assert.equal(formatDurationSeconds(1), "1 min");
  assert.equal(formatDurationSeconds(60), "1 min");
  assert.equal(formatDurationSeconds(61), "2 min");
  assert.equal(formatDurationSeconds(3600), "1h");
  assert.equal(formatDurationSeconds(5400), "1h 30m");
  assert.equal(formatDurationSeconds(14370 * 60), "239h 30m");
  assert.equal(formatDurationSeconds(-10), "0 min");
  assert.equal(formatDurationSeconds(Number.NaN), "0 min");
  assert.equal(formatDurationSeconds(null), "0 min");
});

test("formatDays and pluralize handle singular, plural, zero, and invalid values", () => {
  assert.equal(formatDays(0), "0 days");
  assert.equal(formatDays(1), "1 day");
  assert.equal(formatDays(7), "7 days");
  assert.equal(formatDays(-3), "0 days");
  assert.equal(formatDays(null), "0 days");
  assert.equal(formatDays(undefined), "0 days");

  for (const word of ["deck", "module", "lesson", "card", "task", "session", "mistake"]) {
    assert.equal(pluralize(0, word), `0 ${word}s`);
    assert.equal(pluralize(1, word), `1 ${word}`);
    assert.equal(pluralize(2, word), `2 ${word}s`);
  }
});

test("classifyAppError maps failures to plain user-facing copy and sanitizes reference codes", () => {
  const fallback = "We couldn't load your mistakes. Please try again.";

  const offline = classifyAppError(new Error("Failed to fetch while offline"), fallback);
  assert.equal(offline.kind, "offline");
  assert.doesNotMatch(offline.message, /firestore\.rules/i);

  const auth = classifyAppError({ code: "auth/id-token-expired", message: "token expired" }, fallback);
  assert.equal(auth.kind, "auth");
  assert.equal(auth.code, "auth/id-token-expired");

  const perm = classifyAppError({ code: "permission-denied", message: "Missing or insufficient permissions for firestore.rules" }, fallback);
  assert.equal(perm.kind, "permission");
  assert.equal(perm.message, fallback);
  assert.doesNotMatch(perm.message, /firestore\.rules/i);
  assert.doesNotMatch(perm.recovery, /firestore\.rules/i);
  assert.equal(perm.code, "permission-denied");

  const notFound = classifyAppError({ code: "not-found", message: "404 Not Found" }, fallback);
  assert.equal(notFound.kind, "not_found");

  const validation = classifyAppError(new Error("Title is required"), fallback);
  assert.equal(validation.kind, "validation");

  const server = classifyAppError(new Error("Unexpected crash"), fallback);
  assert.equal(server.kind, "server");

  // Unsafe strings containing URLs, user paths, or tokens must never be surfaced as reference codes.
  assert.equal(
    classifyAppError({ code: "https://example.com/secret", message: "oops" }, fallback).code,
    undefined,
  );
  assert.equal(
    classifyAppError({ code: "/users/abc123/private", message: "oops" }, fallback).code,
    undefined,
  );
  assert.equal(
    classifyAppError({ code: "token_leak_123", message: "oops" }, fallback).code,
    undefined,
  );
});

test("buildQuickStudyPlan ranks overdue tasks, active-course items, skips future practice, and respects minute targets", () => {
  const course = {
    id: "c-active",
    title: "System Design",
    category: "Engineering",
    cover: "Alpine",
    archived: false,
    difficulty: "Intermediate",
    tags: "",
    description: "",
    objectives: "",
    prerequisites: "",
    deadline: null,
    version: 1,
    total: 10,
    done: 3,
    duration: 7200,
    remaining: 4800,
    count: 10,
    created_at: "",
    updated_at: "",
  };

  for (const target of [15, 30, 60]) {
    const plan = buildQuickStudyPlan({
      targetMinutes: target,
      today: "2026-12-29",
      currentCourse: course,
      currentLesson: { id: "l-cur", title: "Caching Strategies", duration: 1500, seconds: 300 },
      dueCards: 8,
      todayTasks: [
        { id: "t-today", title: "Read load balancing notes", minutes: 10, date: "2026-12-29", course_id: "c-active", lesson_id: "l-other" },
        { id: "t-overdue", title: "Finish rate limiter task", minutes: 10, date: "2026-12-27", course_id: "c-active", lesson_id: "l-old" },
      ],
      pendingPractice: [
        { id: "p-future", title: "Week 4: Sharding", course_id: "c-other", scheduled_date: "2027-01-12" },
        { id: "p-active", title: "Design LRU cache", course_id: "c-active", lesson_id: "l-cur", scheduled_date: "2026-12-29" },
      ],
      unresolvedMistakes: [
        { id: "m-other", title: "CSS flex bug", topic: "Frontend", course_id: "c-other" },
        { id: "m-active", title: "Cache stampede", topic: "Caching", course_id: "c-active" },
      ],
    });
    assert.equal(
      plan.reduce((sum, step) => sum + step.minutes, 0),
      target,
      `Expected allocated minutes to equal ${target}`,
    );
    const taskStep = plan.find((s) => s.kind === "task");
    if (taskStep) {
      assert.equal(taskStep.id, "task-t-overdue");
      assert.equal(taskStep.subtitle, "Overdue task");
    }
    const practiceStep = plan.find((s) => s.kind === "practice");
    if (practiceStep) {
      assert.equal(practiceStep.id, "practice-p-active");
      assert.equal(practiceStep.subtitle, "Practice what you’ve learned");
    }
    const mistakeStep = plan.find((s) => s.kind === "mistakes");
    if (mistakeStep) {
      assert.equal(mistakeStep.id, "mistake-m-active");
    }
  }

  // Future-scheduled practice is skipped when relevant current learning work exists.
  const skippedFuture = buildQuickStudyPlan({
    targetMinutes: 30,
    today: "2026-12-29",
    currentCourse: course,
    currentLesson: { id: "l-cur", title: "Caching Strategies", duration: 1800, seconds: 0 },
    pendingPractice: [
      { id: "p-future", title: "Week 4: Sharding", course_id: "c-other", scheduled_date: "2027-01-15" },
    ],
  });
  assert.ok(!skippedFuture.some((s) => s.id === "practice-p-future"));
  assert.equal(skippedFuture.reduce((sum, step) => sum + step.minutes, 0), 30);

  // Empty practice queue still produces a valid balanced plan.
  const emptyPractice = buildQuickStudyPlan({
    targetMinutes: 30,
    today: "2026-12-29",
    currentCourse: course,
    currentLesson: { id: "l-cur", title: "Caching Strategies", duration: 600, seconds: 0 },
    pendingPractice: [],
    dueCards: 5,
  });
  assert.ok(!emptyPractice.some((s) => s.kind === "practice"));
  assert.equal(emptyPractice.reduce((sum, step) => sum + step.minutes, 0), 30);
});

test("format helpers cover additional durations (2h, 5h, 5h 30m) and course/review plurals", () => {
  assert.equal(formatDurationMinutes(120), "2h");
  assert.equal(formatDurationMinutes(300), "5h");
  assert.equal(formatDurationMinutes(330), "5h 30m");
  assert.equal(formatDurationSeconds(120 * 60), "2h");
  assert.equal(formatDurationSeconds(300 * 60), "5h");
  assert.equal(formatDurationSeconds(330 * 60), "5h 30m");

  for (const word of ["course", "review"]) {
    assert.equal(pluralize(0, word), `0 ${word}s`);
    assert.equal(pluralize(1, word), `1 ${word}`);
    assert.equal(pluralize(2, word), `2 ${word}s`);
  }
});

test("buildQuickStudyPlan handles all 17 prioritization, invariance, edge, and rollover scenarios", () => {
  const makeCourse = (id = "c1", title = "Algorithms") => ({
    id,
    title,
    category: "CS",
    cover: "Alpine",
    archived: false,
    difficulty: "Intermediate",
    tags: "",
    description: "",
    objectives: "",
    prerequisites: "",
    deadline: null,
    version: 1,
    total: 8,
    done: 2,
    duration: 3600,
    remaining: 2400,
    count: 8,
    created_at: "",
    updated_at: "",
  });
  const activeCourse = makeCourse();
  const activeLesson = { id: "l1", title: "Sliding Window", duration: 900, seconds: 120, completed: null };
  const today = "2026-12-29";

  // 1 & 2: Future current-lesson practice listed first must NOT beat or hide overdue practice.
  const futureVsOverdue = buildQuickStudyPlan({
    targetMinutes: 45,
    today,
    currentCourse: activeCourse,
    currentLesson: activeLesson,
    pendingPractice: [
      { id: "p-future-cur", title: "Future Current Practice", course_id: "c1", lesson_id: "l1", scheduled_date: "2027-01-10" },
      { id: "p-overdue-other", title: "Overdue Practice", course_id: "c2", lesson_id: "l9", scheduled_date: "2026-12-25" },
    ],
  });
  const fvoPractice = futureVsOverdue.find((s) => s.kind === "practice");
  assert.ok(fvoPractice, "Expected overdue practice to be selected");
  assert.equal(fvoPractice.id, "practice-p-overdue-other");
  assert.equal(fvoPractice.subtitle, "Overdue practice");

  // 3: Overdue practice placed after future exercise still wins identically.
  const overdueAfterFuture = buildQuickStudyPlan({
    targetMinutes: 45,
    today,
    currentCourse: activeCourse,
    currentLesson: activeLesson,
    pendingPractice: [
      { id: "p-future-1", title: "Future A", course_id: "c1", lesson_id: "l1", scheduled_date: "2027-02-01" },
      { id: "p-future-2", title: "Future B", course_id: "c1", scheduled_date: "2027-02-02" },
      { id: "p-overdue", title: "Overdue C", course_id: "c3", scheduled_date: "2026-12-20" },
    ],
  });
  assert.equal(overdueAfterFuture.find((s) => s.kind === "practice")?.id, "practice-p-overdue");

  // 4: Current-course unscheduled/today practice beats unrelated future practice.
  const curVsUnrelatedFuture = buildQuickStudyPlan({
    targetMinutes: 30,
    today,
    currentCourse: activeCourse,
    currentLesson: activeLesson,
    pendingPractice: [
      { id: "p-other-future", title: "Other Future", course_id: "c2", scheduled_date: "2027-01-20" },
      { id: "p-cur", title: "Current Course Practice", course_id: "c1", scheduled_date: null },
    ],
  });
  assert.equal(curVsUnrelatedFuture.find((s) => s.kind === "practice")?.id, "practice-p-cur");

  // 5: Multiple overdue activities break ties deterministically (earliest date -> title -> id).
  const multiOverdue = buildQuickStudyPlan({
    targetMinutes: 45,
    today,
    currentCourse: activeCourse,
    currentLesson: activeLesson,
    pendingPractice: [
      { id: "p-b", title: "Beta", course_id: "c2", scheduled_date: "2026-12-20" },
      { id: "p-a-2", title: "Alpha", course_id: "c2", scheduled_date: "2026-12-20" },
      { id: "p-a-1", title: "Alpha", course_id: "c2", scheduled_date: "2026-12-20" },
      { id: "p-later", title: "Earlier Title Later Date", course_id: "c2", scheduled_date: "2026-12-22" },
    ],
    todayTasks: [
      { id: "t-later", title: "Task Later", minutes: 10, date: "2026-12-28" },
      { id: "t-z", title: "Zeta", minutes: 10, date: "2026-12-24" },
      { id: "t-a", title: "Alpha", minutes: 10, date: "2026-12-24" },
    ],
  });
  assert.equal(multiOverdue.find((s) => s.kind === "practice")?.id, "practice-p-a-1");
  assert.equal(multiOverdue.find((s) => s.kind === "task")?.id, "task-t-a");

  // 6: Due flashcards coexist with active lesson.
  const cardsAndLesson = buildQuickStudyPlan({
    targetMinutes: 30,
    today,
    currentCourse: activeCourse,
    currentLesson: activeLesson,
    dueCards: 10,
  });
  assert.ok(cardsAndLesson.some((s) => s.kind === "lesson"));
  assert.ok(cardsAndLesson.some((s) => s.kind === "revision"));

  // 7: Unresolved mistakes included alongside upcoming (future) exercises; future mistake review skipped when alternatives exist.
  const mistakesWithFuturePractice = buildQuickStudyPlan({
    targetMinutes: 45,
    today,
    currentCourse: activeCourse,
    currentLesson: activeLesson,
    pendingPractice: [{ id: "p-fut", title: "Next Week Drill", scheduled_date: "2027-01-05" }],
    unresolvedMistakes: [
      { id: "m-fut", title: "Future review mistake", topic: "Graphs", course_id: "c1", next_review: "2027-01-04" },
      { id: "m-due", title: "Due review mistake", topic: "Arrays", course_id: "c2", next_review: today },
    ],
  });
  assert.ok(!mistakesWithFuturePractice.some((s) => s.id === "practice-p-fut"));
  assert.equal(mistakesWithFuturePractice.find((s) => s.kind === "mistakes")?.id, "mistake-m-due");

  // 8: No active course still builds useful plan from tasks/practice/mistakes/cards.
  const noCourse = buildQuickStudyPlan({
    targetMinutes: 30,
    today,
    dueCards: 4,
    pendingPractice: [{ id: "p-open", title: "SQL Joins", scheduled_date: today }],
    unresolvedMistakes: [{ id: "m-open", title: "Off by one", next_review: today }],
  });
  assert.ok(!noCourse.some((s) => s.kind === "lesson"));
  assert.ok(noCourse.some((s) => s.kind === "revision"));
  assert.ok(noCourse.some((s) => s.kind === "practice"));
  assert.equal(noCourse.reduce((s, x) => s + x.minutes, 0), 30);

  // 9: No available practice never fabricates a practice step.
  const noPractice = buildQuickStudyPlan({
    targetMinutes: 30,
    today,
    currentCourse: activeCourse,
    currentLesson: activeLesson,
    pendingPractice: [],
  });
  assert.ok(!noPractice.some((s) => s.kind === "practice"));

  // 10: Empty workspace returns onboarding setup steps totaling targetMinutes.
  const empty = buildQuickStudyPlan({ targetMinutes: 30, today });
  assert.equal(empty[0].id, "setup-course");
  assert.equal(empty.reduce((s, x) => s + x.minutes, 0), 30);

  // 11: Completed lesson, done task, done practice, resolved mistake are excluded.
  const allCompleted = buildQuickStudyPlan({
    targetMinutes: 30,
    today,
    currentCourse: activeCourse,
    currentLesson: { id: "l-done", title: "Finished Lesson", duration: 600, seconds: 600, completed: "2026-12-28T00:00:00Z" },
    todayTasks: [{ id: "t-done", title: "Done Task", minutes: 20, date: today, done: true }],
    pendingPractice: [{ id: "p-done", title: "Done Practice", scheduled_date: today, done: true }],
    unresolvedMistakes: [{ id: "m-done", title: "Resolved Mistake", resolved: true, next_review: today }],
  });
  assert.ok(!allCompleted.some((s) => ["lesson-l-done", "task-t-done", "practice-p-done", "mistake-m-done"].includes(s.id)));
  assert.equal(allCompleted[0].id, "setup-course");

  // 12: Missing scheduling metadata works cleanly without throwing.
  const missingDates = buildQuickStudyPlan({
    targetMinutes: 30,
    pendingPractice: [{ id: "p-nodate", title: "Unscheduled Drill" }],
    todayTasks: [{ id: "t-nodate", title: "Backlog Task", minutes: 0 }],
    unresolvedMistakes: [{ id: "m-nodate", title: "Undated Mistake" }],
  });
  assert.ok(missingDates.every((s) => s.minutes > 0));
  assert.equal(missingDates.reduce((s, x) => s + x.minutes, 0), 30);

  // 13: Input order invariance (original vs reversed vs shuffled yield identical plan).
  const practiceList = [
    { id: "p1", title: "Drill A", course_id: "c1", scheduled_date: "2026-12-26" },
    { id: "p2", title: "Drill B", course_id: "c2", scheduled_date: "2026-12-26" },
    { id: "p3", title: "Future Drill", course_id: "c1", lesson_id: "l1", scheduled_date: "2027-01-05" },
    { id: "p4", title: "Today Drill", course_id: "c1", scheduled_date: today },
  ];
  const taskList = [
    { id: "t1", title: "Today Task", minutes: 10, date: today },
    { id: "t2", title: "Overdue Task", minutes: 10, date: "2026-12-27" },
    { id: "t3", title: "Future Task", minutes: 10, date: "2027-01-10" },
  ];
  const mistakeList = [
    { id: "m1", title: "Mistake Later", next_review: "2026-12-28", course_id: "c2" },
    { id: "m2", title: "Mistake Earlier", next_review: "2026-12-22", course_id: "c2" },
  ];
  const basePlan = buildQuickStudyPlan({
    targetMinutes: 60,
    today,
    currentCourse: activeCourse,
    currentLesson: activeLesson,
    dueCards: 6,
    pendingPractice: practiceList,
    todayTasks: taskList,
    unresolvedMistakes: mistakeList,
  });
  const reversedPlan = buildQuickStudyPlan({
    targetMinutes: 60,
    today,
    currentCourse: activeCourse,
    currentLesson: activeLesson,
    dueCards: 6,
    pendingPractice: [...practiceList].reverse(),
    todayTasks: [...taskList].reverse(),
    unresolvedMistakes: [...mistakeList].reverse(),
  });
  assert.deepEqual(reversedPlan, basePlan);

  // 14 & 15: Supported durations (5–240) never exceed target, produce no 0/negative steps, and deduplicate IDs.
  for (const target of [5, 15, 30, 45, 60, 90, 120, 240]) {
    const plan = buildQuickStudyPlan({
      targetMinutes: target,
      today,
      currentCourse: activeCourse,
      currentLesson: { id: "l-long", title: "Deep Dive", duration: 7200, seconds: 0 },
      dueCards: 50,
      todayTasks: [
        { id: "t1", title: "Long task", minutes: 180, date: today },
        { id: "t1", title: "Duplicate task", minutes: 60, date: today },
      ],
      pendingPractice: [
        { id: "p1", title: "Hard Drill", scheduled_date: today },
        { id: "p1", title: "Duplicate Drill", scheduled_date: today },
      ],
      unresolvedMistakes: [{ id: "m1", title: "Big mistake", next_review: today }],
    });
    const totalMins = plan.reduce((s, x) => s + x.minutes, 0);
    assert.equal(totalMins, target, `Expected exact total ${target} min`);
    assert.ok(plan.every((s) => s.minutes > 0), `Expected positive minutes for ${target}`);
    assert.equal(new Set(plan.map((s) => s.id)).size, plan.length, `Expected unique IDs for ${target}`);
  }

  // 16: Midnight date rollover turns tomorrow's practice into due today.
  const beforeMidnight = buildQuickStudyPlan({
    targetMinutes: 30,
    today: "2026-12-29",
    currentCourse: activeCourse,
    currentLesson: activeLesson,
    pendingPractice: [{ id: "p-tmrw", title: "Rollover Drill", scheduled_date: "2026-12-30" }],
  });
  const afterMidnight = buildQuickStudyPlan({
    targetMinutes: 30,
    today: "2026-12-30",
    currentCourse: activeCourse,
    currentLesson: activeLesson,
    pendingPractice: [{ id: "p-tmrw", title: "Rollover Drill", scheduled_date: "2026-12-30" }],
  });
  assert.ok(!beforeMidnight.some((s) => s.id === "practice-p-tmrw"));
  assert.ok(afterMidnight.some((s) => s.id === "practice-p-tmrw"));

  // 17: Future practice as the only available activity IS included with scheduled date subtitle.
  const onlyFuture = buildQuickStudyPlan({
    targetMinutes: 30,
    today,
    pendingPractice: [{ id: "p-only-future", title: "Upcoming Lab", scheduled_date: "2027-01-12" }],
  });
  assert.equal(onlyFuture[0].id, "practice-p-only-future");
  assert.equal(onlyFuture[0].subtitle, "Scheduled for 2027-01-12");
  assert.equal(onlyFuture.reduce((s, x) => s + x.minutes, 0), 30);
});


test("structured week and dates take priority over legacy title order", async () => {
  const { practiceOrder } = await import("../src/lib/workload.ts");
  const first = {title:"W9", done:false,week:1};
  const second = {title:"W1",done:false,week:3};
  assert.ok(practiceOrder(first,second)<0);
  assert.ok(practiceOrder(first,{...second,scheduled_date:"2027-03-01"})>0);
});

test("shareable feedback omits IDs, query strings and credential values", async () => {
  const { shareFeedback } = await import("../src/lib/shareFeedback.ts");
  const safe = shareFeedback({id:"private",category:"Bug",priority:"high",title:"Issue",
    created_at:"today",updated_at:"today",description:"password=hidden",repro_steps:"me@example.org",
    route:"/courses/private/learn/lesson?token=hidden",resolved:false});
  assert.equal(safe.route,"/courses");
  assert.doesNotMatch(JSON.stringify(safe),/private"|hidden|example.org|lesson/);
});

test("chapter suggestions retain source order across repeated topics",async()=>{
  const {suggestChapters}=await import("../src/lib/chapters.ts");
  const chapters=suggestChapters(["01. Types: strings","Types: numbers","Loops - for","Types: arrays"]);
  assert.deepEqual(chapters.map(c=>c.indexes),[[0,1],[2],[3]]);
});
