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
