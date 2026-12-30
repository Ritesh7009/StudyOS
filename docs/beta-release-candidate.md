# Currio 3.1.2 — Final Beta Release Blocker Resolution Report

**Date:** 2026-12-30  
**Product:** Currio (`currio`, `v2.2.0`)  
**Repository:** `https://github.com/Ritesh7009/StudyOS`  
**Requested Branch:** `fix/currio-3.1.2-beta-release` (cannot create in this container because `.git` is absent)  
**Last independently inspected commit (upstream reference):** `f1a5c81deef00bfb79e73fb99115ac66ea8723d8`  
**Known failing upstream CI run:** `https://github.com/Ritesh7009/StudyOS/actions/runs/52800238771`  
**Production URL:** `https://currio.ai.studio/`  
**Firebase Project ID:** `turnkey-pipe-6n96h`  
**Named Firestore Database ID:** `ai-studio-studyos-fa133adf-acce-4b15-87c3-7802069fd2f0`  
**Final Verdict:** **CONDITIONALLY READY — MANUAL DELIVERY OR CONFIGURATION VERIFICATION REQUIRED**

---

## 1. Executive Summary

Currio 3.1.2 resolves the four concrete release blockers identified after Currio 3.1.1:

1. **Playwright feedback selector strict-mode failure (`tests/workspace.spec.ts:998`):** All feedback form selectors are now scoped to `form.fb-form` using accessible role locators (zero `.first()` / `.nth()` workarounds) and assert client validation, identical `submissionId` / `submittedAt` across retries, new `submissionId` on edit, confirmation copy, cleared form, absent history UI, and zero Firestore feedback documents.
2. **Resend email idempotency & error handling (`server/feedback.ts`, `src/features/feedback/BetaFeedback.tsx`, `src/services/api.ts`):** Retries of the same `(uid, submissionId)` now produce byte-for-byte identical Resend payloads across time (deterministic SHA-256-derived `refId`, stable validated `submittedAt` or omitted volatile timestamp, separate per-request `reqId` strictly in server logs). Provider responses differentiate `2xx` missing-`id` invalid bodies, `409` concurrent vs. payload conflict (never silently retried with a new key), `401/403`, `400/422`, `429`, `5xx`, timeouts, and network failures. Rate limiting no longer penalizes legitimate retries of the same logical submission.
3. **Overdue recovery capacity & concurrency safety (`src/lib/recovery.ts`, `src/services/firestoreApi.ts`, `src/features/planner/Planner.tsx`):** Eliminated the silent `0`-usage fallback on failed target-date workload lookups (affected tasks fail retryably with zero writes), removed external `reservedByDate` mutation from inside the retryable Firestore `runTransaction` callback, added active weekday (`days`), past-date, and oversized-task revalidation inside transactions, and added a synchronous double-click guard to `RecoverOverdueModal`.
4. **Expanded automated coverage (`tests/feedback.test.ts`):** Unit tests increased from 58 to **62 / 62 PASS**, covering deterministic Resend payloads, all differentiated provider error responses, retry-safe rate limiting, log hygiene, failed workload lookups, transaction-retry non-double-counting, failed commits, disabled weekdays, oversized tasks, and stale/changed tasks.

**Honest status distinction:** Source fixes and local automated checks (`typecheck`, `lint`, `eslint firestore.rules`, 62 unit tests, 34 regression tests, 1 route test, production Vite/PWA build, secret scan, and live HTTP smoke checks) all **PASS**. Because this container has no `.git` repository, `gh`, Java, Docker, or Playwright Chromium, Git branch/PR creation, GitHub Actions CI re-execution, Firebase emulator runs, Playwright E2E execution, and live email delivery remain externally required.

---

## 2. Environment & Constraints

| Capability | Status | Evidence / Constraint |
| --- | --- | --- |
| Node.js / npm / TypeScript / Vite / ESLint | Available | All local checks and production build passed |
| Git repository (`.git`) | **BLOCKED** | `fatal: not a git repository` — branch, commit, push, and PR cannot be created here |
| GitHub CLI (`gh`) | **BLOCKED** | Not installed; cannot trigger or inspect CI runs via CLI |
| Java / Firebase Emulators | **BLOCKED** | `java` not installed; 21 rules tests and 17 integration emulator tests cannot run here |
| Docker | **BLOCKED** | Not installed; container image build not executed here |
| Playwright Chromium | **BLOCKED** | `chromium` / `google-chrome` not installed; Playwright E2E must run in CI |
| Live production `/health/ready` | Checked | HTTP `200` on `https://currio.ai.studio/health/ready` (`feedback_enabled: true`, `deletion_enabled: false`, `youtube_configured: true`) |
| Local dev server `/health/ready` | Checked | HTTP `200` on `http://127.0.0.1:3000/health/ready` (`feedback_enabled: true`, `deletion_enabled: false`, `youtube_configured: true`) |
| Real email delivery test | **NOT TESTED** | Intentionally not sent automatically per safety rules |
| Production Firestore rules / data | Untouched | No rule deploys or production data mutations performed |

---

## 3. Release Verification Matrix

| # | Area | Scope | Status | Details |
| --- | --- | --- | --- | --- |
| 1 | Playwright feedback selector (`tests/workspace.spec.ts:959–1039`) | Source fix | **PASS** | Scoped to `form.fb-form` with `getByRole`; no `.first()`/`.nth()` hacks; tests validation, retry `submissionId`/`submittedAt` stability, edit regeneration, copy, reset, no history UI, zero Firestore docs |
| 2 | Playwright E2E execution (`34` tests) | CI / runtime | **BLOCKED** | Browser/Java emulator unavailable in container; must pass in CI |
| 3 | Skipped Google onboarding test (`tests/workspace.spec.ts:1309`) | CI constraint | **DEFERRED** | Skipped when `TEST_GAPI !== "1"` because `apis.google.com` is blocked in offline CI; email account onboarding test (`line 1188`) covers signup → pending → reload → complete → persist → Settings revisit |
| 4 | Resend email idempotency (`server/feedback.ts`, `BetaFeedback.tsx`) | Source + unit | **PASS** | Deterministic SHA-256 `refId`, validated stable `submittedAt` (or omitted when absent), separate `reqId` in logs only; byte-for-byte identical payloads verified across advancing clocks |
| 5 | Resend provider error handling (`server/feedback.ts`) | Source + unit | **PASS** | Rejects `2xx` without string `id` (`502 PROVIDER_INVALID_RESPONSE`); separates `409 concurrent_idempotent_requests` vs. `invalid_idempotent_request` (no new-key retry); handles `401/403`, `400/422`, `429`, `5xx`, timeout (`504`), network (`502`) |
| 6 | Retry-safe rate limiting (`server/feedback.ts`) | Source + unit | **PASS** | Bounded `BoundedSubmissionTracker` deduplicates retries of `(uid, submissionId)` within 15 min (max 5 retries per ID) without burning distinct submission quota (`5/15m`, `20/24h`, `30/15m` IP) |
| 7 | Client confirmation copy & double-click guard (`BetaFeedback.tsx`, `api.ts`) | Source + unit | **PASS** | Exact text `"Thanks! Your feedback has been submitted successfully."`, synchronous `submittingRef` guard, `data.ok === true` enforced on `POST /api/v1/feedback` |
| 8 | Log hygiene & secret isolation | Source + unit + bundle | **PASS** | Zero feedback titles, bodies, emails, or API keys in structured logs or `dist/` browser bundle (`secretHits: []`) |
| 9 | Overdue recovery workload lookup safety (`src/lib/recovery.ts`) | Source + unit | **PASS** | Failed/invalid target-date usage lookup fails retryably with zero task writes (silent `0`-usage fallback removed) |
| 10 | Overdue recovery transaction retry safety (`src/lib/recovery.ts`) | Source + unit | **PASS** | `reservedByDate` mutated strictly after `runTx` commits `status === "recovered"`; 3x retry simulation verifies zero double-counting; failed commit reserves zero capacity |
| 11 | Overdue recovery preference & stale checks (`src/lib/recovery.ts`) | Source + unit | **PASS** | Revalidates `daily`, active weekdays (`days`), `timezone`, past dates, ownership, completion, cancellation, timing, duration, allocations count, and `updatedAt` |
| 12 | Cross-device simultaneous capacity reservation | Architecture | **DEFERRED** | Requires a dedicated server-side per-day capacity ledger across all task write paths (see Section 8) |
| 13 | TypeScript (`npm run typecheck`) | Local | **PASS** | Client + server `tsc` exited `0` |
| 14 | ESLint (`npm run lint`) | Local | **PASS** | Exited `0` |
| 15 | Firestore rules lint (`npx eslint firestore.rules`) | Local | **PASS** | Exited `0` |
| 16 | Unit tests (`tests/*.test.ts{,x}`) | Local | **PASS** | **62 / 62** passed (`0` failed, `0` skipped) |
| 17 | Regression tests (`tests/studyos-regression.test.mjs`) | Local | **PASS** | **34 / 34** passed (`0` failed, `0` skipped) |
| 18 | Route test (`npm run test:routes`) | Local | **PASS** | **1 / 1** passed |
| 19 | Production build (`npm run build`) | Local | **PASS** | Built cleanly (`97` files, PWA precache `90 entries / 4,119.27 KiB`, `dist/assets/aistudio`: `false`) |
| 20 | Firestore rules emulator tests (`21` tests) | CI / emulator | **BLOCKED** | Java unavailable in container |
| 21 | Integration emulator tests (`17` tests) | CI / emulator | **BLOCKED** | Java unavailable in container |
| 22 | Local HTTP smoke checks (`127.0.0.1:3000`) | Local runtime | **PASS** | All routes `200`; `/health/live` `200`; `/health/ready` `200`; unauth `/api/v1/feedback/status` `401`; `POST /api/v1/feedback` no origin `403`, with origin/header unauth `401` |
| 23 | Live production email delivery & GitHub CI re-run | External / owner | **NOT TESTED** | Pending owner manual delivery test and push/CI run from a Git-enabled environment |

---

## 4. Playwright Feedback Selector & Google Onboarding Investigation

- **Root cause (`tests/workspace.spec.ts:998`):** `page.locator("[name=description]")` matched two DOM elements — `<meta name="description">` inside `index.html` and `<textarea name="description">` inside `BetaFeedback.tsx` — triggering Playwright strict-mode failure in CI run `52800238771`.
- **Resolution:** Replaced generic locators with `const form = page.locator("form.fb-form")` and accessible `getByRole` queries (`checkbox` for `You can contact me` / `Include minimal diagnostic info`, `textbox` for `Short title` / `Affected route` / `Description`, `button` for `Send feedback`). Added assertions covering short-input client validation, identical `submissionId` and `submittedAt` across retries, regenerated `submissionId` after edits, confirmation text `"Thanks! Your feedback has been submitted successfully."`, visible reference ID, cleared inputs, absent history UI (`Record issue` / `My reports`), and zero Firestore feedback documents.
- **Google onboarding skip (`tests/workspace.spec.ts:1309`):** Intentionally skipped unless `TEST_GAPI=1` because the test harness blocks `apis.google.com` in offline CI, and Firebase's `signInWithPopup` loads that script even when pointed at the Auth emulator. Full onboarding persistence is already verified by the email account test at `tests/workspace.spec.ts:1188–1217`.

---

## 5. Resend Idempotency, Error Handling & Rate Limiting

- **Deterministic payload guarantees:**
  - `refId` = uppercase first 8 hex chars of `SHA-256("currio-ref:${uid}:${submissionId}")`.
  - Per-request `logReqId` (`crypto.randomUUID().slice(0, 8).toUpperCase()`) is used solely for server logs and pre-validation error responses — never inside the email body.
  - Client stores `{ fingerprint, id, submittedAt }` in `submissionRef.current` so unchanged retries transmit identical `submissionId`, `submittedAt`, and `diagnostics.submittedAt`.
  - Server validates optional `submittedAt` (strict ISO-8601 UTC, within past 7 days / max 5 min ahead, matching `diagnostics.submittedAt` when both present). If omitted, no volatile timestamp is injected into the email.
  - `Idempotency-Key` = `SHA-256("currio-feedback:${uid}:${submissionId}")`.
- **Differentiated provider responses:**
  - `2xx` requires a non-empty string `id`; empty or malformed JSON bodies return `502 PROVIDER_INVALID_RESPONSE`.
  - `409 concurrent_idempotent_requests` → `409 IDEMPOTENCY_IN_PROGRESS`.
  - `409 invalid_idempotent_request` (or other 409) → `409 IDEMPOTENCY_CONFLICT` (never auto-retried with a new key).
  - `401` / `403` → `502 PROVIDER_AUTH_ERROR`.
  - `400` / `422` → `502 PROVIDER_VALIDATION_ERROR`.
  - `429` → `429 PROVIDER_RATE_LIMITED`.
  - `5xx` → `502 PROVIDER_TEMP_ERROR`.
  - Timeout → `504 PROVIDER_TIMEOUT`; network failure → `502 NETWORK_ERROR`.
  - Raw provider messages, API keys, and emails are never returned to clients or written to server logs.
- **Retry-safe rate limiting:**
  - Bounded in-memory sliding window (`5/15m` per user, `20/24h` per user, `30/15m` per IP; `MAX_RATE_BUCKETS = 5_000`) plus `BoundedSubmissionTracker` (TTL 15 min, max `5` attempts per `(uid, submissionId)`).
  - Instance-local limitation: multi-instance horizontal scaling would require a shared limiter backend (Redis/Upstash/Cloud Armor).

---

## 6. Overdue Recovery Capacity & Concurrency Safety

- Extracted `runOverdueRecoveryBatch(rawItems, mode, deps)` into `src/lib/recovery.ts`, wired into `POST planner/recover-batch` in `src/services/firestoreApi.ts`.
- **Fixes verified:**
  1. Failed or invalid target-date workload lookup records the date error and returns `failed` with `"Could not verify existing workload for ${targetDate}. Task was left unchanged — please retry."` — zero silent fallback to `0`, zero task writes.
  2. External `reservedByDate` is read as an immutable snapshot inside `runTx` and updated **only after** `runTx` resolves with `status === "recovered"`, eliminating double-counting when Firestore retries transactions.
  3. Failed commits do not reserve capacity for subsequent tasks.
  4. Active weekday (`days`), daily limit (`daily`), timezone (`studyToday`), past-date rejection, oversized tasks, ownership, completion, cancellation, timing, duration, allocation count, and `updatedAt` are all revalidated inside each transaction.
  5. `RecoverOverdueModal` in `src/features/planner/Planner.tsx` enforces a synchronous `submittingRef` double-click guard.

---

## 7. Security & Privacy Verification

- **Secret isolation:** Zero occurrences of `RESEND_API_KEY`, `FEEDBACK_TO_EMAIL`, `FEEDBACK_FROM_EMAIL`, or `re_...` tokens in `dist/`.
- **Service Worker:** `vite.config.ts` retains explicit `NetworkOnly` handling for same-origin `/api(\/|$)` prior to all caching routes.
- **Feedback privacy:** Zero Firestore writes for new submissions; historical Firestore `feedback` records remain read-only for JSON exports and account deletion; `Settings.tsx` discloses email retention and manual deletion status (`deletion_enabled: false`).
- **Firestore rules:** Unchanged and clean (`npx eslint firestore.rules` exit `0`).

---

## 8. Remaining Known Limitations & Deferred Items

1. **Cross-device simultaneous capacity reservation (`DEFERRED`):** Client-side Firestore SDK cannot run arbitrary collection queries inside `runTransaction` without maintaining a shared per-day capacity ledger across every task write path. Currio 3.1.2 eliminates silent `0`-usage fallbacks, transaction-retry double-counting, stale task overwrites, and sequential intra-batch overbooking; simultaneous two-device reservation for the same remaining slot would require a server-side capacity ledger migration.
2. **In-memory rate limiting (`DEFERRED`):** Protects a single Node server instance; multi-instance deployments should move limits to a shared store.
3. **Self-service account erasure (`DEFERRED`):** `ACCOUNT_ERASURE` remains disabled (`deletion_enabled: false` in both local and production `/health/ready`).
4. **Google popup E2E test (`DEFERRED`):** Skipped in CI when `TEST_GAPI !== "1"`; covered for onboarding persistence by the email account E2E test.
5. **External CI / emulator / Docker verification (`BLOCKED` here):** Must run from a Git-enabled CI runner with Java, Docker, and Playwright Chromium.

---

## 9. Live Smoke Checks & Build Metrics

### Production Health (`https://currio.ai.studio/health/ready`, verified 2026-12-30)
```json
{"ok":true,"mode":"firebase-client-sdk","firebase_project_configured":true,"deletion_enabled":false,"youtube_configured":true,"feedback_enabled":true}
```
Response headers verified `nosniff`, `strict-origin-when-cross-origin`, `permissions-policy`, and `strict-transport-security`. No secrets or email addresses exposed.

### Local Smoke Checks (`http://127.0.0.1:3000`)
| Endpoint | Status | Body |
| --- | --- | --- |
| `GET /`, `/welcome`, `/demo`, `/login`, `/feedback` | **PASS** (`200`) | SPA served |
| `GET /health/live` | **PASS** (`200`) | `{"ok":true}` |
| `GET /health/ready` | **PASS** (`200`) | `{"ok":true,"mode":"firebase-client-sdk","firebase_project_configured":true,"deletion_enabled":false,"youtube_configured":true,"feedback_enabled":true}` |
| `GET /api/v1/feedback/status` (unauth) | **PASS** (`401`) | `{"detail":"Sign in to continue."}` |
| `POST /api/v1/feedback` (no origin/header) | **PASS** (`403`) | `{"detail":"Request origin rejected."}` |
| `POST /api/v1/feedback` (origin + `X-StudyOS: 1`, unauth) | **PASS** (`401`) | `{"detail":"Sign in to continue."}` |

### Bundle Delta (vs. Currio 3.1.1)
| Metric | Currio 3.1.1 | Currio 3.1.2 | Delta |
| --- | --- | --- | --- |
| Total files in `dist/` | `96` | `97` | `+1` (`recovery-*.js` chunk) |
| Total `dist/` bytes | `5,128,798 B` | `5,132,013 B` | `+3,215 B` (+0.06%) |
| JS raw bytes | `3,903,261 B` | `3,906,449 B` | `+3,188 B` (+0.08%) |
| CSS raw bytes | `221,807 B` | `221,834 B` | `+27 B` (+0.01%) |
| PWA precache | `89 entries / 4,116.20 KiB` | `90 entries / 4,119.27 KiB` | `+1 entry / +3.07 KiB` |
| `dist/assets/aistudio` present | `false` | `false` | Clean |
| Secret scan hits | `[]` | `[]` | Clean |

---

## 10. Changed Files (Currio 3.1.2)

- **Created:** `src/lib/recovery.ts`
- **Modified:** `server/feedback.ts`, `src/features/feedback/BetaFeedback.tsx`, `src/services/api.ts`, `src/services/firestoreApi.ts`, `src/features/planner/Planner.tsx`, `tests/feedback.test.ts`, `tests/workspace.spec.ts`, `docs/beta-release-candidate.md`

---

## 11. Controlled Manual Email Delivery Test (Owner Action — Not Run Automatically)

Before opening the private beta to users, perform one controlled test from a verified account:
1. Open `/feedback`, leave both privacy checkboxes **unchecked**, submit a test note, and confirm `"Thanks! Your feedback has been submitted successfully."` with a Reference ID.
2. Confirm the email arrives at the configured developer inbox with **no** `Reply-To` header and **no** diagnostic section.
3. Repeat with `"You can contact me about this feedback."` and `"Include minimal diagnostic info"` **checked**, confirming `Reply-To` equals the verified account email and only broad device/browser/OS/version/sanitized-route fields appear.
4. Confirm zero new documents are created in `users/{uid}/feedback` in Firestore.
5. Push these changes from a Git-enabled environment on `fix/currio-3.1.2-beta-release`, open a PR, and verify GitHub Actions passes all emulator and Playwright jobs (including the fixed feedback test).

---

## 12. Final Verdict

**CONDITIONALLY READY — MANUAL DELIVERY OR CONFIGURATION VERIFICATION REQUIRED**

All Currio 3.1.2 source fixes, idempotency guarantees, differentiated provider error handling, retry-safe rate limiting, overdue recovery capacity/concurrency fixes, unit/regression/route tests, typechecking, linting, production builds, secret scans, and HTTP smoke checks **PASS** locally. Opening the private beta is conditioned on pushing this work from a Git-enabled environment to run full CI (emulators + Playwright E2E) and completing one controlled manual email delivery test against production Resend delivery.
