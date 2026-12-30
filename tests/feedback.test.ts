import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import type { NextFunction, Response } from "express";
import {
  createFeedbackHandlers,
  escapeHtml,
  sanitizeRouteServer,
  type AuthedFeedbackRequest,
  type FeedbackConfig,
} from "../server/feedback";
import { taskTimelineStatus } from "../src/lib/studySchedule";
import { recommendNextPractice } from "../src/lib/workload";
import {
  checkPrerequisiteOrder,
  classifyOverdueTasks,
  findMissingPrerequisites,
} from "../src/lib/plan";

const ENABLED_CONFIG: FeedbackConfig = {
  enabled: true,
  apiKey: "re_test_fake_key_123456",
  toEmail: "dev@example.test",
  fromEmail: "Currio Beta <feedback@currio.example.test>",
  appVersion: "2.2.0",
};

const DISABLED_CONFIG: FeedbackConfig = {
  ...ENABLED_CONFIG,
  enabled: false,
};

function makeRes() {
  const headers: Record<string, string> = {};
  let statusCode = 200;
  let body: unknown = null;
  const res = {
    setHeader(key: string, value: string) {
      headers[key.toLowerCase()] = value;
      return res;
    },
    status(code: number) {
      statusCode = code;
      return res;
    },
    json(payload: unknown) {
      body = payload;
      return res;
    },
  } as unknown as Response;
  return {
    res,
    getStatus: () => statusCode,
    getBody: () => body as Record<string, unknown>,
    getHeaders: () => headers,
  };
}

function makeReq(overrides: Partial<AuthedFeedbackRequest> = {}): AuthedFeedbackRequest {
  return {
    body: {
      category: "Bug report",
      priority: "High",
      title: "Planner button overlaps label",
      description: "On a narrow viewport the recovery button overlaps the subtitle.",
      expectedBehavior: "Text should wrap cleanly without overlapping.",
      stepsToReproduce: "1. Open planner\n2. Resize to 360px",
      featureArea: "Planner & routines",
      route: "/planner?secret=token#top",
      allowContact: false,
      includeDiagnostics: false,
      submissionId: "sub_test_12345678",
    },
    headers: {},
    ip: "127.0.0.1",
    firebaseUid: "user_1",
    firebaseEmail: "learner@example.test",
    emailVerified: true,
    ...overrides,
  } as AuthedFeedbackRequest;
}

const noopNext: NextFunction = () => {};

test("feedback status reports enabled/configured without exposing secrets", () => {
  const disabled = createFeedbackHandlers({ getConfig: () => DISABLED_CONFIG });
  const r1 = makeRes();
  disabled.statusHandler(makeReq(), r1.res);
  assert.deepEqual(r1.getBody(), { enabled: false, configured: false });
  assert.equal(r1.getHeaders()["cache-control"], "no-store");

  const enabled = createFeedbackHandlers({ getConfig: () => ENABLED_CONFIG });
  const r2 = makeRes();
  enabled.statusHandler(makeReq(), r2.res);
  assert.deepEqual(r2.getBody(), { enabled: true, configured: true });
});

test("feedback submit returns 503 when disabled or misconfigured", async () => {
  const handlers = createFeedbackHandlers({ getConfig: () => DISABLED_CONFIG });
  const res = makeRes();
  await handlers.submitHandler(makeReq(), res.res, noopNext);
  assert.equal(res.getStatus(), 503);
  assert.equal(res.getBody().code, "FEEDBACK_UNAVAILABLE");

  const badCfg = createFeedbackHandlers({
    getConfig: () => ({ ...ENABLED_CONFIG, fromEmail: "not-an-email" }),
  });
  const res2 = makeRes();
  await badCfg.submitHandler(makeReq(), res2.res, noopNext);
  assert.equal(res2.getStatus(), 503);
});

test("feedback submit enforces auth and verified email", async () => {
  const handlers = createFeedbackHandlers({ getConfig: () => ENABLED_CONFIG });
  const unauthed = makeRes();
  await handlers.submitHandler(makeReq({ firebaseUid: undefined }), unauthed.res, noopNext);
  assert.equal(unauthed.getStatus(), 401);

  const unverified = makeRes();
  await handlers.submitHandler(makeReq({ emailVerified: false }), unverified.res, noopNext);
  assert.equal(unverified.getStatus(), 403);
  assert.equal(unverified.getBody().code, "EMAIL_NOT_VERIFIED");
});

test("feedback submit rejects unexpected fields, header injection, and bad lengths", async () => {
  const handlers = createFeedbackHandlers({ getConfig: () => ENABLED_CONFIG });

  for (const field of ["to", "cc", "bcc", "from", "html"]) {
    const r = makeRes();
    const base = makeReq().body as Record<string, unknown>;
    await handlers.submitHandler(makeReq({ body: { ...base, [field]: "evil@example.test" } }), r.res, noopNext);
    assert.equal(r.getStatus(), 422, `Expected 422 for unexpected field ${field}`);
  }

  const injected = makeRes();
  await handlers.submitHandler(
    makeReq({ body: { ...(makeReq().body as object), title: "Bad\r\nBcc: evil@example.test" } }),
    injected.res,
    noopNext,
  );
  assert.equal(injected.getStatus(), 422);

  const badCat = makeRes();
  await handlers.submitHandler(
    makeReq({ body: { ...(makeReq().body as object), category: "Injected" } }),
    badCat.res,
    noopNext,
  );
  assert.equal(badCat.getStatus(), 422);

  const badPriority = makeRes();
  await handlers.submitHandler(
    makeReq({ body: { ...(makeReq().body as object), priority: "Urgent!!!" } }),
    badPriority.res,
    noopNext,
  );
  assert.equal(badPriority.getStatus(), 422);

  const shortTitle = makeRes();
  await handlers.submitHandler(
    makeReq({ body: { ...(makeReq().body as object), title: "Hi" } }),
    shortTitle.res,
    noopNext,
  );
  assert.equal(shortTitle.getStatus(), 422);

  const shortDesc = makeRes();
  await handlers.submitHandler(
    makeReq({ body: { ...(makeReq().body as object), description: "Short" } }),
    shortDesc.res,
    noopNext,
  );
  assert.equal(shortDesc.getStatus(), 422);
});

test("feedback submit escapes HTML, sanitizes route, hashes idempotency key, and honors consent", async () => {
  const calls: Array<{ url: string; init: RequestInit }> = [];
  const fakeFetch = (async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init: init || {} });
    return new Response(JSON.stringify({ id: "email_1" }), { status: 200 });
  }) as typeof fetch;

  const handlers = createFeedbackHandlers({ getConfig: () => ENABLED_CONFIG, fetchImpl: fakeFetch });

  // Without contact or diagnostics consent
  const r1 = makeRes();
  await handlers.submitHandler(
    makeReq({
      body: {
        ...(makeReq().body as object),
        title: "<b>Title</b>",
        description: "A <script>alert(1)</script> description.",
        allowContact: false,
        includeDiagnostics: false,
      },
    }),
    r1.res,
    noopNext,
  );
  assert.equal(r1.getStatus(), 200);
  assert.equal(r1.getBody().ok, true);
  assert.equal(typeof r1.getBody().ref, "string");
  assert.equal(calls.length, 1);

  const headers1 = calls[0].init.headers as Record<string, string>;
  const expectedKey = crypto
    .createHash("sha256")
    .update("currio-feedback:user_1:sub_test_12345678")
    .digest("hex");
  assert.equal(headers1["Idempotency-Key"], expectedKey);

  const payload1 = JSON.parse(String(calls[0].init.body));
  assert.equal("reply_to" in payload1, false);
  assert.equal(payload1.html.includes("<script>"), false);
  assert.equal(payload1.html.includes("&lt;script&gt;"), true);
  assert.equal(payload1.text.includes("secret"), false);
  assert.equal(payload1.text.includes("/planner"), true);
  assert.equal(payload1.text.includes("Diagnostic information"), false);

  // With contact and diagnostics consent
  const r2 = makeRes();
  await handlers.submitHandler(
    makeReq({
      body: {
        ...(makeReq().body as object),
        allowContact: true,
        includeDiagnostics: true,
        diagnostics: {
          deviceCategory: "Desktop",
          browserFamily: "Chrome",
          osFamily: "Linux",
          appVersion: "2.2.0",
          route: "/planner?token=hide",
        },
        submissionId: "sub_test_87654321",
      },
    }),
    r2.res,
    noopNext,
  );
  assert.equal(r2.getStatus(), 200);
  const payload2 = JSON.parse(String(calls[1].init.body));
  assert.equal(payload2.reply_to, "learner@example.test");
  assert.equal(payload2.text.includes("Device category: Desktop"), true);
  assert.equal(payload2.text.includes("token=hide"), false);

  // Unexpected diagnostics field rejected
  const r3 = makeRes();
  await handlers.submitHandler(
    makeReq({
      body: {
        ...(makeReq().body as object),
        includeDiagnostics: true,
        diagnostics: { deviceCategory: "Desktop", cookie: "secret" },
        submissionId: "sub_test_bad_diag",
      },
    }),
    r3.res,
    noopNext,
  );
  assert.equal(r3.getStatus(), 422);
});

test("feedback submit handles timeouts, provider failures, and per-user rate limiting", async () => {
  const timeoutHandlers = createFeedbackHandlers({
    getConfig: () => ENABLED_CONFIG,
    fetchImpl: (async () => {
      const err = new Error("timed out");
      err.name = "TimeoutError";
      throw err;
    }) as typeof fetch,
  });
  const rt = makeRes();
  await timeoutHandlers.submitHandler(makeReq(), rt.res, noopNext);
  assert.equal(rt.getStatus(), 504);

  const rejectHandlers = createFeedbackHandlers({
    getConfig: () => ENABLED_CONFIG,
    fetchImpl: (async () => new Response("bad", { status: 500 })) as typeof fetch,
  });
  const rr = makeRes();
  await rejectHandlers.submitHandler(makeReq(), rr.res, noopNext);
  assert.equal(rr.getStatus(), 502);

  // Rate limit: 5 per 15 min per user
  const okHandlers = createFeedbackHandlers({
    getConfig: () => ENABLED_CONFIG,
    fetchImpl: (async () => new Response("{}", { status: 200 })) as typeof fetch,
  });
  for (let i = 0; i < 5; i++) {
    const r = makeRes();
    await okHandlers.submitHandler(
      makeReq({ body: { ...(makeReq().body as object), submissionId: `sub_rate_00000${i}` } }),
      r.res,
      noopNext,
    );
    assert.equal(r.getStatus(), 200);
  }
  const blocked = makeRes();
  await okHandlers.submitHandler(
    makeReq({ body: { ...(makeReq().body as object), submissionId: "sub_rate_000009" } }),
    blocked.res,
    noopNext,
  );
  assert.equal(blocked.getStatus(), 429);
});

test("escapeHtml and sanitizeRouteServer neutralize markup and query tokens", () => {
  assert.equal(escapeHtml(`<a href="x">'&'</a>`), `&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;`);
  assert.equal(sanitizeRouteServer("/courses/abc?token=123#hash"), "/courses/abc");
  assert.equal(sanitizeRouteServer("bad\r\nroute"), "/");
});

test("taskTimelineStatus covers all 6 states, boundaries, missing tz, and midnight span", () => {
  const today = "2026-12-30";
  const base = Date.parse("2026-12-30T10:00:00Z");

  assert.equal(
    taskTimelineStatus({ date: today, startMinute: 600, minutes: 60, timeZone: "UTC", done: true }, today, base),
    "completed",
  );
  assert.equal(
    taskTimelineStatus({ date: "2026-12-29", startMinute: 600, minutes: 60, timeZone: "UTC", done: false }, today, base),
    "overdue",
  );
  assert.equal(
    taskTimelineStatus({ date: today, startMinute: null, minutes: 30, done: false }, today, base),
    "planned",
  );
  // Start-inclusive, end-exclusive
  assert.equal(
    taskTimelineStatus({ date: today, startMinute: 600, minutes: 60, timeZone: "UTC", done: false }, today, base),
    "in_progress",
  );
  assert.equal(
    taskTimelineStatus({ date: today, startMinute: 540, minutes: 60, timeZone: "UTC", done: false }, today, base),
    "missed",
  );
  assert.equal(
    taskTimelineStatus({ date: today, startMinute: 601, minutes: 60, timeZone: "UTC", done: false }, today, base),
    "upcoming",
  );
  // Missing legacy timezone falls back safely
  assert.equal(
    taskTimelineStatus({ date: today, startMinute: 600, minutes: 60, timeZone: null, done: false }, today, base, null),
    "planned",
  );
  assert.equal(
    taskTimelineStatus({ date: today, startMinute: 600, minutes: 60, timeZone: null, done: false }, today, base, "UTC"),
    "in_progress",
  );
  // Midnight-spanning session (23:30 UTC for 90 min -> in progress at 00:30 next day)
  const midnightCheck = Date.parse("2026-12-31T00:30:00Z");
  assert.equal(
    taskTimelineStatus({ date: today, startMinute: 1410, minutes: 90, timeZone: "UTC", done: false }, today, midnightCheck),
    "in_progress",
  );
});

test("recommendNextPractice orders W1 before W3, prioritizes overdue/current lesson, and skips archived/done", () => {
  const today = "2026-12-30";
  const archived = new Set(["arch"]);
  const baseItems = [
    { id: "done1", title: "W1 Done", done: true, course_id: "c1", week: 1 },
    { id: "arch1", title: "W1 Archived", done: false, course_id: "arch", week: 1 },
    { id: "w3", title: "W3 Graphs", done: false, course_id: "c1", week: 3 },
    { id: "w1", title: "W1 Arrays", done: false, course_id: "c1", week: 1 },
  ];

  // Unscheduled W1 beats W3
  const r1 = recommendNextPractice(baseItems, { todayDate: today, archivedCourseIds: archived, focusCourseId: "c1" });
  assert.equal(r1?.item.id, "w1");

  // Current lesson beats unscheduled earlier week
  const withLesson = [
    ...baseItems,
    { id: "cur", title: "W2 Linked List", done: false, course_id: "c1", lesson_id: "les2", week: 2 },
  ];
  const r2 = recommendNextPractice(withLesson, {
    todayDate: today,
    currentLessonId: "les2",
    focusCourseId: "c1",
    archivedCourseIds: archived,
  });
  assert.equal(r2?.item.id, "cur");
  assert.equal(r2?.reason, "For current lesson");

  // Overdue beats current lesson
  const withOverdue = [
    ...withLesson,
    { id: "ov", title: "W2 Past", done: false, course_id: "c1", scheduled_date: "2026-12-28", week: 2 },
  ];
  const r3 = recommendNextPractice(withOverdue, {
    todayDate: today,
    currentLessonId: "les2",
    focusCourseId: "c1",
    archivedCourseIds: archived,
  });
  assert.equal(r3?.item.id, "ov");
  assert.equal(r3?.reason, "Overdue practice");
});

test("classifyOverdueTasks and same-day timed checkPrerequisiteOrder", () => {
  const overdue = classifyOverdueTasks(
    [
      { id: "t1", date: "2026-12-28", done: false, startMinute: null },
      { id: "t2", date: "2026-12-28", done: false, startMinute: 540 },
      { id: "routine-abc-2026-12-28", date: "2026-12-28", done: false, startMinute: null },
      { id: "t4", date: "2026-12-28", done: true, startMinute: null },
      { id: "t5", date: "2026-12-30", done: false, startMinute: null },
    ],
    "2026-12-30",
  );
  assert.equal(overdue.all.length, 3);
  assert.equal(overdue.untimed.length, 1);
  assert.equal(overdue.timed.length, 1);
  assert.equal(overdue.routine.length, 1);
  assert.equal(overdue.manual.length, 2);

  // Same-day timed prerequisite violation: prereq 11:30–12:30 after dependent 09:00–10:00
  const err = checkPrerequisiteOrder(
    [
      { title: "B1", course_id: "B", lesson_id: "lB", date: "2026-12-30", minutes: 60, startMinute: 540, kind: "Lesson" },
      { title: "A1", course_id: "A", lesson_id: "lA", date: "2026-12-30", minutes: 60, startMinute: 690, kind: "Lesson" },
    ],
    { B: ["A"] },
  );
  assert.match(err, /same day/i);

  // Valid same-day timed order: prereq ends right when dependent starts (09:00–10:00 -> 10:00–11:00)
  const ok = checkPrerequisiteOrder(
    [
      { title: "A1", course_id: "A", lesson_id: "lA", date: "2026-12-30", minutes: 60, startMinute: 540, kind: "Lesson" },
      { title: "B1", course_id: "B", lesson_id: "lB", date: "2026-12-30", minutes: 60, startMinute: 600, kind: "Lesson" },
    ],
    { B: ["A"] },
  );
  assert.equal(ok, "");

  // Missing external prerequisite surfaced
  const missing = findMissingPrerequisites(
    [{ title: "B1", course_id: "B", lesson_id: "lB", date: "2026-12-30", minutes: 60, kind: "Lesson" }],
    { B: ["EXTERNAL_A"] },
  );
  assert.deepEqual(missing, [{ courseId: "B", missingPrereqId: "EXTERNAL_A" }]);
});
