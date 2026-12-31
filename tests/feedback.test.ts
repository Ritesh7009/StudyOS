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
  appVersion: "3.1.3",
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
          appVersion: "3.1.3",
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
  assert.equal(rr.getBody().code, "PROVIDER_TEMP_ERROR");

  // Rate limit: 5 distinct submissions per 15 min per user
  let seq = 0;
  const okHandlers = createFeedbackHandlers({
    getConfig: () => ENABLED_CONFIG,
    fetchImpl: (async () => new Response(JSON.stringify({ id: `em_${++seq}` }), { status: 200 })) as typeof fetch,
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
  assert.equal(blocked.getBody().code, "RATE_LIMITED");
});

test("feedback retries produce byte-for-byte identical Resend payloads across time and isolate users", async () => {
  const captured: Array<{ headers: Record<string, string>; body: string }> = [];
  let clock = Date.parse("2026-12-30T10:00:00.000Z");
  let callNum = 0;
  const handlers = createFeedbackHandlers({
    getConfig: () => ENABLED_CONFIG,
    now: () => clock,
    fetchImpl: (async (_url: string | URL | Request, init?: RequestInit) => {
      captured.push({
        headers: (init?.headers || {}) as Record<string, string>,
        body: String(init?.body || ""),
      });
      callNum++;
      if (callNum === 1) return new Response(JSON.stringify({ name: "internal_server_error" }), { status: 500 });
      return new Response(JSON.stringify({ id: `email_${callNum}` }), { status: 200 });
    }) as typeof fetch,
  });

  const submittedAt = "2026-12-30T09:59:30.000Z";
  const reqBody = {
    ...(makeReq().body as object),
    allowContact: true,
    includeDiagnostics: true,
    submittedAt,
    diagnostics: {
      deviceCategory: "Desktop",
      browserFamily: "Chrome",
      osFamily: "Linux",
      appVersion: "3.1.3",
      route: "/planner?secret=1",
      submittedAt,
    },
    submissionId: "sub_idem_fixed_01",
  };

  // Attempt 1 fails with 500
  const r1 = makeRes();
  await handlers.submitHandler(makeReq({ body: reqBody }), r1.res, noopNext);
  assert.equal(r1.getStatus(), 502);

  // Advance clock by 2 minutes; retry of identical submission MUST produce identical payload & ref
  clock += 120_000;
  const r2 = makeRes();
  await handlers.submitHandler(makeReq({ body: reqBody }), r2.res, noopNext);
  assert.equal(r2.getStatus(), 200);
  assert.equal(captured[1].body, captured[0].body);
  assert.equal(captured[1].headers["Idempotency-Key"], captured[0].headers["Idempotency-Key"]);
  assert.equal(r2.getBody().ref, r1.getBody().ref);

  // Payload without submittedAt omits volatile timestamps and stays identical across time
  const noTsBody = { ...(makeReq().body as object), submissionId: "sub_idem_notime_02" };
  const n1 = makeRes();
  await handlers.submitHandler(makeReq({ body: noTsBody }), n1.res, noopNext);
  clock += 60_000;
  const n2 = makeRes();
  await handlers.submitHandler(makeReq({ body: noTsBody }), n2.res, noopNext);
  assert.equal(captured[3].body, captured[2].body);
  assert.equal(captured[2].body.includes("Submitted:"), false);

  // Distinct user with same submissionId gets different Idempotency-Key and ref
  const u2 = makeRes();
  await handlers.submitHandler(makeReq({ firebaseUid: "user_2", body: reqBody }), u2.res, noopNext);
  assert.equal(u2.getStatus(), 200);
  assert.notEqual(captured[4].headers["Idempotency-Key"], captured[0].headers["Idempotency-Key"]);
  assert.notEqual(u2.getBody().ref, r1.getBody().ref);

  // Invalid / far-past / mismatched timestamps rejected with 422
  const badTs1 = makeRes();
  await handlers.submitHandler(
    makeReq({ body: { ...noTsBody, submittedAt: "not-a-date" } }),
    badTs1.res,
    noopNext,
  );
  assert.equal(badTs1.getStatus(), 422);

  const badTs2 = makeRes();
  await handlers.submitHandler(
    makeReq({ body: { ...reqBody, submittedAt: "2026-12-30T09:50:00.000Z" } }),
    badTs2.res,
    noopNext,
  );
  assert.equal(badTs2.getStatus(), 422);
});

test("feedback differentiates Resend 409, 401/403, 422, 429, 5xx, empty 200, and hides sensitive logs", async () => {
  const logged: string[] = [];
  const origInfo = console.info;
  const origError = console.error;
  console.info = (...args: unknown[]) => logged.push(args.map(String).join(" "));
  console.error = (...args: unknown[]) => logged.push(args.map(String).join(" "));

  try {
    const cases: Array<{
      name: string;
      response: Response;
      expectedStatus: number;
      expectedCode: string;
    }> = [
      {
        name: "409 concurrent",
        response: new Response(JSON.stringify({ name: "concurrent_idempotent_requests" }), { status: 409 }),
        expectedStatus: 409,
        expectedCode: "IDEMPOTENCY_IN_PROGRESS",
      },
      {
        name: "409 payload conflict",
        response: new Response(JSON.stringify({ name: "invalid_idempotent_request", message: "leak@secret.test" }), { status: 409 }),
        expectedStatus: 409,
        expectedCode: "IDEMPOTENCY_CONFLICT",
      },
      {
        name: "401 invalid key",
        response: new Response(JSON.stringify({ name: "invalid_api_key", message: "re_secret_123" }), { status: 401 }),
        expectedStatus: 502,
        expectedCode: "PROVIDER_AUTH_ERROR",
      },
      {
        name: "403 restricted sender",
        response: new Response(JSON.stringify({ name: "restricted_api_key" }), { status: 403 }),
        expectedStatus: 502,
        expectedCode: "PROVIDER_AUTH_ERROR",
      },
      {
        name: "403 unverified sending domain",
        response: Response.json({ name: "validation_error", message: "Sender domain is not verified" }, {status: 403}),
        expectedStatus: 502,
        expectedCode: "PROVIDER_AUTH_ERROR",
      },
      {
        name: "403 testing domain recipient restriction",
        response: Response.json({ name: "validation_error", message: "Testing only allows the account address" }, {status: 403}),
        expectedStatus: 502,
        expectedCode: "PROVIDER_AUTH_ERROR",
      },
      {
        name: "422 validation error",
        response: new Response(JSON.stringify({ name: "validation_error", message: "bad sender@domain.test" }), { status: 422 }),
        expectedStatus: 502,
        expectedCode: "PROVIDER_VALIDATION_ERROR",
      },
      {
        name: "429 provider rate limit",
        response: new Response(JSON.stringify({ name: "rate_limit_exceeded" }), { status: 429 }),
        expectedStatus: 429,
        expectedCode: "PROVIDER_RATE_LIMITED",
      },
      {
        name: "503 temp error",
        response: new Response(JSON.stringify({ name: "internal_server_error" }), { status: 503 }),
        expectedStatus: 502,
        expectedCode: "PROVIDER_TEMP_ERROR",
      },
      {
        name: "200 empty body",
        response: new Response("{}", { status: 200 }),
        expectedStatus: 502,
        expectedCode: "PROVIDER_INVALID_RESPONSE",
      },
      {
        name: "200 malformed JSON",
        response: new Response("not-json", { status: 200 }),
        expectedStatus: 502,
        expectedCode: "PROVIDER_INVALID_RESPONSE",
      },
    ];

    for (let i = 0; i < cases.length; i++) {
      const tc = cases[i];
      let calls = 0;
      const handlers = createFeedbackHandlers({
        getConfig: () => ENABLED_CONFIG,
        fetchImpl: (async () => {
          calls++;
          return tc.response.clone();
        }) as typeof fetch,
      });
      const r = makeRes();
      await handlers.submitHandler(
        makeReq({
          body: {
            ...(makeReq().body as object),
            title: "Sensitive secret title XYZ",
            description: "Sensitive feedback body ABC123",
            submissionId: `sub_err_case_000${i}`,
          },
        }),
        r.res,
        noopNext,
      );
      assert.equal(r.getStatus(), tc.expectedStatus, tc.name);
      assert.equal(r.getBody().code, tc.expectedCode, tc.name);
      // Never auto-retry conflicting payload with a new key
      assert.equal(calls, 1, `${tc.name} should call provider exactly once`);
      const serializedRes = JSON.stringify(r.getBody());
      assert.equal(serializedRes.includes("re_secret_123"), false);
      assert.equal(serializedRes.includes("leak@secret.test"), false);
      assert.equal(serializedRes.includes("sender@domain.test"), false);
    }

    const joinedLogs = logged.join("\n");
    assert.equal(joinedLogs.includes("Sensitive secret title XYZ"), false);
    assert.equal(joinedLogs.includes("Sensitive feedback body ABC123"), false);
    assert.equal(joinedLogs.includes("learner@example.test"), false);
    assert.equal(joinedLogs.includes("re_test_fake_key_123456"), false);
  } finally {
    console.info = origInfo;
    console.error = origError;
  }
});

test("feedback retries of same submissionId do not exhaust distinct-submission quota, but cap per-ID retries", async () => {
  let failNext = true;
  let seq = 0;
  const handlers = createFeedbackHandlers({
    getConfig: () => ENABLED_CONFIG,
    fetchImpl: (async () => {
      if (failNext) return new Response(JSON.stringify({ name: "internal_server_error" }), { status: 500 });
      return new Response(JSON.stringify({ id: `em_${++seq}` }), { status: 200 });
    }) as typeof fetch,
  });

  // 4 failed/retry attempts of the SAME submissionId count as 1 logical quota slot
  for (let i = 0; i < 4; i++) {
    const r = makeRes();
    await handlers.submitHandler(
      makeReq({ body: { ...(makeReq().body as object), submissionId: "sub_retry_same_01" } }),
      r.res,
      noopNext,
    );
    assert.equal(r.getStatus(), 502);
  }
  // 5th attempt succeeds
  failNext = false;
  const okRetry = makeRes();
  await handlers.submitHandler(
    makeReq({ body: { ...(makeReq().body as object), submissionId: "sub_retry_same_01" } }),
    okRetry.res,
    noopNext,
  );
  assert.equal(okRetry.getStatus(), 200);

  // 6th attempt of the same ID hits per-submission retry ceiling
  const ceiling = makeRes();
  await handlers.submitHandler(
    makeReq({ body: { ...(makeReq().body as object), submissionId: "sub_retry_same_01" } }),
    ceiling.res,
    noopNext,
  );
  assert.equal(ceiling.getStatus(), 429);
  assert.equal(ceiling.getBody().code, "RETRY_LIMIT_REACHED");

  // User still has 4 remaining distinct submission slots out of 5 per 15m
  for (let i = 0; i < 4; i++) {
    const r = makeRes();
    await handlers.submitHandler(
      makeReq({ body: { ...(makeReq().body as object), submissionId: `sub_after_retry_0${i}` } }),
      r.res,
      noopNext,
    );
    assert.equal(r.getStatus(), 200);
  }
  const sixth = makeRes();
  await handlers.submitHandler(
    makeReq({ body: { ...(makeReq().body as object), submissionId: "sub_after_retry_09" } }),
    sixth.res,
    noopNext,
  );
  assert.equal(sixth.getStatus(), 429);
  assert.equal(sixth.getBody().code, "RATE_LIMITED");
});

test("escapeHtml and sanitizeRouteServer neutralize markup and query tokens", () => {
  assert.equal(escapeHtml(`<a href="x">'&'</a>`), `&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;`);
  assert.equal(sanitizeRouteServer("/courses/abc?token=123#hash"), "/courses/abc");
  assert.equal(sanitizeRouteServer("bad\r\nroute"), "/");
});

test("runOverdueRecoveryBatch never falls back to zero usage on failed lookup and never double-counts on tx retry", async () => {
  const { runOverdueRecoveryBatch } = await import("../src/lib/recovery");

  const makeDeps = (opts: {
    prefs?: { daily: number; days: number[]; timezone: string };
    tasks: Record<string, Record<string, unknown>>;
    dateUsage?: Record<string, number | Error>;
    retriesByTask?: Record<string, number>;
    failCommitIds?: Set<string>;
  }) => {
    const writes: Array<{ id: string; date: string | null }> = [];
    const prefs = opts.prefs || { daily: 60, days: [1, 2, 3, 4, 5], timezone: "UTC" };
    return {
      writes,
      deps: {
        userId: "u1",
        parseDate: (s: string) => {
          if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) throw new Error("bad date");
          return s;
        },
        studyToday: () => "2026-12-30",
        runTx: async (
          fn: Parameters<Parameters<typeof runOverdueRecoveryBatch>[2]["runTx"]>[0],
        ) => {
          let pendingWrite: { id: string; date: string | null } | null = null;
          let attempts = 0;
          let currentId = "";
          while (true) {
            attempts++;
            pendingWrite = null;
            const out = await fn({
              loadDateUsage: async (d: string) => {
                const val = opts.dateUsage?.[d];
                if (val instanceof Error) throw val;
                // Like a server query, only include writes committed before this attempt.
                return (val ?? 0) + writes.filter(w => w.date === d)
                  .reduce((sum, w) => sum + Number(opts.tasks[w.id].minutes), 0);
              },
              getPrefs: async () => prefs,
              getTask: async (id) => {
                currentId = id;
                const t = opts.tasks[id];
                return t ? (t as never) : null;
              },
              updateTaskDate: (id, date) => {
                pendingWrite = { id, date };
              },
            });
            const neededRetries = opts.retriesByTask?.[currentId] || 0;
            if (attempts <= neededRetries) continue;
            if (opts.failCommitIds?.has(currentId)) {
              throw new Error("Simulated Firestore write failure");
            }
            if (pendingWrite) {
              const w = pendingWrite as { id: string; date: string | null };
              writes.push(w);
              if (opts.tasks[w.id]) opts.tasks[w.id].date = w.date;
            }
            return out;
          }
        },
      },
    };
  };

  // 1. Failed workload lookup MUST fail retryably and write nothing (never falls back to 0)
  const failLookup = makeDeps({
    dateUsage: { "2026-12-30": new Error("offline") },
    tasks: {
      t1: { ownerId: "u1", date: "2026-12-28", minutes: 30, kind: "Study", done: false, cancelled: false },
    },
  });
  const rFailLookup = await runOverdueRecoveryBatch(
    [{ id: "t1", date: "2026-12-30", expected_date: "2026-12-28", expected_minutes: 30 }],
    "distribute",
    failLookup.deps,
  );
  assert.equal(rFailLookup.recovered.length, 0);
  assert.equal(rFailLookup.failed.length, 1);
  assert.match(rFailLookup.failed[0].reason, /could not verify existing workload/i);
  assert.equal(failLookup.writes.length, 0);

  // 2. Existing workload (270/300) keeps 60 min task unscheduled
  const fullDay = makeDeps({
    prefs: { daily: 300, days: [0, 1, 2, 3, 4, 5, 6], timezone: "UTC" },
    dateUsage: { "2026-12-30": 270 },
    tasks: {
      big: { ownerId: "u1", date: "2026-12-28", minutes: 60, kind: "Study", done: false, cancelled: false },
    },
  });
  const rFull = await runOverdueRecoveryBatch(
    [{ id: "big", date: "2026-12-30", expected_date: "2026-12-28", expected_minutes: 60 }],
    "distribute",
    fullDay.deps,
  );
  assert.equal(rFull.recovered.length, 0);
  assert.equal(rFull.unscheduled.length, 1);
  assert.equal(fullDay.writes.length, 0);

  // 3. Transaction callback retried 3 times MUST NOT double-count committed work
  //    Daily cap 60, two 30 min tasks -> both fit even after t1 retries 3 times!
  const retrySafe = makeDeps({
    prefs: { daily: 60, days: [0, 1, 2, 3, 4, 5, 6], timezone: "UTC" },
    dateUsage: { "2026-12-30": 0 },
    retriesByTask: { t1: 3 },
    tasks: {
      t1: { ownerId: "u1", date: "2026-12-28", minutes: 30, kind: "Study", done: false, cancelled: false },
      t2: { ownerId: "u1", date: "2026-12-28", minutes: 30, kind: "Study", done: false, cancelled: false },
      t3: { ownerId: "u1", date: "2026-12-28", minutes: 30, kind: "Study", done: false, cancelled: false },
    },
  });
  const rRetry = await runOverdueRecoveryBatch(
    [
      { id: "t1", date: "2026-12-30", expected_date: "2026-12-28", expected_minutes: 30 },
      { id: "t2", date: "2026-12-30", expected_date: "2026-12-28", expected_minutes: 30 },
      { id: "t3", date: "2026-12-30", expected_date: "2026-12-28", expected_minutes: 30 },
    ],
    "distribute",
    retrySafe.deps,
  );
  assert.deepEqual(rRetry.recovered, ["t1", "t2"]);
  assert.equal(rRetry.unscheduled.length, 1);
  assert.equal(rRetry.unscheduled[0].id, "t3");

  // 4. Failed commit MUST NOT consume capacity for next task
  const failedWrite = makeDeps({
    prefs: { daily: 30, days: [0, 1, 2, 3, 4, 5, 6], timezone: "UTC" },
    dateUsage: { "2026-12-30": 0 },
    failCommitIds: new Set(["t1"]),
    tasks: {
      t1: { ownerId: "u1", date: "2026-12-28", minutes: 30, kind: "Study", done: false, cancelled: false },
      t2: { ownerId: "u1", date: "2026-12-28", minutes: 30, kind: "Study", done: false, cancelled: false },
    },
  });
  const rFailedWrite = await runOverdueRecoveryBatch(
    [
      { id: "t1", date: "2026-12-30", expected_date: "2026-12-28", expected_minutes: 30 },
      { id: "t2", date: "2026-12-30", expected_date: "2026-12-28", expected_minutes: 30 },
    ],
    "distribute",
    failedWrite.deps,
  );
  assert.deepEqual(rFailedWrite.failed.map((f) => f.id), ["t1"]);
  assert.deepEqual(rFailedWrite.recovered, ["t2"]);

  // 5. Disabled weekday, oversized task, stale/changed/completed/deleted/timed/routine tasks
  //    2026-12-30 is Wednesday (weekday 3) -> disable weekday 3
  const mixed = makeDeps({
    prefs: { daily: 60, days: [1, 2, 4, 5], timezone: "UTC" },
    dateUsage: { "2026-12-30": 0, "2026-12-31": 0 },
    tasks: {
      offDay: { ownerId: "u1", date: "2026-12-28", minutes: 30, kind: "Study", done: false, cancelled: false },
      oversized: { ownerId: "u1", date: "2026-12-28", minutes: 90, kind: "Study", done: false, cancelled: false },
      doneTask: { ownerId: "u1", date: "2026-12-28", minutes: 20, kind: "Study", done: true, cancelled: false },
      timedNow: { ownerId: "u1", date: "2026-12-28", minutes: 20, kind: "Study", done: false, startMinute: 540 },
      durChanged: { ownerId: "u1", date: "2026-12-28", minutes: 45, kind: "Study", done: false },
      allocChanged: { ownerId: "u1", date: "2026-12-28", minutes: 20, kind: "Study", done: false, allocations: [{ lesson_id: "a" }] },
      tsChanged: { ownerId: "u1", date: "2026-12-28", minutes: 20, kind: "Study", done: false, updatedAt: "2026-12-30T08:00:00Z" },
      okTask: { ownerId: "u1", date: "2026-12-28", minutes: 20, kind: "Study", done: false, updatedAt: "2026-12-29T08:00:00Z" },
    },
  });
  const rMixed = await runOverdueRecoveryBatch(
    [
      { id: "offDay", date: "2026-12-30", expected_date: "2026-12-28", expected_minutes: 30 },
      { id: "oversized", date: "2026-12-31", expected_date: "2026-12-28", expected_minutes: 90 },
      { id: "doneTask", date: "2026-12-31", expected_date: "2026-12-28", expected_minutes: 20 },
      { id: "deletedTask", date: "2026-12-31", expected_date: "2026-12-28", expected_minutes: 20 },
      { id: "routine-abc-2026-12-28", date: "2026-12-31", expected_date: "2026-12-28", expected_minutes: 20 },
      { id: "timedNow", date: "2026-12-31", expected_date: "2026-12-28", expected_minutes: 20 },
      { id: "durChanged", date: "2026-12-31", expected_date: "2026-12-28", expected_minutes: 30 },
      { id: "allocChanged", date: "2026-12-31", expected_date: "2026-12-28", expected_minutes: 20, expected_allocations_count: 0 },
      { id: "tsChanged", date: "2026-12-31", expected_date: "2026-12-28", expected_minutes: 20, expected_updated_at: "2026-12-29T08:00:00Z" },
      { id: "okTask", date: "2026-12-31", expected_date: "2026-12-28", expected_minutes: 20, expected_updated_at: "2026-12-29T08:00:00Z" },
      { id: "okTask", date: "2026-12-31", expected_date: "2026-12-28", expected_minutes: 20 },
    ],
    "distribute",
    mixed.deps,
  );
  assert.deepEqual(rMixed.recovered, ["okTask"]);
  assert.deepEqual(rMixed.unscheduled.map((u) => u.id), ["offDay", "oversized"]);
  assert.deepEqual(rMixed.skipped.map((s) => s.id), ["doneTask", "deletedTask", "routine-abc-2026-12-28", "okTask"]);
  assert.deepEqual(rMixed.changed.map((c) => c.id), ["timedNow", "durChanged", "allocChanged", "tsChanged"]);
  assert.equal(rMixed.failed.length, 0);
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

test("recovery rechecks target usage on retry and the study date before commit", async () => {
  const { runOverdueRecoveryBatch } = await import("../src/lib/recovery");
  for (const rollover of [true, false]) {
    let reads = 0;
    const result = await runOverdueRecoveryBatch([{ id: "a", date: "2027-01-01" }], "distribute", {
      userId: "u", parseDate: d => d,
      studyToday: zone => {
        assert.equal(zone, "Asia/Kolkata");
        return rollover && reads ? "2027-01-02" : "2027-01-01";
      },
      runTx: async fn => {
        const tx = {
          loadDateUsage: async () => reads++ ? 60 : 0,
          getPrefs: async () => ({ daily: 60, days: [5], timezone: "Asia/Kolkata" }),
          getTask: async () => ({ date: "2026-12-29", minutes: 30 }),
          updateTaskDate: () => assert.ok(!rollover && reads === 1),
        };
        const first = await fn(tx);
        if (rollover) return first;
        assert.equal(first.status, "recovered");
        return fn(tx);
      },
    });
    assert.equal(result.recovered.length, 0);
    assert.equal((rollover ? result.changed : result.unscheduled).length, 1);
  }
});

test("simultaneous feedback retries reuse the provider key and recover from in-progress responses", async () => {
  const keys = new Set<string>();
  const bodies = new Set<string>();
  let calls = 0;
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  const handlers = createFeedbackHandlers({
    getConfig: () => ENABLED_CONFIG,
    fetchImpl: async (_url, init) => {
      keys.add(new Headers(init?.headers).get("Idempotency-Key")!);
      bodies.add(String(init?.body));
      const n = ++calls;
      if (n === 1) await gate;
      if (n === 2) {
        release();
        return Response.json({name:"concurrent_idempotent_requests"}, { status: 409 });
      }
      return Response.json({id:"same-email"});
    },
  });
  const send = async () => {
    const result = makeRes();
    await handlers.submitHandler(makeReq(), result.res, noopNext);
    return result;
  };
  const [a,b] = await Promise.all([send(), send()]);
  assert.deepEqual([a.getStatus(), b.getStatus()], [200,409]);
  const retry = await send();
  assert.equal(retry.getStatus(), 200);
  assert.equal(retry.getBody().ref, a.getBody().ref);
  assert.equal(keys.size, 1);
  assert.equal(bodies.size, 1);
});
