# Currio 3.1.1 — Final Private Beta Stabilization & Direct Email Feedback Report

**Date:** 2026-12-30  
**Product:** Currio (`currio`, `v2.2.0`)  
**Repository:** `https://github.com/Ritesh7009/StudyOS`  
**Last independently verified GitHub commit:** `d82160fd59f82956578b92d9d6a01f1833660255` (note: `.git` is not present in this workspace container)  
**Production URL:** `https://currio.ai.studio/`  
**Firebase Project ID:** `turnkey-pipe-6n96h`  
**Named Firestore Database ID:** `ai-studio-studyos-fa133adf-acce-4b15-87c3-7802069fd2f0`  
**Final Verdict:** **CONDITIONALLY READY — EXTERNAL CONFIGURATION OR VERIFICATION REQUIRED**

---

## 1. Executive Summary

Currio 3.1.1 completes the final private beta stabilization pass and replaces the private Firestore feedback log with a **direct, server-side email feedback system powered by Resend**. All core stabilization fixes, unit/regression/route tests, typechecking, ESLint (including `firestore.rules`), production Vite/PWA build, secret scans, and live HTTP smoke checks pass in this workspace.

External conditions remain required before opening the private beta to users: configuring Resend server secrets and verifying a sender domain, running real email delivery tests, and executing Firebase emulator + Playwright E2E + visual checks in an environment with Java/Docker/browser runners.

---

## 2. Environment & Constraints

| Capability | Status | Notes |
| --- | --- | --- |
| Node.js / npm / TypeScript / Vite | Available | Full typecheck, ESLint, unit/regression/route tests, and production build executed |
| Git repository (`.git`) | Unavailable (`hasGit: false`) | No branch/commit/push possible from this container |
| Java / Firebase Emulators | Unavailable | `npm run test:emulators` and Firestore rules unit suite (`21` tests) cannot execute here |
| Docker | Unavailable | Container build not executed |
| Playwright Chromium runtime | Unavailable in this pass | Tests updated cleanly on disk; full E2E suite must run in CI |
| Resend credentials (`RESEND_API_KEY`) | Intentionally unconfigured | `feedback_enabled: false` confirmed on `/health/ready`; no real emails sent |
| Account erasure (`ACCOUNT_ERASURE=erase-all`) | Disabled (`false`) | Confirmed `deletion_enabled: false` on `/health/ready` |
| Production Firestore rules / data | Untouched | No rule deploys or production mutations performed |

---

## 3. Direct Email Feedback Architecture

- **Frontend (`src/features/feedback/BetaFeedback.tsx`, `src/components/layout/Shell.tsx`):**
  - Navigation label updated to **Send feedback** (`/feedback` route preserved).
  - Heading **Help improve Currio**, 9 categories, short title (3–120 chars), description (10–4,000 chars), optional priority (including `Blocking my work`), conditional expected behaviour and steps to reproduce for `Bug report`, page/feature selector, and sanitized affected route.
  - Privacy consent checkboxes default **unchecked**: `"You can contact me about this feedback."` and `"Include minimal diagnostic info"` (with live preview of broad device category, browser family, OS family, app version, and sanitized route).
  - Client generates a deterministic fingerprint + UUID `submissionId` in memory only for idempotent retries; text is retained on failure with a `"Copy feedback"` fallback.
  - **Zero** feedback list, history, filters, resolve/reopen, or local/Firestore storage for new submissions.
- **Transport (`src/services/api.ts`, `vite.config.ts`):**
  - `GET /api/v1/feedback/status` and `POST /api/v1/feedback` bypass Firestore and call the server directly with `Authorization: Bearer <token>`, `X-StudyOS: 1`, `cache: "no-store"`, 15s timeout, and 1 token-refresh retry on `401`.
  - Workbox `vite.config.ts` includes an explicit `NetworkOnly` rule for same-origin `/api(/|$)` before all other runtime caching rules.
- **Backend (`server/feedback.ts`, `server.ts`):**
  - Protected by `requireFirebaseAuth`; rejects unauthenticated requests (`401`) and unverified emails (`403`).
  - Checks `FEEDBACK_ENABLED === "true"`, valid `RESEND_API_KEY`, `FEEDBACK_TO_EMAIL`, and `FEEDBACK_FROM_EMAIL`.
  - Strict allowlist rejects unexpected fields (`to`, `cc`, `bcc`, `from`, `html`), enforces `32 KiB` body cap, validates enums/lengths, and blocks header control characters (`[\r\n\0]`).
  - Renders escaped HTML + plain-text fallback email. Sets `Reply-To` **only** when `allowContact === true` using the verified Firebase ID token email.
  - Computes scoped SHA-256 `Idempotency-Key` (`currio-feedback:${uid}:${submissionId}`).
  - Bounded in-memory sliding-window rate limiter (`5/15m` per user, `20/24h` per user, `30/15m` per IP; `MAX_RATE_BUCKETS = 5_000`; never stores feedback bodies).
  - 10s `AbortSignal.timeout` on Resend fetch; sanitized structured logs omit message bodies, titles, emails, and secrets.
- **Historical Data Protection (`src/services/firestoreApi.ts`):**
  - `POST`, `PATCH`, and `DELETE` on Firestore `/feedback` are blocked with a clear error.
  - `GET /feedback` remains read-only so historical records continue to appear in JSON exports and account deletion cleanup.

---

## 4. Resend Setup & Operations Guide

To enable direct email feedback in production:

1. **Create a Resend account** and verify a sending domain (e.g., `feedback@yourdomain.com`) with SPF/DKIM DNS records.
2. **Create a server-only API key** scoped to sending emails.
3. **Configure server environment variables** (never prefix with `VITE_`):
   ```env
   RESEND_API_KEY=re_...
   FEEDBACK_TO_EMAIL=developer@yourdomain.com
   FEEDBACK_FROM_EMAIL=Currio Beta <feedback@yourdomain.com>
   FEEDBACK_ENABLED=true
   ```
4. **Optional privacy contact for manual account deletion copy:**
   ```env
   VITE_PRIVACY_EMAIL=privacy@yourdomain.com
   ```
5. **Restart the server** and verify `GET /health/ready` reports `"feedback_enabled": true`.
6. **Verify end-to-end delivery** by submitting a test report from a verified account and confirming inbox delivery, `Reply-To` behavior (checked vs. unchecked), and idempotent retry deduplication.
7. **Rollback / kill switch:** Set `FEEDBACK_ENABLED=false` (or unset `RESEND_API_KEY`) and restart. The UI automatically switches to draft-and-copy fallback mode without breaking the app.

---

## 5. Light-Mode Course Selector Chevron Fix

- **Root cause:** `src/styles/workspace.css` used `background: var(--bg);` shorthand on `.db-focus-select`, overriding `background-repeat: no-repeat`, `background-position`, and `background-size` from `src/styles/main.css` so the chevron SVG repeated across the entire dropdown.
- **Fix:** Switched to `background-color: var(--bg); background-repeat: no-repeat; background-position: right 12px center; background-size: 14px; padding: 4px 36px 4px 12px;`.

---

## 6. Dashboard Greeting & Loading Skeleton

- Simplified `DashboardGreeting.tsx` to one personalized time-of-day heading (`Good morning/afternoon/evening, {firstName}.` or `Late session, {firstName}.`) with a single concise metadata line (date, streak when active, session count today). Removed redundant due-card count repetition.
- Updated `DashboardSkeleton` in `src/components/ui/Skeletons.tsx` to mirror the Currio 3.1 layout: greeting + daily goal bar, full-width hero, Quick Study bar, 2-column agenda/activity grid, and 3-column active course cards.

---

## 7. Timeline Status Accuracy

- Added pure timezone-aware `taskTimelineStatus`, `timelineStatusLabel`, and `nextTimelineBoundary` in `src/lib/studySchedule.ts`.
- Covers all 6 states with start-inclusive / end-exclusive boundaries: `Completed`, `In progress`, `Upcoming`, `Missed`, `Planned`, and `Overdue`.
- Handles missing legacy timezones safely (falls back to profile timezone or `Planned`) and midnight-spanning sessions via real epoch milliseconds.
- `TodayTimeline.tsx` displays the shared timezone once in the header and shows an individual task timezone only when it differs. `Home.tsx` refreshes on exact start/end boundaries, every 30s, and on visibility change.

---

## 8. Practice Recommendation Ordering

- Added pure `recommendNextPractice` in `src/lib/workload.ts` with deterministic priority:
  1. Overdue incomplete exercises
  2. Current-lesson relevant eligible exercises
  3. Exercises scheduled today
  4. Eligible current-week exercises (only when an explicit `courseStartDate` is supplied)
  5. Earliest unfinished unscheduled exercise (ascending week, e.g., W1 before W3, then original order)
  6. Future scheduled exercise only if nothing else exists
- Excludes completed exercises and archived-course exercises; respects focus course.
- `ContinueWork.tsx` surfaces a short reason label (e.g., `Next practice · Overdue practice`, `For current lesson`, `Week 1 · Next up`).

---

## 9. Overdue Recovery Classification & Transactional Recovery

- Added shared `classifyOverdueTasks` in `src/lib/plan.ts` separating `untimed` (eligible for auto-recovery) from `timed` and `routine` (require manual rescheduling).
- Dashboard (`TodayTimeline.tsx`) and Planner (`Planner.tsx`) now use the same classifier and display matching breakdowns (`X overdue · Y eligible for auto-recovery · Z require manual rescheduling`).
- Added `POST planner/recover-batch` in `src/services/firestoreApi.ts` running a Firestore `runTransaction` per task to revalidate ownership, existence, `done === false`, `!cancelled`, untimed/non-routine status, original date, duration, allocation count, optional `updatedAt`, preferences, and target date capacity for `distribute`.
- Returns `{ recovered, changed, skipped, failed, unscheduled }`. `RecoverOverdueModal` reports each count clearly, guards against duplicate submits, and retains failed/unscheduled tasks selected for retry.

---

## 10. Same-Day Prerequisite Validation

- Upgraded `checkPrerequisiteOrder` in `src/lib/plan.ts` to compare real start/end timestamps on the same calendar date when both items have `startMinute` (allowing prerequisite end `<=` dependent start; rejecting overlap or reversed order).
- Documented untimed date-level policy (untimed items on the same day are allowed).
- Added `findMissingPrerequisites` and surfaced warnings in `planner/preview` when `sequenceMode === "prerequisites"` references courses outside the preview.
- Preserved `parallel`, `strict`, and cycle-handling behavior.

---

## 11. Practice Batch Scheduling (100-Item Limit & Chunking)

- Clarified `ScheduleExistingModal` copy in `src/features/planner/Practice.tsx` to accurately state **per-exercise transaction checks** (not a single cross-document atomic transaction) and the 100-exercise per-batch server limit.
- Added safe sequential chunking (chunks of 100) with progress display (`Scheduling batch X of Y…`) and aggregated `scheduled`/`skipped`/`failed` summaries.

---

## 12. Activity Reporting Periods

- Updated `WeeklyActivity.tsx` to clearly separate **Last 7 days** (`Last 7 days`, `Streak`, and daily bar chart) from **Overall / Future** (`Total lessons completed`, `Total practice completed`, `Total recorded`, `Future scheduled workload`, `Estimated remaining coursework`).
- Avoids labeling lifetime completed lesson/practice counts as weekly totals because completion aggregates are not strictly 7-day scoped.

---

## 13. Privacy & Account Deletion Disclosures

- Updated `src/app/Settings.tsx` (**Storage & privacy** and **Danger zone**) to clearly explain:
  - Direct email feedback is sent to the developer via Resend, is **not** saved in account history, may be retained in the developer's email system or Resend logs, and is **not** automatically removed by Firestore account deletion.
  - Historical Firestore feedback saved prior to this change remains included in JSON exports and account erasure.
  - When `deletion_enabled` is `false`, manual deletion instructions reference `VITE_PRIVACY_EMAIL` only when configured (never inventing an address).

---

## 14. Security Review Notes

- **Secret isolation:** `RESEND_API_KEY`, `FEEDBACK_TO_EMAIL`, and `FEEDBACK_FROM_EMAIL` exist strictly server-side; verified zero occurrences in browser JS bundles.
- **Injection & spoofing protection:** Strict key allowlist blocks `to`/`cc`/`bcc`/`from`/`html` overrides; header control characters rejected; HTML body fully escaped; `Reply-To` comes only from the verified Firebase ID token email when explicitly consented.
- **Origin, auth & abuse controls:** `requireFirebaseAuth`, email verification enforcement, same-origin protection (`403` on missing/bad origin), `32 KiB` payload cap, bounded sliding-window rate limits, SHA-256 idempotency key, and explicit `NetworkOnly` Workbox rule for `/api/*`.
- **Rules & data safety:** `firestore.rules` unchanged and passes `npx eslint firestore.rules`.

---

## 15. Automated Test Results (This Session)

| Check | Status | Details |
| --- | --- | --- |
| `npm run typecheck` | **PASS** | Client + server TypeScript clean (0 errors) |
| `npm run lint` | **PASS** | ESLint clean across `src`, `server`, `server.ts`, `tests`, `firestore.rules`, configs |
| `npx eslint firestore.rules` | **PASS** | 0 errors |
| Unit tests (`node --import tsx --test ...`) | **PASS** | **58 / 58** passed (+10 new tests in `tests/feedback.test.ts` covering feedback backend, timeline statuses, practice priority, overdue classification, same-day prerequisites) |
| Regression tests (`tests/studyos-regression.test.mjs`) | **PASS** | **34 / 34** passed (tests #29 and #34 updated for email-only feedback) |
| Route test (`npm run test:routes`) | **PASS** | **1 / 1** passed |
| `compile_applet` & `lint_applet` | **PASS** | Build & lint succeeded |
| Firestore rules emulator tests (`21` tests) | **BLOCKED** | Java unavailable in container |
| Integration emulator tests (`17` tests) | **BLOCKED** | Java unavailable in container |
| Playwright E2E suite (`34` tests incl. updated feedback & greeting assertions) | **NOT TESTED** | Updated on disk; browser emulator runner unavailable in container |

---

## 16. Build & Bundle Delta (vs. Currio 3.1 Baseline)

| Metric | Currio 3.1 Baseline | Currio 3.1.1 Current | Delta |
| --- | --- | --- | --- |
| Total files in `dist/` | `96` | `96` | `0` |
| Total `dist/` bytes | `5,117,778 B` | `5,128,798 B` | `+11,020 B` (+0.22%) |
| JS raw bytes | `3,893,740 B` | `3,903,261 B` | `+9,521 B` (+0.24%) |
| JS gzip bytes | `1,094,315 B` | `1,097,010 B` | `+2,695 B` (+0.25%) |
| CSS raw bytes | `220,308 B` | `221,807 B` | `+1,499 B` (+0.68%) |
| PWA precache | `89 entries / 4,105.57 KiB` | `89 entries / 4,116.20 KiB` | `+10.63 KiB` (+0.26%) |
| `Home` chunk (raw / gzip) | `55.79 kB / 9.74 kB` | `56.29 kB / 9.98 kB` | `+0.50 kB / +0.24 kB` |
| `BetaFeedback` chunk (raw / gzip) | — | `20.54 kB / 4.68 kB` | Direct email form only |
| `dist/assets/aistudio` present | `false` | `false` | Clean |
| Secret scan hits in browser JS | `[]` | `[]` | Clean |

---

## 17. Live HTTP Smoke Checks (`http://127.0.0.1:3000`)

| Endpoint | Status | Response |
| --- | --- | --- |
| `GET /` | **PASS** (`200`) | SPA served |
| `GET /welcome` | **PASS** (`200`) | SPA served |
| `GET /demo` | **PASS** (`200`) | SPA served |
| `GET /login` | **PASS** (`200`) | SPA served |
| `GET /feedback` | **PASS** (`200`) | SPA served |
| `GET /health/live` | **PASS** (`200`) | `{"ok":true}` |
| `GET /health/ready` | **PASS** (`200`) | `{"ok":true,"mode":"firebase-client-sdk","firebase_project_configured":true,"deletion_enabled":false,"youtube_configured":true,"feedback_enabled":false}` |
| `POST /api/v1/feedback` (unauth, no origin) | **PASS** (`403`) | `{"detail":"Request origin rejected."}` |
| `GET /api/v1/feedback/status` (unauth) | **PASS** (`401`) | `{"detail":"Sign in to continue."}` |

---

## 18. Changed Files Summary

- **Created:** `server/feedback.ts`, `tests/feedback.test.ts`
- **Modified:** `server.ts`, `.env.example`, `vite.config.ts`, `package.json`, `src/components/layout/Shell.tsx`, `src/services/api.ts`, `src/services/firestoreApi.ts`, `src/features/feedback/BetaFeedback.tsx`, `src/styles/workspace.css`, `src/components/ui/Skeletons.tsx`, `src/features/dashboard/components/DashboardGreeting.tsx`, `src/features/dashboard/components/TodayTimeline.tsx`, `src/features/dashboard/components/WeeklyActivity.tsx`, `src/features/dashboard/components/ContinueWork.tsx`, `src/features/dashboard/Home.tsx`, `src/lib/studySchedule.ts`, `src/lib/workload.ts`, `src/lib/plan.ts`, `src/features/planner/Planner.tsx`, `src/features/planner/Practice.tsx`, `src/app/Settings.tsx`, `tests/studyos-regression.test.mjs`, `tests/startup.spec.ts`, `tests/workspace.spec.ts`, `docs/beta-release-candidate.md`

---

## 19. Preserved Features & Unchanged Boundaries

- Approved `/welcome` landing page, `/demo` interactive workspace (including 1024px layout fix), create-course modal, video player, auth flows, themes, keyboard shortcuts, PWA, and Firebase Project/Database IDs are preserved.
- `src/lib/shareFeedback.ts` and `formatFeedbackMarkdown` remain intact because existing unit tests cover them.
- Historical Firestore `feedback` records remain readable for JSON exports (`data.feedback`) and account erasure.

---

## 20. Remaining Known Limitations

1. **In-memory rate limiter** (`server/feedback.ts`) protects a single server instance; multi-instance horizontal scaling should back it with a shared store if needed later.
2. **Real email delivery** has not been tested in this container because Resend secrets are intentionally absent.
3. **Self-service account deletion** remains disabled (`ACCOUNT_ERASURE` unset); Settings discloses manual deletion instructions.
4. **Java/Emulator & Playwright suites** were not executed in this container due to missing Java/browser emulator dependencies.

---

## 21. Deferred Items

- Shared distributed rate-limit backend (Redis/Upstash or Cloud Armor) if scaling beyond a single Node instance.
- Enabling automated self-service account erasure (`ACCOUNT_ERASURE=erase-all`) after staging verification.
- Separate 7-day completion timestamp indexes if weekly completed lesson/practice counts are requested in future analytics.

---

## 22. Pre-Launch Checklist (Required External Actions)

- [ ] Provision Resend account, verify sending domain, and set `RESEND_API_KEY`, `FEEDBACK_TO_EMAIL`, `FEEDBACK_FROM_EMAIL`, `FEEDBACK_ENABLED=true` on the server.
- [ ] Optionally set `VITE_PRIVACY_EMAIL` for manual deletion contact details.
- [ ] Submit one live test email from a verified account to confirm inbox delivery, `Reply-To` consent toggle, and idempotent retries.
- [ ] Run CI pipeline including `npm run test:emulators` (rules + integration + Playwright E2E) and visually confirm light-mode course selector dropdown chevron at desktop/mobile viewports.

---

## 23. Final Verdict

**CONDITIONALLY READY — EXTERNAL CONFIGURATION OR VERIFICATION REQUIRED**

All code changes, security controls, direct email feedback handlers, stabilization fixes, unit/regression/route tests, typechecking, linting, production builds, secret scans, and live HTTP smoke checks **PASS** in this environment. Private beta launch is conditioned only on configuring Resend credentials/domain, executing one live email delivery test, and running the emulator + Playwright suites in CI.
