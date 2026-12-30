# Currio 3.0 — Final Pre-Beta Stabilization & Release Candidate Report

**Release identifier (suggested):** `v3.0.0-beta.1`  
**Target repository:** `https://github.com/Ritesh7009/StudyOS`  
**Target production URL:** `https://currio.ai.studio/`  
**Firebase Project ID:** `turnkey-pipe-6n96h`  
**Named Firestore Database ID:** `ai-studio-studyos-fa133adf-acce-4b15-87c3-7802069fd2f0`  
**Dev URL:** `https://ais-dev-fbzqdx2h4zrc2ksiyyn5z5-197462816764.asia-southeast1.run.app`  
**Shared URL:** `https://ais-pre-fbzqdx2h4zrc2ksiyyn5z5-197462816764.asia-southeast1.run.app`

---

## Final Release Verdict

**`CONDITIONALLY READY — PRODUCTION VERIFICATION REQUIRED`**

All local stabilization fixes, typechecks, ESLint checks (including `firestore.rules`), unit tests (46/46), regression tests (34/34), route boundary tests (1/1), production Vite/PWA build, and live dev-server smoke checks succeeded. However, this container does not have Java (required for Firebase emulators), Docker, or a `.git` directory, and no interactive browser/Playwright session or production Firestore rules deployment was executed. Those checks must run in CI/staging or an authorized local environment before inviting private beta users.

---

## 1. Starting Commit
- **Environment status:** `NO_GIT_DIR` (no `.git` directory present in this workspace).
- **Last reviewed reference commit (from brief):** `42fb2da005d173eae766142acf08aa07ce029d39`.

## 2. Final Commit
- Not created (`NO_GIT_DIR`). Do not consider these workspace changes committed or pushed until synchronized into GitHub.

## 3. Working Branch
- Not created (`NO_GIT_DIR`). Suggested release branch after sync: `release/currio-3-beta-rc1`.

## 4. Pull Request URL
- Unavailable (`NO_GIT_DIR`). Open a PR from `release/currio-3-beta-rc1` against `main` after pushing the modified files below.

## 5. Changed Files in This Stabilization Pass

| File | Summary of Change |
|------|-------------------|
| `src/types/index.ts` | Added `SequenceMode` (`"parallel" \| "prerequisites" \| "strict"`). Extended `PlannerPreview` with optional `skipped_optional`, `allocated_minutes`, `unused_capacity_minutes`, `unused_reason`, and `sequence_mode`. Extended `AnalyticsData` with optional `course_time` and `unattributed_seconds`. |
| `src/lib/plan.ts` | Upgraded `fillBlocks` to support `"parallel"`, `"prerequisites"`, and `"strict"` sequencing (retaining boolean backward compatibility), guard nullable `course_id`, track `allocated`, `unused`, `overflow`, and honest `unusedReason`. Added pure `distributeMissedTasks` helper. |
| `src/lib/workload.ts` | Exported `inferExerciseWeek` (structured `week` first, legacy `W1`/`Week 2` regex fallback) and deterministic `suggestPracticeSchedule` without mutating existing records. |
| `src/services/firestoreApi.ts` | Added `inFlightImports` Map to deduplicate simultaneous double-click imports; sanitized `item.thumbnail` via `safeHttpUrl` in `runImportStructuredCourse`; normalized/validated `week` (`null` or integer `1..999`) on `practice` POST/PATCH; updated `planner/preview` and `planner/apply` for `sequence_mode`, `skipped_optional`, unused capacity explanation, timezone consistency, and per-mode date ordering; computed real `course_time` and `unattributed_seconds` in `analytics` across active and archived courses. |
| `src/features/planner/Planner.tsx` | Replaced single course-order checkbox with three plain-language radio modes (`parallel`, `prerequisites`, `strict` — keeping `"Follow the recommended course order"`), formatted preview durations in hours & minutes with unused capacity reasons, and replaced instant overdue mutation with `RecoverOverdueModal` (checkbox selection, preview, Distribute / Single Date / Backlog). |
| `src/features/planner/Practice.tsx` | Added `Unscheduled` summary card, `Unscheduled` and `Current week` status filters, read-only `(Detected: Week N)` hint for legacy unscheduled titles, and optional `ScheduleExistingModal` that patches only `scheduled_date` and changed `week`. |
| `src/features/feedback/BetaFeedback.tsx` | Added clear user guidance next to `Open email draft` when `VITE_SUPPORT_EMAIL` is configured, and an explicit fallback message directing users to copy or export Markdown/JSON when no support email is configured. |
| `src/features/analytics/Analytics.tsx` | Added a **Time by course** card (rendered only when real attributed or unattributed session seconds exist), showing `(Archived)` labels and an honest **Unassigned** row for sessions without a linked lesson. |
| `tests/study-schedule.test.ts` | Added unit tests covering `fillBlocks` (`parallel`, `prerequisites`, `strict`, partial lessons, 12-lesson cap, `unusedReason`), `distributeMissedTasks`, `inferExerciseWeek`, `practiceOrder`, and `suggestPracticeSchedule`. |
| `docs/beta-release-candidate.md` | This release candidate report. |

### Previously Completed Changes Preserved Intact
- Approved landing page layout, copy, typography, themes, and scroll motion (`src/features/marketing/Landing.tsx`, `landing.css`).
- Redesigned `/demo` workspace and transition, including the subsequent 1024px fix in `src/features/marketing/demo.css` (not overwritten).
- Create-course modal background color fix (`src/styles/main.css`, `src/styles/workspace.css`).

---

## 6. Issues Discovered, Root Causes & Implemented Fixes

| # | Issue Discovered | Root Cause | Implemented Fix |
|---|------------------|------------|-----------------|
| 1 | Independent courses with separate routine blocks (e.g., DSA, Python, FastAPI) were blocked from filling matching blocks. | `fillBlocks` accepted only `ordered: boolean`, defaulting `respect_prerequisites: true`, and halted on the first non-matching course block. | Added explicit `SequenceMode` (`parallel`, `prerequisites`, `strict`) across `plan.ts`, `firestoreApi.ts`, and `Planner.tsx`. `parallel` fills matching blocks concurrently; `prerequisites` blocks only courses with unfinished declared dependencies; `strict` preserves sequential order. |
| 2 | `planner/apply` rejected valid parallel/prerequisite schedules when courses fell on different routine days. | `planner/apply` enforced a global non-decreasing lesson date whenever `respect_prerequisites` was truthy, and did not read the profile `timezone` inside the transaction. | Read `timezone` from the profile snapshot in the transaction; validate global ordering only for `strict`, and per-course non-decreasing ordering for `parallel` and `prerequisites`. |
| 3 | Planner preview hid skipped optional lessons, unused matching routine capacity, and raw minutes were hard to scan. | `planner/preview` did not compute or return `skipped_optional`, `allocated_minutes`, `unused_capacity_minutes`, or `unused_reason`; `Planner.tsx` displayed raw minutes. | Computed and returned honest metrics in `fillBlocks` / `planner/preview`; displayed hours & minutes with plain-language `unused_reason` in `Planner.tsx`. |
| 4 | `Recover N untimed` immediately mutated all overdue tasks with no preview or Backlog/Distribute option. | Button bypassed selection/preview and offered no recovery strategy. | Added `RecoverOverdueModal` with checkbox selection, preview table, **Distribute across available future study slots**, **Reschedule all to one date**, and **Move to backlog**. Missed work is never deleted. |
| 5 | Existing unscheduled practice items (including legacy `W1`/`Week 2` titles) had no bulk scheduling view or `Current week`/`Unscheduled` filters. | Practice UI lacked `unscheduled` / `this_week` filters and an opt-in scheduling assistant. | Added `Unscheduled` summary card, `Current week` + `Unscheduled` filters, read-only detected week hints, and `ScheduleExistingModal` patching only `scheduled_date` and changed `week` without touching answers, drafts, attempts, completion, or existing dates. |
| 6 | Practice POST/PATCH accepted invalid/empty `week` values that could fail Firestore rule validation. | `firestoreApi.ts` forwarded `week` without normalizing `""` → `null` or checking integer bounds `1..999`. | Normalized empty/null `week` to `null` and validated integer range `1..999` on both POST and PATCH. |
| 7 | Simultaneous double-click course imports could start duplicate batches, and invalid thumbnail strings could abort a 400-lesson batch. | `processedImportKeys` was populated only after completion, and `item.thumbnail` was not sanitized before write. | Added `inFlightImports` Map keyed by `idempKey` so concurrent clicks share one promise; sanitized `item.thumbnail` via `safeHttpUrl(...).slice(0, 1000)` catching bad schemes to `""`. |
| 8 | Beta feedback review modal lacked clear guidance for opening mail drafts or when `VITE_SUPPORT_EMAIL` is unset. | Only a bare `mailto:` anchor rendered when configured; nothing explained the fallback when unset. | Added plain-language mail-app notice when configured and copy/Markdown/JSON guidance when unset. |
| 9 | Analytics did not break down recorded session time by course. | `analytics` response only returned total seconds and daily totals. | Computed real `course_time` (active + archived courses) and `unattributed_seconds` in `firestoreApi.ts` from actual recorded sessions linked to lessons; added honest **Time by course** card with **Unassigned** row in `Analytics.tsx`. |

---

## 7. Verification Evidence

Executed directly in this workspace after all code changes:

- `npm run typecheck` (`tsc -p tsconfig.json && tsc -p tsconfig.server.json`): **exit 0**
- `npm run lint` (`eslint src server server.ts tests firestore.rules firestore.rules.test.ts vite.config.ts playwright.config.ts`): **exit 0**
- `npx eslint firestore.rules`: **exit 0**
- `npm test`: **exit 0** — **46/46 unit tests passed**, **34/34 regression tests passed** (80/80 total)
- `npm run build`: **exit 0** — built in **16.06s**; `PWA v2.0.0 generateSW precache 88 entries (4059.22 KiB)`
- `npm run test:routes`: **exit 0** — **1/1 passed**
- `compile_applet` + `lint_applet` (co-executed): **both succeeded**
- `restart_dev_server` + HTTP smoke checks against `http://127.0.0.1:3000`:
  - `/` → **HTTP 200**
  - `/demo` → **HTTP 200**
  - `/login` → **HTTP 200**
  - `/health/live` → **HTTP 200** (`{"ok":true}`)
  - `/health/ready` → **HTTP 200** (`{"ok":true,"mode":"firebase-client-sdk","firebase_project_configured":true,"deletion_enabled":false,"youtube_configured":true}`)
- Build cleanliness check on `dist/`:
  - `dist/assets/aistudio` present: **`false`**
  - Secret pattern scan (`YOUTUBE_API_KEY`, `FIREBASE_PRIVATE_KEY`, `BEGIN PRIVATE KEY`, `client_secret`) inside `dist/` text assets: **0 hits**

---

## 8. Existing Functionality Preserved
- Landing page design, approved copy, scroll motion, and routes (`/`, `/demo`, `/login`, `/courses`, `/planner`, `/practice`, `/revision`, `/mistakes`, `/analytics`, `/library`, `/feedback`, `/settings`).
- 1024px `/demo` fix in `src/features/marketing/demo.css`.
- Create-course modal background color fix in `src/styles/main.css` and `src/styles/workspace.css`.
- `Workspace` keyed by `user.id` in `src/main.tsx` for clean account isolation on account switch.
- Strict server-side YouTube proxy allowlist, rate limiting, CSRF header `X-StudyOS: 1`, `verifyIdToken`, security headers, and server-only `YOUTUBE_API_KEY` in `server.ts`.
- Backward compatibility for legacy boolean `respect_prerequisites` in planner requests and existing Firestore documents lacking optional `week` or `sequence_mode` fields.
- Existing `NewUserOnboarding`, `Home` UID-scoped focus, `Settings` partial-export warnings, and provider-aware deletion gate remain intact.

---

## 9. Data Compatibility
- No destructive migrations were performed.
- All newly added TypeScript fields (`sequence_mode`, `skipped_optional`, `allocated_minutes`, `unused_capacity_minutes`, `unused_reason`, `course_time`, `unattributed_seconds`) are optional.
- Practice `week` remains nullable (`null` or integer `1..999`). Existing items without `week` or `scheduled_date` are never auto-modified on load; scheduling them is strictly opt-in via `ScheduleExistingModal`.
- Overdue task recovery never deletes records and moves/distributes only user-selected tasks.
- Analytics **Time by course** attributes only sessions linked to a real `lessonId` (including archived courses) and places unlinked manual/focus time honestly under **Unassigned**.

---

## 10. Firebase Rules Compatibility
- `firestore.rules` was **not modified** and passed `npx eslint firestore.rules` and full project ESLint.
- All client writes introduced or tightened in this pass match existing rules:
  - `practice` `week` normalized to `null` or integer `1..999`.
  - `courses`/`lessons` `thumbnail` sanitized via `safeHttpUrl` (valid `http(s)://` URL or `""`).
  - `tasks` recovery updates only `date` and timing fields already allowed by `firestore.rules`.
- **Emulator rule tests (`npm run test:emulators`) could NOT be run here** because `java` is not installed in this container.
- **Rules were NOT deployed to production.** When authorized, review and deploy against the named database with:
  ```bash
  firebase deploy --only firestore:rules --project turnkey-pipe-6n96h --config firebase.production.json
  ```
  (Confirm `firebase.production.json` targets named database `ai-studio-studyos-fa133adf-acce-4b15-87c3-7802069fd2f0` before executing.)

---

## 11. Production Configuration Status
- `firebase-applet-config.json` confirmed targeting project `turnkey-pipe-6n96h` and named database `ai-studio-studyos-fa133adf-acce-4b15-87c3-7802069fd2f0`.
- `firebase.production.json` confirmed targeting named database `ai-studio-studyos-fa133adf-acce-4b15-87c3-7802069fd2f0`.
- `firebase.json` emulator configuration remains isolated (`demo-currio`, auth `127.0.0.1:9099`, firestore `127.0.0.1:8089`).
- Secret grep across `src`, `server`, `server.ts` confirmed: only `YOUTUBE_API_KEY` is used server-side in `server.ts`; `VITE_*` variables are limited to `VITE_SUPPORT_EMAIL`, `VITE_PRIVACY_EMAIL`, `VITE_RETENTION_NOTICE`, and `VITE_API_BASE_URL`.
- Live `/health/ready` reports `youtube_configured: true`, `firebase_project_configured: true`, and `deletion_enabled: false` (server-side Admin SDK account deletion is intentionally gated off in this runtime).
- `.gitignore`, `.dockerignore`, and `vite.config.ts` (`closeBundle` + Workbox `globIgnores`) all exclude `public/assets/aistudio/` from git, Docker, `dist/`, and PWA precache.

---

## 12. Test Counts & Results

| Suite | Command | Result | Details |
|-------|---------|--------|---------|
| TypeScript | `npm run typecheck` | PASS | Client + server tsconfigs, 0 errors |
| ESLint | `npm run lint` | PASS | `src`, `server`, `server.ts`, `tests`, `firestore.rules`, `firestore.rules.test.ts`, Vite/Playwright configs |
| Rules ESLint | `npx eslint firestore.rules` | PASS | 0 errors |
| Unit tests | `npm test` (unit) | PASS | **46 / 46** passed (includes 3 new test blocks in `tests/study-schedule.test.ts`) |
| Regression tests | `npm test` (regression) | PASS | **34 / 34** passed |
| Route boundary test | `npm run test:routes` | PASS | **1 / 1** passed |
| Production build | `npm run build` | PASS | Built in 16.06s; 88 precache entries (`4059.22 KiB`); chunk warning: `Analytics` 505.62 kB |
| Applet compile + lint | `compile_applet` + `lint_applet` | PASS | Both succeeded in parallel |
| Firebase emulators | `npm run test:emulators` | BLOCKED | `java` not found in container |
| Playwright E2E | `npx playwright test` | NOT TESTED | No browser/emulator session executed in this pass |
| Docker build/probe | `docker build` | BLOCKED | `docker` not found in container |

---

## 13. GitHub Actions Links
- Unavailable (`NO_GIT_DIR`, no push performed from this container). Once pushed to `https://github.com/Ritesh7009/StudyOS`, verify the workflow in `.github/workflows/ci.yml` on GitHub Actions, including the emulator and Playwright jobs.

---

## 14. Responsive Verification
- **NOT TESTED** in a live multi-viewport browser matrix (360px, 390px, 768px, 1024px, 1280px, 1440px) during this container session.
- Existing 1024px `/demo` fix in `src/features/marketing/demo.css` and mobile bottom-nav clearance rules verified by regression test #33 and preserved untouched.

---

## 15. Bundle Comparison (`dist/`)

| Metric | Prior GitHub Reference | Current Build | Delta |
|--------|------------------------|---------------|-------|
| PWA precache entries | 88 entries | 88 entries | 0 |
| PWA precache size | 3,335 KiB | 4,059.22 KiB | +724.22 KiB |
| Baseline precache (start of this turn) | 4,032.20 KiB | 4,059.22 KiB | +27.02 KiB (new Planner/Practice/Analytics UI + tests not bundled) |
| Total `dist/` bytes | — | 5,070,232 B (95 files) | — |
| Total JS (raw / gzip) | — | 3,861,896 B / 1,088,049 B | — |
| Entry HTML + modulepreload JS (raw / gzip) | — | 1,027,510 B / 324,391 B | — |
| CSS total | — | 204,606 B | — |
| WOFF2 fonts | — | 160,636 B | — |
| WebP images | — | 707,586 B | — |
| PNG images | — | 112,091 B | — |
| Largest lazy chunk | — | `Analytics-CrJhiENf.js` (505.62 kB raw / 141.81 kB gzip) | Rollup >500 kB warning (Recharts) |

*Note:* The +27.02 KiB growth during this stabilization turn comes from the new Planner sequence/recovery controls, Practice scheduling assistant, and Analytics Time-by-course view. Precache growth vs. the earlier GitHub snapshot is largely from prior visual/asset/landing additions (fonts, WebP covers, Motion/flagship UI chunks) and should be reviewed when planning future lazy-splitting (e.g., splitting Recharts inside Analytics).

---

## 16. Remaining Limitations
1. **Emulator tests blocked locally:** `java` is missing, so `firestore.rules.test.ts` and emulator-backed integration/Playwright tests could not run here.
2. **Docker unavailable locally:** Container build and production-image health checks were not executed here.
3. **No `.git` directory:** Branching, commits, PR creation, tagging (`v3.0.0-beta.1`), and GitHub Actions triggers cannot be executed from this workspace.
4. **Live deletion disabled in this runtime:** `/health/ready` reports `deletion_enabled: false`; verify production Admin SDK configuration before advertising self-serve account deletion to beta users.
5. **Email feedback draft depends on `VITE_SUPPORT_EMAIL`:** Builds without `VITE_SUPPORT_EMAIL` fall back cleanly to copy/Markdown/JSON export (now explicitly communicated in the modal).
6. **Large `Analytics` chunk (505.62 kB raw):** Non-blocking Vite warning due to Recharts; acceptable for beta, candidate for post-beta lazy splitting.

---

## 17. Deferred Nonessential Features
- **Automatic playback-based study tracking:** Intentionally left **DEFERRED / OFF** per Section 11 of the stabilization brief to protect the integrity of explicit manual logs and focus-timer records.
- **Direct server-side feedback submission:** Not enabled in this build; feedback remains private to the user's account with sanitized manual copy/export and optional `mailto:` draft.
- **Further bundle splitting of `Analytics` / `Notes` chunks:** Deferred to avoid unnecessary churn before private beta.

---

## 18. Deployment Status
- **Production application:** **NOT deployed** from this session.
- **Production Firestore rules:** **NOT deployed** from this session.
- **GitHub sync:** **NOT pushed** (`NO_GIT_DIR`).
- **Local AI Studio dev server:** Restarted and responding HTTP 200 on `/`, `/demo`, `/login`, `/health/live`, and `/health/ready`.

### Next Steps to Complete Release
1. Sync the modified files (Section 5) into `https://github.com/Ritesh7009/StudyOS` on branch `release/currio-3-beta-rc1`.
2. Open a pull request and confirm all GitHub Actions jobs pass (including `npm run test:emulators`, Playwright E2E, and Docker build).
3. Run the safe production deployment sequence below once CI is green and authorized.
4. Tag `v3.0.0-beta.1` only after production verification succeeds.

---

## 19. Safe Production Deployment Sequence & Rollback Plan

### Deployment Sequence
1. Record the last known-good production deployment revision and commit (`42fb2da005d173eae766142acf08aa07ce029d39` or newer).
2. Record the currently deployed Firestore rules version in Firebase Console (`turnkey-pipe-6n96h` / `ai-studio-studyos-fa133adf-acce-4b15-87c3-7802069fd2f0`).
3. Confirm backward compatibility (all new fields optional; `firestore.rules` unchanged in this pass).
4. Verify `firebase.production.json` targets `ai-studio-studyos-fa133adf-acce-4b15-87c3-7802069fd2f0`; deploy rules only if changed/authorized.
5. Verify Firebase Auth providers, authorized domains (`currio.ai.studio`), and server env vars (`YOUTUBE_API_KEY`, optional `VITE_SUPPORT_EMAIL`, Admin SDK deletion config).
6. Publish the CI-verified build to production.
7. Confirm `/health/live`, `/health/ready`, `/`, `/demo`, and `/login` are live.
8. Validate a clean browser session (incognito) and an existing account.
9. Validate new-user onboarding with an authorized disposable account.
10. Spot-check reads/writes: course create/import, lesson note, practice scheduling, planner parallel/prereq/strict preview, analytics **Time by course**, and feedback review modal.
11. Confirm PWA service worker updates cleanly without stale chunk errors.
12. Verify feedback copy/export (and `mailto:` draft if `VITE_SUPPORT_EMAIL` is set).

### Rollback Plan
1. Re-publish the previously recorded production build (Cloud Run / hosting revision) or revert the release commit (`42fb2da005d173eae766142acf08aa07ce029d39`).
2. Keep existing Firestore rules if unchanged; otherwise restore the previously recorded compatible rules version from Firebase Console.
3. All new document fields (`week`, `sequence_mode`, etc.) are optional and backward-compatible—**do NOT delete user data** to roll back.
4. Trigger a fresh service worker check / hard refresh if users cached the newer `sw.js`.
5. Re-verify `/health/ready`, sign-in, dashboard load, and existing course/note/practice reads after rollback.

---

## 20. Private Beta Testing Checklist
- [ ] Sign up / sign in with a fresh disposable account; complete or skip onboarding; confirm failure retry preserves inputs.
- [ ] Sign out and sign in with a second account; confirm zero leaked cached data, drafts, focus course, or offline notes.
- [ ] Import a YouTube playlist (and double-click Import once) — confirm no duplicate course is created and bad thumbnails do not abort import.
- [ ] Create a course manually; verify modal contrast/background in both light and dark themes.
- [ ] Create routines for 2–3 courses; generate a study plan in **Parallel**, **Respect explicit prerequisites**, and **Follow the recommended course order** modes; verify hours/minutes and unused-capacity messages.
- [ ] Test **Recover overdue** with Distribute, single date, and Move to backlog; confirm nothing is deleted.
- [ ] Open Practice → check **Unscheduled** and **Current week** filters → run **Schedule existing exercises** on legacy `W1`/`Week 2` items; confirm existing answers, drafts, attempts, completion, and scheduled dates stay untouched.
- [ ] Log a lesson-linked focus session and an unlinked manual session; verify **Analytics → Time by course** shows the real course total and **Unassigned** row accurately.
- [ ] Open Beta feedback → **Review & share** → confirm mailto notice (if configured) or copy/export fallback (if unset) and verify PII redaction.
- [ ] Export account JSON from Settings; verify any warning is surfaced clearly if historical attempts cannot be fetched.
- [ ] Test mobile layout at 360px / 390px and tablet at 768px / 1024px (including `/demo`).
- [ ] Confirm offline/PWA reload behavior and keyboard focus navigation in Planner, Practice, and modals.

---

## 21. Final Verification Matrix

| Area | Status | Evidence | Remaining risk |
|------|--------|----------|----------------|
| Authentication | NOT TESTED | Code audit passed (`refresh`, `accept`, `onAuthStateChanged`, ID token retry); no live browser/emulator sign-in executed. | Live provider redirects and token expiry need staging verification. |
| New-user onboarding | PASS | Audited `NewUserOnboarding.tsx` (retains inputs on failure, offers Retry & Skip, checks `result?.ok`); unit/build checks green. | Manual run with disposable production account pending. |
| Dashboard | PASS | Audited `Home.tsx` (UID-scoped focus key, safe archived/completed fallback); regression tests green. | Live multi-course visual check pending. |
| Course import | PASS | Fixed concurrent double-click race (`inFlightImports`) and sanitized `item.thumbnail`; `server.ts` YouTube allowlist/auth audited; `/health/ready` shows `youtube_configured: true`. | Large 400-lesson live YouTube import not re-run here. |
| Course management | PASS | Prior modal background fix preserved; `typecheck`/`lint`/`npm test`/`build` green. | Live theme/contrast re-check pending. |
| Curriculum | PASS | Preserved intact; `typecheck` and regression checks green (`tests/beta-features.test.ts` chapter order test passed). | Full interactive reordering not re-run here. |
| Video player | NOT TESTED | No regressions introduced; automatic playback tracking intentionally deferred. | Live YouTube iframe playback & checkpointing need browser check. |
| Notes | PASS | Scoped offline note cache & migration unit tests passed; build clean. | Offline-to-online sync conflict check needs live browser/emulator run. |
| Library | PASS | `typecheck`, `lint`, regression tests green; no destructive changes made. | Interactive filter/add smoke test pending in browser. |
| Practice | PASS | Added `Unscheduled` / `Current week` filters, read-only week hints, `ScheduleExistingModal`, `week` validation; new unit tests passed. | Live bulk PATCH against Firestore emulator/staging pending. |
| Flashcards | PASS | Regression test #24 (empty vs due queue + CSV formula guard) passed; `typecheck`/`lint`/`build` green. | Interactive review session pending in browser. |
| Mistake Notebook | PASS | Regression test #34 (retry & per-row busy guards) passed; `mistakeHelpers` unit test passed. | Live CRUD smoke test pending in browser. |
| Study timer | PASS | `studyClock` and study-interval unit tests passed; auto playback tracking deferred. | Live multi-tab/background timer check pending. |
| Planner | PASS | Added `parallel` / `prerequisites` / `strict` modes, hours/minutes + unused-capacity reasons, `RecoverOverdueModal`; unit + regression tests (#23) passed. | Live apply transaction against Firestore emulator pending. |
| Routine allocation | PASS | `previewRoutine`, `fillBlocks` (3 modes, 12-lesson cap, partial lessons), and `distributeMissedTasks` unit tests all passed. | Live multi-timezone DST check pending in browser. |
| Analytics | PASS | Added real `course_time` & `unattributed_seconds` + **Time by course** card; `typecheck`/`lint`/`build` green. | Large `Analytics` chunk (505.62 kB raw) warning; live session attribution check pending. |
| Feedback | PASS | Clarified mailto vs copy/export fallback Copy in `BetaFeedback.tsx`; `shareFeedback` redaction & regression tests (#29, #34) passed. | Verify `VITE_SUPPORT_EMAIL` in production build if email drafts desired. |
| Settings | PASS | Audited export warnings & deletion gate; regression tests #25, #30, #34 passed. | Live provider reauth check pending. |
| Account export | PASS | Audited `api.ts` + `Settings.tsx` (`failed_collections`, `currio-personal-incomplete.json`, device drafts, account-change guards). | Live export with Admin SDK `/api/v1/account/attempts` pending. |
| Account deletion | BLOCKED | `/health/ready` reports `deletion_enabled: false` in this runtime. | Enable/verify Admin SDK deletion config in production before launch. |
| Firebase rules | BLOCKED | `npx eslint firestore.rules` passed and schema matches client writes; `npm run test:emulators` blocked (`java` not found). | Must run `npm run test:emulators` in CI or local env with Java. |
| Account isolation | PASS | `<Workspace key={user.id} />`, `accept()` cache clear, `clearUserBrowserStorage` unit tests passed. | Live two-account switch check pending in browser. |
| Mobile layout | NOT TESTED | Regression #33 (mobile toaster/bottom-nav clearance) and 1024px `/demo` fix preserved; no live viewport testing executed here. | Test 360px, 390px, 768px, 1024px, 1280px, 1440px before launch. |
| Accessibility | PASS | Regression #27 (a11y labels, `PracticeSectionNav`) passed; radio labels, `role="alert"`, `aria-label`, and `aria-pressed` added to new UI controls. | Manual screen-reader & keyboard sweep pending in browser. |
| Performance | PASS | Build green (`16.06s`), `dist/` measured (`5.07 MB` total, `324 KiB` entry JS gzip), zero `assets/aistudio` or secrets leaked. | `Analytics` chunk 505.62 kB raw; precache up from 3,335 KiB snapshot to 4,059 KiB. |
| Browser verification | NOT TESTED | `restart_dev_server` + HTTP 200 smoke checks passed on `/`, `/demo`, `/login`, `/health/live`, `/health/ready`. No interactive Playwright run executed. | Run Playwright suite in CI/staging. |
| Docker verification | BLOCKED | `docker` command not available in this container. | Run Docker build & container health probes in CI. |
| Production deployment | NOT TESTED | Not authorized/executed from this container; `NO_GIT_DIR`. | Push to GitHub, pass CI, deploy to production, verify live URL. |
