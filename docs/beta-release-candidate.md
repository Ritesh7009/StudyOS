# Currio 3.1 — Beta Release Candidate Verification Report

**Product:** Currio  
**Repository:** `https://github.com/Ritesh7009/StudyOS`  
**Production URL:** `https://currio.ai.studio/`  
**Firebase Project ID:** `turnkey-pipe-6n96h`  
**Named Firestore DB ID:** `ai-studio-studyos-fa133adf-acce-4b15-87c3-7802069fd2f0`  
**Last independently inspected GitHub commit:** `fb930cf50756536c57aa8e221832c9a6894a65bf`  
**Note on Git state:** `.git` directory is absent in this container (`hasGit: false`), so no branch, commit, push, or PR was fabricated.

---

## Overall Verdict

**CONDITIONALLY READY — SPECIFIC VERIFICATION REQUIRED**

All Currio 3.1 dashboard redesign work, scheduling/capacity fixes, concurrency-hardened practice batch scheduling, import cleanup fix, analytics optimization, typecheck, lint, unit tests (48/48), regression tests (34/34), route smoke test (1/1), production build, and live HTTP 200 smoke checks pass. Environmental constraints prevent running Firebase emulator tests (`java` absent), Docker build/probes (`docker` absent), and full authenticated Playwright E2E/visual verification in this container; those must be executed in CI/staging before expanding private beta access.

---

## 1. Executive Summary — `PASS`
Completed Currio 3.1 dashboard redesign with calm editorial hierarchy (`Newsreader` + `Geist Variable` + `JetBrains Mono Variable`), strict 3-tier artwork priority, progressive rendering, and subtle pointer tilt on desktop artwork only. Fixed unhandled rejection in structured course imports, revision capacity double-counting in `planner/preview`, prerequisite enforcement on edited previews in `planner/apply`, overdue task overflow/invalid-prefs handling, atomic `POST practice/schedule-batch` transactions, and redundant sequential Firestore reads in analytics `Time by course`.

## 2. Repository & Environment Baseline — `PASS`
- `package.json`: `currio@2.2.0` (`packageManager: bun@1.5.0`), zero new dependencies installed.
- `.git`: absent (`hasGit: false`).
- `java`: absent (Firebase emulators blocked).
- `docker`: absent (container image build/probes blocked).
- Preserved: Firebase project ID, named DB ID, Firestore ownership rules (not deployed), auth providers, `/welcome`, `/demo` 1024px fix, create-course modal fix, and all routes/deep links.

## 3. Authenticated Dashboard Redesign — `PASS`
Created lean modular components under `src/features/dashboard/components/` orchestrated by `src/features/dashboard/Home.tsx`:
- `DashboardGreeting.tsx`: timezone-aware time-of-day salutation (`studyHour(prefs?.timezone)`), date, real study summary, `<h1>` `Welcome back, {firstName}.` / `Welcome, {firstName}.` in `var(--font-editorial)`, and single daily goal bar linking to `/planner`.
- `ContinueLearningHero.tsx` & `LearningArtwork.tsx`: horizontal 2-column hero with crossfade transition (`AnimatePresence`), `Resume lesson` CTA, `View curriculum`, `aria-label="Change focus course"` switcher, and layered card stack using strict 3-tier artwork priority with max `2.5°` desktop-only tilt (disabled on touch and `prefers-reduced-motion`; zero Three.js).
- `QuickStudyControl.tsx`: compact `15 min` / `30 min` / `60 min` / `Custom` bar preserving exact `/quick-study?...&course=...&lesson=...` navigation.
- `TodayTimeline.tsx`: vertical study timeline with shared timezone label, icon + text completion/active/upcoming states, overdue recovery banner, career/personal visual separation, and inline completion toggle.
- `ActiveCourseCard.tsx`: responsive 3-column desktop grid (2 tablet / 1 mobile) with safe artwork fallback, non-nested `ActionMenu`, progress meter, and completion states.
- `WeeklyActivity.tsx`: consolidated 7-day bar chart + real metrics distinguishing actual logged time, planned schedule, and estimated remaining time.
- `ContinueWork.tsx`: folded-paper note previews with plain-text excerpts, single due-flashcards link (`/revision?mode=due`), pending practice, unresolved mistakes, active learning path, and bookmarks.

## 4. Visual Tokens, Typography & Theme Integrity — `PASS`
All dashboard styling is strictly scoped under `.db-*` in `src/styles/workspace.css` using existing theme tokens (`--surface`, `--surface-2`, `--line`, `--text`, `--text-secondary`, `--muted`, `--accent`, `--font-editorial`, `--font-mono`). Both Dark Graphite and Light Warm Paper themes are supported without leaking styles to `/welcome`, `/demo`, or the player.

## 5. Progressive Dashboard Loading & Error Isolation — `PASS`
`Home.tsx` blocks only on primary `courses`, `tasks`, and active `courses/{id}`. Secondary queries (`analytics`, `paths`, `practice`, `mistakes`, `notes`) load and fail independently without blocking the learner from resuming their lesson.

## 6. Artwork Accuracy & Fallback Safety — `PASS`
`LearningArtwork.tsx` strictly enforces: (1) valid lesson-specific `https://i.ytimg.com/...` / `img.youtube.com` / `i9.ytimg.com` thumbnail verified `naturalWidth > 120` on load; (2) explicitly enabled `course.usePlaylistCover && course.playlistThumbnail` (or custom HTTPS cover) labeled `"Course artwork"`; (3) deterministic subject-specific typographic fallback via `getSubjectAccent(course.title, course.category)`. Keyed by course/lesson/thumbnail so stale images cannot persist across switches.

## 7. Structured Course Import Cleanup — `PASS`
Replaced `void run.finally(...)` in `src/services/firestoreApi.ts` with safe `run.then(clearInFlight, clearInFlight)` so rejected imports clear `inFlightImports` cleanly without emitting unhandled promise rejections while still propagating the rejection to callers.

## 8. Planner Revision Capacity Accounting — `PASS`
Fixed double-counting in `planner/preview` (`src/services/firestoreApi.ts`):
- `grossAvailable` is summed **before** reserving revision blocks (e.g., `300`).
- `revisionMinutes` is tracked explicitly (e.g., `20`).
- `availableLessonMinutes = Math.max(0, grossAvailable - revisionMinutes)` (e.g., `280`).
- `unusedCapacity = Math.max(0, availableLessonMinutes - allocatedMinutes)` (e.g., `80`, previously `60`).
- `Generate` preview UI in `src/features/planner/Planner.tsx` displays revision and lesson-available minutes when revision blocks are present.

## 9. Planner Sequencing, Prerequisites & Parallel Mode — `PASS`
- Added `coursePrereqs` to `planner/preview` `fingerprint`.
- Added pure `interleaveByCourse` in `src/lib/plan.ts` for round-robin parallel interleaving in `free`/`replace` mode while strictly preserving intra-course lesson order.
- Added cycle-safe `checkPrerequisiteOrder` in `src/lib/plan.ts` and enforced it inside `planner/apply` when `applyMode === "prerequisites"`.
- Stabilized default source selection in `Generate` modal so it waits for `paths`, `courses`, and `tasks` before locking initial selection and preserves explicit user choice across refreshes.

## 10. Overdue Task Recovery Hardening — `PASS`
- Upgraded `distributeMissedTasks` (`src/lib/plan.ts`) to return `{ allocated, unscheduled }` with explicit reasons (`invalid_preferences`, `no_active_weekdays`, `oversized_for_daily_limit`, `no_capacity_in_horizon`) instead of silently falling back to all 7 days or forcing oversized tasks onto empty days.
- Updated `RecoverOverdueModal` (`src/features/planner/Planner.tsx`) to require loaded `prefs` before enabling distribution, show retry UI on prefs error, display unscheduled reasons with guidance to reschedule to a single date or backlog, track `updated`/`failed`/`skipped` separately, and keep failed tasks selected for retry on partial failure.

## 11. Practice Batch Scheduling Concurrency & Labeling — `PASS`
- Added atomic `POST practice/schedule-batch` in `src/services/firestoreApi.ts` running `runTransaction` per exercise to verify existence, `ownerId === userId`, `!done`, `!scheduled_date`, `(existing.week ?? null) === (expected_week ?? null)`, valid date, and valid week (`null` or `1..999`), patching only `scheduled_date`, optional `week`, and `updatedAt`.
- Wired `ScheduleExistingModal` in `src/features/planner/Practice.tsx` to `POST practice/schedule-batch` with double-submit guard and separate `scheduled`/`skipped`/`failed` feedback.
- Renamed `"Current week"` filter option label to `"Next 7 days"` to match `today .. today + 6`.

## 12. Analytics `Time by course` Optimization — `PASS`
Updated `analytics` in `src/services/firestoreApi.ts` to reuse `indexedLessons` already loaded for active courses, accept direct `s.courseId` when it matches a known course, and fetch archived courses only if any positive-duration session has an unmapped `lessonId` (bounded concurrency limit `5`). Reconciliation invariant (`sum(course_time.seconds) + unattributed_seconds === total positive recorded seconds`) is preserved.

## 13. Account Deletion & Security Posture — `PASS`
- `server/accounts.ts` remains properly gated behind `ACCOUNT_ERASURE === "erase-all"`, verifies revoked ID tokens, requires recent login, and uses `accountCleanup/{uid}` lock doc.
- `/health/ready` confirmed `deletion_enabled: false`.
- Not enabled in production pending staging/emulator verification.
- Firestore rules were **not** modified or deployed.

## 14. Existing Test Selector & Regression Preservation — `PASS`
All required anchors preserved without weakening tests:
- `<h1>` matching `/^Welcome( back)?,/`
- Link named `"Resume lesson"`
- `aria-label="Change focus course"`
- `.study-next-title`, `.study-next-course`
- `paths.data?.find((p) => !p.archived)` in `Home.tsx`
- `currio:onboarding-dismissed:` and `Getting started` in `Home.tsx`
- `Generate study plan` and `Follow the recommended course order` in `Planner.tsx`

## 15. Unit & Regression Test Results — `PASS`
- `npm run typecheck`: PASS (app + server TypeScript clean)
- `npm run lint`: PASS
- `npx eslint firestore.rules`: PASS
- `npm test`: **82/82 PASS** (48/48 unit tests incl. new Currio 3.1 cases + 34/34 regression tests, 0 failed, 0 skipped)
- `npm run test:routes`: **1/1 PASS**
- `compile_applet`: PASS
- `lint_applet`: PASS

## 16. Production Build & Bundle Comparison — `PASS`
| Metric | Currio 3.0 Baseline | Currio 3.1 | Delta |
| --- | ---: | ---: | ---: |
| Files in `dist/` | 95 | 96 | +1 |
| Total `dist/` bytes | 5,070,232 B | 5,117,778 B | +47,546 B (+0.9%) |
| JS raw | 3,861,896 B | 3,893,740 B | +31,844 B (+0.8%) |
| JS gzip | 1,088,049 B | 1,094,315 B | +6,266 B (+0.6%) |
| CSS | 204,606 B | 220,308 B | +15,702 B |
| WOFF2 fonts | 160,636 B | 160,636 B | 0 B |
| WebP images | 707,586 B | 707,586 B | 0 B |
| PNG images | 112,091 B | 112,091 B | 0 B |
| PWA precache | 88 entries / 4,059.22 KiB | 89 entries / 4,105.57 KiB | +46.35 KiB |
| Largest chunk | `Analytics` 505.62 kB raw | `Analytics` 505.62 kB raw | 0 kB |
| `Home` chunk | — | 55.79 kB raw / 9.74 kB gzip | Modular |

Build completed in `17.89s`. `dist/assets/aistudio`: `false`. Secret scan hits: `[]`.

## 17. Runtime HTTP & Health Smoke Checks — `PASS`
After `restart_dev_server`:
- `GET /` → `200`
- `GET /welcome` → `200`
- `GET /demo` → `200`
- `GET /login` → `200`
- `GET /health/live` → `200 {"ok":true}`
- `GET /health/ready` → `200 {"ok":true,"mode":"firebase-client-sdk","firebase_project_configured":true,"deletion_enabled":false,"youtube_configured":true}`

## 18. Firebase Emulator Security & Concurrency Tests — `BLOCKED`
Blocked in this container because `java` is not installed (`java:missing`). Run `firestore.rules.test.ts` in CI or a Java-equipped staging environment before deploying rule changes or enabling account erasure.

## 19. Docker Build & Container Probes — `BLOCKED`
Blocked in this container because `docker` is not installed (`docker:missing`). Run container image build and readiness probes in CI.

## 20. Authenticated Playwright E2E & Visual Diff Verification — `NOT TESTED`
Playwright browser suite was not executed in this container against live authenticated Firebase state. Must be executed in CI/staging across desktop (1440px), tablet (1024px/768px), and mobile (390px) viewports in both Dark Graphite and Light Warm Paper themes.

## 21. Lighthouse / Web Vitals Audit — `NOT TESTED`
Not measured in this container. Run Lighthouse against staging before expanding beta access.

## 22. Production Data & Destructive Operations — `DEFERRED`
Zero production data mutations, zero Firestore rule deploys, zero `.env` changes, and zero destructive migrations were performed. `ACCOUNT_ERASURE` remains disabled in production.

## 23. Required Next Verification Steps Before Broader Beta
1. Push changes from a Git-enabled environment and run full CI (including Firebase emulator rules/transaction tests and Docker build).
2. Run authenticated Playwright suite and inspect Dark Graphite + Light Warm Paper screenshots at 1440px, 1024px, and 390px (including `/welcome`, `/demo`, `/`, `/planner`, `/practice`, and `/analytics`).
3. Verify keyboard-only navigation, reduced-motion behavior, and screen reader labels on the redesigned dashboard.
4. Keep `ACCOUNT_ERASURE` disabled until emulator/staging erasure tests pass and explicit approval is given.
