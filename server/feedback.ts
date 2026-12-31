import pkg from "../package.json" with { type: "json" };
import crypto from "node:crypto";
import type { NextFunction, Request, Response, Router } from "express";

export const FEEDBACK_CATEGORIES = [
  "Bug report",
  "Feature request",
  "Design or usability",
  "Performance",
  "Course import",
  "Planner and scheduling",
  "Learning experience",
  "General feedback",
  "Other",
] as const;

export const FEEDBACK_PRIORITIES = [
  "Low",
  "Medium",
  "High",
  "Blocking my work",
] as const;

export const FEEDBACK_FEATURE_AREAS = [
  "Dashboard",
  "Courses & library",
  "Course import",
  "Course builder",
  "Learning player",
  "Planner & routines",
  "Practice & mistakes",
  "Notes",
  "Flashcards & revision",
  "Analytics",
  "Quick Study",
  "Settings & account",
  "Interactive demo",
  "Landing page",
  "Other",
] as const;

const ALLOWED_KEYS = new Set([
  "category",
  "title",
  "description",
  "priority",
  "expectedBehavior",
  "stepsToReproduce",
  "featureArea",
  "route",
  "allowContact",
  "includeDiagnostics",
  "diagnostics",
  "submissionId",
  "submittedAt",
]);

const ALLOWED_DIAG_KEYS = new Set([
  "deviceCategory",
  "browserFamily",
  "osFamily",
  "appVersion",
  "route",
  "submittedAt",
]);

const EMAIL_RE = /^[a-zA-Z0-9._+-]+@[a-zA-Z0-9.-]+\.[A-Za-z]{2,}$/;
const HEADER_CONTROL_RE = /[\r\n\0]/;
const SUBMISSION_ID_RE = /^[a-zA-Z0-9_-]{8,80}$/;
const ISO_UTC_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/;

const MAX_BODY_BYTES = 32_768;
const WINDOW_15M_MS = 15 * 60_000;
const WINDOW_24H_MS = 24 * 60 * 60_000;
const LIMIT_USER_15M = 5;
const LIMIT_USER_24H = 20;
const LIMIT_IP_15M = 30;
const MAX_SUBMISSION_ATTEMPTS = 5;
const MAX_RATE_BUCKETS = 5_000;
const SUBMITTED_AT_MAX_PAST_MS = 7 * WINDOW_24H_MS;
const SUBMITTED_AT_MAX_FUTURE_MS = 5 * 60_000;

export type AuthedFeedbackRequest = Request & {
  firebaseUid?: string;
  firebaseEmail?: string;
  emailVerified?: boolean;
};

export type FeedbackConfig = {
  enabled: boolean;
  apiKey: string;
  toEmail: string;
  fromEmail: string;
  appVersion: string;
};

export function readFeedbackConfig(env: NodeJS.ProcessEnv = process.env): FeedbackConfig {
  const enabledFlag = String(env.FEEDBACK_ENABLED || "").trim().toLowerCase() === "true";
  const apiKey = String(env.RESEND_API_KEY || "").trim();
  const toEmail = String(env.FEEDBACK_TO_EMAIL || "").trim();
  const fromEmail = String(env.FEEDBACK_FROM_EMAIL || "").trim();
  const appVersion = pkg.version;
  return {
    enabled: enabledFlag,
    apiKey,
    toEmail,
    fromEmail,
    appVersion,
  };
}

function isValidFromIdentity(value: string): boolean {
  if (!value || HEADER_CONTROL_RE.test(value) || value.length > 200) return false;
  if (EMAIL_RE.test(value)) return true;
  const named = /^[^<>]{1,80}<([^<>]+)>$/.exec(value);
  return Boolean(named && EMAIL_RE.test(named[1].trim()));
}

export function isFeedbackConfigured(cfg: FeedbackConfig): boolean {
  return Boolean(
    cfg.enabled &&
      cfg.apiKey &&
      !HEADER_CONTROL_RE.test(cfg.apiKey) &&
      EMAIL_RE.test(cfg.toEmail) &&
      !HEADER_CONTROL_RE.test(cfg.toEmail) &&
      isValidFromIdentity(cfg.fromEmail),
  );
}

export function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function sanitizeRouteServer(raw: unknown): string {
  if (typeof raw !== "string") return "/";
  const trimmed = raw.trim();
  if (!trimmed || HEADER_CONTROL_RE.test(trimmed)) return "/";
  const withoutHash = trimmed.split("#")[0];
  const withoutQuery = withoutHash.split("?")[0];
  const safe = withoutQuery.startsWith("/") ? withoutQuery : "/" + withoutQuery;
  return safe.replace(/[^\w\-/]/g, "").slice(0, 120) || "/";
}

function stripHeaderLine(raw: string, maxLen: number): string {
  return raw.replace(/[\r\n\0\t]+/g, " ").replace(/\s+/g, " ").trim().slice(0, maxLen);
}

export type ValidatedFeedbackPayload = {
  category: (typeof FEEDBACK_CATEGORIES)[number];
  title: string;
  description: string;
  priority: (typeof FEEDBACK_PRIORITIES)[number];
  expectedBehavior: string;
  stepsToReproduce: string;
  featureArea: (typeof FEEDBACK_FEATURE_AREAS)[number];
  route: string;
  allowContact: boolean;
  includeDiagnostics: boolean;
  diagnostics: {
    deviceCategory: string;
    browserFamily: string;
    osFamily: string;
    appVersion: string;
    route: string;
    submittedAt?: string;
  } | null;
  submissionId: string;
  submittedAt?: string;
};

function parseValidatedSubmittedAt(raw: unknown, nowMs: number): string | null | "invalid" {
  if (raw === undefined || raw === null || raw === "") return null;
  if (typeof raw !== "string" || !ISO_UTC_RE.test(raw)) return "invalid";
  const parsed = Date.parse(raw);
  if (!Number.isFinite(parsed)) return "invalid";
  if (nowMs - parsed > SUBMITTED_AT_MAX_PAST_MS || parsed - nowMs > SUBMITTED_AT_MAX_FUTURE_MS) {
    return "invalid";
  }
  return new Date(parsed).toISOString();
}

export function validateFeedbackBody(
  body: unknown,
  defaultVersion = pkg.version,
  nowMs = Date.now(),
): { ok: true; data: ValidatedFeedbackPayload } | { ok: false; message: string } {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { ok: false, message: "Invalid feedback payload." };
  }
  const raw = body as Record<string, unknown>;
  for (const key of Object.keys(raw)) {
    if (!ALLOWED_KEYS.has(key)) {
      return { ok: false, message: "Unexpected field in feedback request." };
    }
  }

  const category = String(raw.category || "").trim();
  if (!(FEEDBACK_CATEGORIES as readonly string[]).includes(category)) {
    return { ok: false, message: "Select a valid feedback category." };
  }

  const rawPriority = raw.priority ? String(raw.priority).trim() : "Medium";
  if (!(FEEDBACK_PRIORITIES as readonly string[]).includes(rawPriority)) {
    return { ok: false, message: "Select a valid priority level." };
  }

  const rawArea = raw.featureArea ? String(raw.featureArea).trim() : "Other";
  if (!(FEEDBACK_FEATURE_AREAS as readonly string[]).includes(rawArea)) {
    return { ok: false, message: "Select a valid page or feature area." };
  }

  if (typeof raw.title !== "string" || HEADER_CONTROL_RE.test(raw.title)) {
    return { ok: false, message: "Enter a valid single-line title." };
  }
  const title = raw.title.trim();
  if (title.length < 3 || title.length > 120) {
    return { ok: false, message: "Title must be between 3 and 120 characters." };
  }

  if (typeof raw.description !== "string" || raw.description.includes("\0")) {
    return { ok: false, message: "Enter a valid description." };
  }
  const description = raw.description.trim();
  if (description.length < 10 || description.length > 4000) {
    return { ok: false, message: "Description must be between 10 and 4,000 characters." };
  }

  const expectedBehavior =
    typeof raw.expectedBehavior === "string" && !raw.expectedBehavior.includes("\0")
      ? raw.expectedBehavior.trim()
      : "";
  if (expectedBehavior.length > 1500) {
    return { ok: false, message: "Expected behaviour must be 1,500 characters or fewer." };
  }

  const stepsToReproduce =
    typeof raw.stepsToReproduce === "string" && !raw.stepsToReproduce.includes("\0")
      ? raw.stepsToReproduce.trim()
      : "";
  if (stepsToReproduce.length > 2000) {
    return { ok: false, message: "Steps to reproduce must be 2,000 characters or fewer." };
  }

  const rawRoute = raw.route === undefined ? "/" : raw.route;
  if (typeof rawRoute !== "string" || HEADER_CONTROL_RE.test(rawRoute)) {
    return { ok: false, message: "Invalid route path." };
  }
  const route = sanitizeRouteServer(rawRoute);

  if (typeof raw.allowContact !== "undefined" && typeof raw.allowContact !== "boolean") {
    return { ok: false, message: "Invalid contact permission flag." };
  }
  if (
    typeof raw.includeDiagnostics !== "undefined" &&
    typeof raw.includeDiagnostics !== "boolean"
  ) {
    return { ok: false, message: "Invalid diagnostic sharing flag." };
  }
  const allowContact = raw.allowContact === true;
  const includeDiagnostics = raw.includeDiagnostics === true;

  if (typeof raw.submissionId !== "string" || !SUBMISSION_ID_RE.test(raw.submissionId)) {
    return { ok: false, message: "Invalid submission identifier." };
  }

  const topSubmittedAt = parseValidatedSubmittedAt(raw.submittedAt, nowMs);
  if (topSubmittedAt === "invalid") {
    return { ok: false, message: "Invalid submission timestamp." };
  }

  let diagnostics: ValidatedFeedbackPayload["diagnostics"] = null;
  let diagSubmittedAt: string | null = null;
  if (includeDiagnostics) {
    if (!raw.diagnostics || typeof raw.diagnostics !== "object" || Array.isArray(raw.diagnostics)) {
      return { ok: false, message: "Invalid diagnostic metadata." };
    }
    const d = raw.diagnostics as Record<string, unknown>;
    for (const k of Object.keys(d)) {
      if (!ALLOWED_DIAG_KEYS.has(k)) {
        return { ok: false, message: "Unexpected field in diagnostic metadata." };
      }
    }
    const parsedDiagTime = parseValidatedSubmittedAt(d.submittedAt, nowMs);
    if (parsedDiagTime === "invalid") {
      return { ok: false, message: "Invalid diagnostic timestamp." };
    }
    diagSubmittedAt = parsedDiagTime;
    if (topSubmittedAt && diagSubmittedAt && topSubmittedAt !== diagSubmittedAt) {
      return { ok: false, message: "Diagnostic timestamp does not match submission timestamp." };
    }
    const resolvedDiagTime = topSubmittedAt ?? diagSubmittedAt ?? undefined;
    const cleanField = (val: unknown, max: number, fallback: string) => {
      if (typeof val !== "string" || HEADER_CONTROL_RE.test(val)) return fallback;
      const trimmed = val.trim();
      return trimmed ? trimmed.slice(0, max) : fallback;
    };
    diagnostics = {
      deviceCategory: cleanField(d.deviceCategory, 40, "Unknown"),
      browserFamily: cleanField(d.browserFamily, 40, "Unknown"),
      osFamily: cleanField(d.osFamily, 40, "Unknown"),
      appVersion: cleanField(d.appVersion, 32, defaultVersion),
      route: sanitizeRouteServer(d.route ?? route),
      ...(resolvedDiagTime ? { submittedAt: resolvedDiagTime } : {}),
    };
  }

  const stableSubmittedAt = topSubmittedAt ?? diagSubmittedAt ?? undefined;

  return {
    ok: true,
    data: {
      category: category as ValidatedFeedbackPayload["category"],
      title,
      description,
      priority: rawPriority as ValidatedFeedbackPayload["priority"],
      expectedBehavior,
      stepsToReproduce,
      featureArea: rawArea as ValidatedFeedbackPayload["featureArea"],
      route,
      allowContact,
      includeDiagnostics,
      diagnostics,
      submissionId: raw.submissionId,
      ...(stableSubmittedAt ? { submittedAt: stableSubmittedAt } : {}),
    },
  };
}

export function deriveFeedbackRef(uid: string, submissionId: string): string {
  return crypto
    .createHash("sha256")
    .update(`currio-ref:${uid}:${submissionId}`)
    .digest("hex")
    .slice(0, 8)
    .toUpperCase();
}

export function buildFeedbackEmail(opts: {
  payload: ValidatedFeedbackPayload;
  refId: string;
  appVersion: string;
  replyToEmail?: string | null;
}) {
  const { payload, refId, appVersion, replyToEmail } = opts;
  // Never inject new Date().toISOString() here: retries of the same submission must
  // produce byte-for-byte identical Resend payloads for idempotency safety.
  const submittedAt = payload.submittedAt || payload.diagnostics?.submittedAt || "";
  const shortCategory = payload.category === "Bug report" ? "Bug" : payload.category;
  const subject = stripHeaderLine(
    `[Currio Beta] [${shortCategory}] ${payload.title}`,
    160,
  );

  const metaRows: Array<[string, string]> = [
    ["Category", payload.category],
    ["Priority", payload.priority],
    ["Affected feature", payload.featureArea],
    ["Route", payload.route],
  ];
  if (submittedAt) {
    metaRows.push(["Submitted", submittedAt]);
  }
  metaRows.push(["App version", appVersion], ["Reference ID", refId]);
  if (replyToEmail) {
    metaRows.push(["Reply-To (consented)", replyToEmail]);
  }

  const textLines: string[] = [
    "Currio Beta Feedback",
    "====================",
    "",
    ...metaRows.map(([k, v]) => `${k}: ${v}`),
    "",
    `Title: ${payload.title}`,
    "",
    "Description:",
    payload.description,
  ];
  if (payload.expectedBehavior) {
    textLines.push("", "Expected behaviour:", payload.expectedBehavior);
  }
  if (payload.stepsToReproduce) {
    textLines.push("", "Steps to reproduce:", payload.stepsToReproduce);
  }
  if (payload.diagnostics) {
    textLines.push(
      "",
      "Diagnostic information (consented):",
      `- Device category: ${payload.diagnostics.deviceCategory}`,
      `- Browser family: ${payload.diagnostics.browserFamily}`,
      `- OS family: ${payload.diagnostics.osFamily}`,
      `- App version: ${payload.diagnostics.appVersion}`,
      `- Route: ${payload.diagnostics.route}`,
    );
  }

  const htmlMetaRows = metaRows
    .map(
      ([label, val]) =>
        `<tr><td style="padding:6px 12px 6px 0;color:#62666d;font-size:13px;vertical-align:top;white-space:nowrap;">${escapeHtml(
          label,
        )}</td><td style="padding:6px 0;color:#191a1c;font-size:13px;font-weight:500;">${escapeHtml(
          val,
        )}</td></tr>`,
    )
    .join("");

  const sectionBlock = (heading: string, content: string) => `
    <div style="margin-top:20px;">
      <h2 style="margin:0 0 6px;font-size:13px;text-transform:uppercase;letter-spacing:0.06em;color:#62666d;font-weight:600;">${escapeHtml(
        heading,
      )}</h2>
      <div style="margin:0;padding:12px 14px;border:1px solid #e2e3de;border-radius:8px;background:#f8f8f5;color:#191a1c;font-size:14px;line-height:1.55;white-space:pre-wrap;word-break:break-word;">${escapeHtml(
        content,
      )}</div>
    </div>`;

  const html = `<!doctype html>
<html lang="en">
  <body style="margin:0;padding:24px 12px;background:#f0f1ed;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#191a1c;">
    <div style="max-width:600px;margin:0 auto;background:#ffffff;border:1px solid #e2e3de;border-radius:12px;overflow:hidden;">
      <div style="padding:18px 24px;border-bottom:1px solid #e2e3de;background:#101113;color:#f3f3f0;">
        <div style="font-size:11px;letter-spacing:0.08em;text-transform:uppercase;opacity:0.72;">Currio Beta Feedback</div>
        <h1 style="margin:6px 0 0;font-size:19px;font-weight:600;line-height:1.3;">${escapeHtml(
          payload.title,
        )}</h1>
      </div>
      <div style="padding:20px 24px;">
        <table style="border-collapse:collapse;width:100%;">${htmlMetaRows}</table>
        ${sectionBlock("Description", payload.description)}
        ${payload.expectedBehavior ? sectionBlock("Expected behaviour", payload.expectedBehavior) : ""}
        ${payload.stepsToReproduce ? sectionBlock("Steps to reproduce", payload.stepsToReproduce) : ""}
        ${
          payload.diagnostics
            ? sectionBlock(
                "Diagnostics (user opted in)",
                [
                  `Device: ${payload.diagnostics.deviceCategory}`,
                  `Browser: ${payload.diagnostics.browserFamily}`,
                  `OS: ${payload.diagnostics.osFamily}`,
                  `Version: ${payload.diagnostics.appVersion}`,
                  `Route: ${payload.diagnostics.route}`,
                ].join("\n"),
              )
            : ""
        }
      </div>
      <div style="padding:14px 24px;border-top:1px solid #e2e3de;background:#f8f8f5;font-size:12px;color:#62666d;">
        Sent from Currio direct feedback endpoint. Reference ID: ${escapeHtml(refId)}.
      </div>
    </div>
  </body>
</html>`;

  return {
    subject,
    text: textLines.join("\n"),
    html,
  };
}

class BoundedSlidingLimiter {
  private buckets = new Map<string, number[]>();

  private prune(now: number, maxWindowMs: number) {
    for (const [key, list] of this.buckets) {
      const fresh = list.filter((t) => now - t < maxWindowMs);
      if (!fresh.length) this.buckets.delete(key);
      else if (fresh.length !== list.length) this.buckets.set(key, fresh);
    }
  }

  allow(key: string, limit: number, windowMs: number, now = Date.now()): boolean {
    const fresh = (this.buckets.get(key) || []).filter((t) => now - t < windowMs);
    if (fresh.length >= limit) {
      this.buckets.set(key, fresh);
      return false;
    }
    if (!this.buckets.has(key) && this.buckets.size >= MAX_RATE_BUCKETS) {
      this.prune(now, WINDOW_24H_MS);
      if (this.buckets.size >= MAX_RATE_BUCKETS) {
        const oldest = this.buckets.keys().next().value;
        if (oldest !== undefined) this.buckets.delete(oldest);
      }
    }
    fresh.push(now);
    this.buckets.set(key, fresh);
    return true;
  }

  count(key: string, windowMs: number, now = Date.now()): number {
    return (this.buckets.get(key) || []).filter((t) => now - t < windowMs).length;
  }
}

class BoundedSubmissionTracker {
  private entries = new Map<string, { firstSeen: number; attempts: number }>();

  private prune(now: number) {
    for (const [key, entry] of this.entries) {
      if (now - entry.firstSeen >= WINDOW_15M_MS) {
        this.entries.delete(key);
      }
    }
  }

  checkAndRecord(key: string, now = Date.now()): "first" | "retry" | "limit_exceeded" {
    const existing = this.entries.get(key);
    if (existing && now - existing.firstSeen < WINDOW_15M_MS) {
      if (existing.attempts >= MAX_SUBMISSION_ATTEMPTS) {
        return "limit_exceeded";
      }
      existing.attempts += 1;
      return "retry";
    }
    if (existing) this.entries.delete(key);
    if (this.entries.size >= MAX_RATE_BUCKETS) {
      this.prune(now);
      if (this.entries.size >= MAX_RATE_BUCKETS) {
        const oldest = this.entries.keys().next().value;
        if (oldest !== undefined) this.entries.delete(oldest);
      }
    }
    this.entries.set(key, { firstSeen: now, attempts: 1 });
    return "first";
  }

  hasActive(key: string, now = Date.now()): boolean {
    const existing = this.entries.get(key);
    return Boolean(existing && now - existing.firstSeen < WINDOW_15M_MS);
  }

  rollback(key: string) {
    this.entries.delete(key);
  }
}

export type FeedbackRouteDeps = {
  getConfig?: () => FeedbackConfig;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  now?: () => number;
};

async function readProviderJson(res: globalThis.Response): Promise<Record<string, unknown> | null> {
  try {
    const parsed = (await res.json()) as unknown;
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
    return null;
  } catch {
    return null;
  }
}

const SAFE_PROVIDER_ERROR_NAMES = new Set([
  "concurrent_idempotent_requests",
  "invalid_idempotent_request",
  "validation_error",
  "missing_required_field",
  "invalid_api_key",
  "restricted_api_key",
  "rate_limit_exceeded",
  "daily_quota_exceeded",
  "not_found",
  "application_error",
  "internal_server_error",
]);

function safeProviderErrorTag(data: Record<string, unknown> | null): string {
  const candidate = String(data?.name || data?.code || "").trim().toLowerCase();
  return SAFE_PROVIDER_ERROR_NAMES.has(candidate) ? candidate : "unknown";
}

export function createFeedbackHandlers(deps: FeedbackRouteDeps = {}) {
  const getConfig = deps.getConfig || readFeedbackConfig;
  const fetchImpl = deps.fetchImpl || fetch;
  const timeoutMs = deps.timeoutMs ?? 10_000;
  const nowFn = deps.now || Date.now;
  const limiter = new BoundedSlidingLimiter();
  const submissions = new BoundedSubmissionTracker();

  function statusHandler(_req: Request, res: Response) {
    const cfg = getConfig();
    const configured = isFeedbackConfigured(cfg);
    res.setHeader("Cache-Control", "no-store");
    res.json({
      enabled: cfg.enabled && configured,
      configured,
    });
  }

  async function submitHandler(
    req: AuthedFeedbackRequest,
    res: Response,
    _next: NextFunction,
  ) {
    // Separate per-request ID strictly for server-side structured logs (never sent to Resend).
    const logReqId = crypto.randomUUID().slice(0, 8).toUpperCase();
    res.setHeader("Cache-Control", "no-store");

    const cfg = getConfig();
    if (!cfg.enabled || !isFeedbackConfigured(cfg)) {
      res.status(503).json({
        detail: "Direct email feedback is currently unavailable in this environment.",
        code: "FEEDBACK_UNAVAILABLE",
        ref: logReqId,
      });
      return;
    }

    const uid = req.firebaseUid;
    if (!uid) {
      res.status(401).json({ detail: "Sign in to send feedback.", ref: logReqId });
      return;
    }
    if (!req.emailVerified) {
      res.status(403).json({
        detail: "Verify your email address before sending feedback.",
        code: "EMAIL_NOT_VERIFIED",
        ref: logReqId,
      });
      return;
    }

    const contentLength = Number(req.headers["content-length"] || 0);
    if (Number.isFinite(contentLength) && contentLength > MAX_BODY_BYTES) {
      res.status(413).json({ detail: "Feedback payload is too large.", ref: logReqId });
      return;
    }
    const serializedSize = Buffer.byteLength(JSON.stringify(req.body || {}), "utf8");
    if (serializedSize > MAX_BODY_BYTES) {
      res.status(413).json({ detail: "Feedback payload is too large.", ref: logReqId });
      return;
    }

    const nowMs = nowFn();
    const validated = validateFeedbackBody(req.body, cfg.appVersion, nowMs);
    if (!validated.ok) {
      res.status(422).json({ detail: validated.message, ref: logReqId });
      return;
    }

    const payload = validated.data;
    const refId = deriveFeedbackRef(uid, payload.submissionId);
    const submissionKey = `${uid}:${payload.submissionId}`;

    // Note: in-memory limiter and retry tracker protect a single server instance without
    // storing feedback bodies. Legitimate retries of the same (uid, submissionId) do not
    // consume additional daily/15m slots, while a per-ID ceiling prevents unbounded retries.
    const ipKey = `fb:ip:${req.ip || "unknown"}`;
    const user15Key = `fb:u15:${uid}`;
    const user24Key = `fb:u24:${uid}`;

    const isExistingSubmission = submissions.hasActive(submissionKey, nowMs);
    if (!isExistingSubmission) {
      if (
        limiter.count(user15Key, WINDOW_15M_MS, nowMs) >= LIMIT_USER_15M ||
        limiter.count(user24Key, WINDOW_24H_MS, nowMs) >= LIMIT_USER_24H ||
        limiter.count(ipKey, WINDOW_15M_MS, nowMs) >= LIMIT_IP_15M
      ) {
        res.status(429).json({
          detail: "You have sent several reports recently. Please wait before sending another.",
          code: "RATE_LIMITED",
          ref: refId,
        });
        return;
      }
      const tracked = submissions.checkAndRecord(submissionKey, nowMs);
      if (tracked === "first") {
        limiter.allow(user15Key, LIMIT_USER_15M, WINDOW_15M_MS, nowMs);
        limiter.allow(user24Key, LIMIT_USER_24H, WINDOW_24H_MS, nowMs);
        limiter.allow(ipKey, LIMIT_IP_15M, WINDOW_15M_MS, nowMs);
      }
    } else {
      const retryState = submissions.checkAndRecord(submissionKey, nowMs);
      if (retryState === "limit_exceeded") {
        res.status(429).json({
          detail: "Too many retry attempts for this feedback report. Please wait a few minutes.",
          code: "RETRY_LIMIT_REACHED",
          ref: refId,
        });
        return;
      }
    }

    const verifiedReplyTo =
      payload.allowContact &&
      req.firebaseEmail &&
      EMAIL_RE.test(req.firebaseEmail) &&
      !HEADER_CONTROL_RE.test(req.firebaseEmail)
        ? req.firebaseEmail
        : null;

    const email = buildFeedbackEmail({
      payload,
      refId,
      appVersion: cfg.appVersion,
      replyToEmail: verifiedReplyTo,
    });

    const idempotencyKey = crypto
      .createHash("sha256")
      .update(`currio-feedback:${uid}:${payload.submissionId}`)
      .digest("hex");

    const resendBody: Record<string, unknown> = {
      from: cfg.fromEmail,
      to: [cfg.toEmail],
      subject: email.subject,
      html: email.html,
      text: email.text,
    };
    if (verifiedReplyTo) {
      resendBody.reply_to = verifiedReplyTo;
    }

    try {
      const providerRes = await fetchImpl("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${cfg.apiKey}`,
          "Content-Type": "application/json",
          "Idempotency-Key": idempotencyKey,
        },
        body: JSON.stringify(resendBody),
        signal: AbortSignal.timeout(timeoutMs),
      });

      const providerData = await readProviderJson(providerRes);

      if (!providerRes.ok) {
        const providerTag = safeProviderErrorTag(providerData);

        if (providerRes.status === 409) {
          const isConcurrent = providerTag === "concurrent_idempotent_requests";
          console.error(
            JSON.stringify({
              event: isConcurrent ? "feedback_provider_idempotency_in_progress" : "feedback_provider_idempotency_conflict",
              reqId: logReqId,
              ref: refId,
              category: payload.category,
              status: 409,
              providerCode: providerTag,
            }),
          );
          res.status(409).json({
            detail: isConcurrent
              ? "This feedback report is already being processed. Please wait a moment before retrying."
              : "This submission conflicts with a previous attempt. Edit your feedback or wait before sending a new report.",
            code: isConcurrent ? "IDEMPOTENCY_IN_PROGRESS" : "IDEMPOTENCY_CONFLICT",
            ref: refId,
          });
          return;
        }

        if (providerRes.status === 401 || providerRes.status === 403) {
          console.error(
            JSON.stringify({
              event: "feedback_provider_auth_error",
              reqId: logReqId,
              ref: refId,
              category: payload.category,
              status: providerRes.status,
              providerCode: providerTag,
            }),
          );
          res.status(502).json({
            detail: "Feedback delivery is temporarily unavailable due to a service configuration issue. Please try again later.",
            code: "PROVIDER_AUTH_ERROR",
            ref: refId,
          });
          return;
        }

        if (providerRes.status === 400 || providerRes.status === 422) {
          console.error(
            JSON.stringify({
              event: "feedback_provider_validation_error",
              reqId: logReqId,
              ref: refId,
              category: payload.category,
              status: providerRes.status,
              providerCode: providerTag,
            }),
          );
          res.status(502).json({
            detail: "We could not send your feedback right now. Please try again shortly.",
            code: "PROVIDER_VALIDATION_ERROR",
            ref: refId,
          });
          return;
        }

        if (providerRes.status === 429) {
          console.error(
            JSON.stringify({
              event: "feedback_provider_rate_limited",
              reqId: logReqId,
              ref: refId,
              category: payload.category,
              status: 429,
              providerCode: providerTag,
            }),
          );
          res.status(429).json({
            detail: "The feedback service is temporarily busy. Please try again in a moment.",
            code: "PROVIDER_RATE_LIMITED",
            ref: refId,
          });
          return;
        }

        console.error(
          JSON.stringify({
            event: "feedback_provider_temp_error",
            reqId: logReqId,
            ref: refId,
            category: payload.category,
            status: providerRes.status,
            providerCode: providerTag,
          }),
        );
        res.status(502).json({
          detail: "We could not send your feedback right now. Please try again shortly.",
          code: "PROVIDER_TEMP_ERROR",
          ref: refId,
        });
        return;
      }

      const providerMessageId =
        typeof providerData?.id === "string" ? providerData.id.trim() : "";
      if (!providerMessageId) {
        console.error(
          JSON.stringify({
            event: "feedback_provider_invalid_response",
            reqId: logReqId,
            ref: refId,
            category: payload.category,
            status: providerRes.status,
          }),
        );
        res.status(502).json({
          detail: "We received an unexpected response while sending feedback. You can safely retry.",
          code: "PROVIDER_INVALID_RESPONSE",
          ref: refId,
        });
        return;
      }

      console.info(
        JSON.stringify({
          event: "feedback_accepted",
          reqId: logReqId,
          ref: refId,
          category: payload.category,
          hasReplyTo: Boolean(verifiedReplyTo),
          hasDiagnostics: Boolean(payload.diagnostics),
        }),
      );
      res.status(200).json({
        ok: true,
        ref: refId,
      });
    } catch (err) {
      const name = err instanceof Error ? err.name : "";
      const timedOut = name === "TimeoutError" || name === "AbortError";
      console.error(
        JSON.stringify({
          event: timedOut ? "feedback_provider_timeout" : "feedback_provider_network_error",
          reqId: logReqId,
          ref: refId,
          category: payload.category,
        }),
      );
      res.status(timedOut ? 504 : 502).json({
        detail: timedOut
          ? "Sending feedback timed out. You can safely retry without creating duplicates."
          : "Could not reach the email delivery service. Please retry in a moment.",
        code: timedOut ? "PROVIDER_TIMEOUT" : "NETWORK_ERROR",
        ref: refId,
      });
    }
  }

  return { statusHandler, submitHandler };
}

export function feedbackRoutes(router: Router, deps?: FeedbackRouteDeps) {
  const { statusHandler, submitHandler } = createFeedbackHandlers(deps);
  router.get("/feedback/status", statusHandler);
  router.post("/feedback", submitHandler);
}
