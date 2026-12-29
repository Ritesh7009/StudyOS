# Currio — Pre-Beta Readiness Report

**Final Verdict:** `CONDITIONALLY READY`

The two confirmed GitHub Actions Playwright failures (`tests/workspace.spec.ts:488` and `:637`) and the confirmed Quick Study ranking bug have been resolved in the workspace, backed by expanded unit and browser regression tests. Local static, unit, regression, route, production build, and `dist/` hygiene checks all pass (**33/33** unit, **34/34** regression, **1/1** route). Final sign-off remains **conditional** on pushing these changes to GitHub so all 4 CI jobs (including Firebase emulator, Playwright browser, and Docker) pass, deploying the updated build, and completing live authenticated smoke checks on `https://currio.ai.studio`.

---

## 1. Status Separation

| Stage | Status | Notes |
| --- | --- | --- |
| Workspace implementation | **PASS** | All confirmed defects fixed and documented in source and tests |
| Local verification | **PASS** | `bun install --frozen-lockfile --ignore-scripts`, `typecheck`, `lint`, `eslint firestore.rules`, `33/33` unit, `34/34` regression, `1/1` route, `vite build`, and `dist/` hygiene all green; emulator/Playwright/Docker are **BLOCKED** locally (missing `java`, `chromium`/`google-chrome`, `docker`) |
| GitHub sync | **NOT RUN** | Workspace has no `.git` repository (`NO_GIT`) |
| GitHub Actions | **FAIL** (last remote run) | Latest inspected run `52497005992` on commit `e4db5e528d552442db8dfcdf17cff42051e3ad04`: Static, Firebase, and Docker passed; Browser failed **19/21** (both failing assertions are now fixed in the workspace) |
| Production deploy | **NOT RUN** (this pass) | Prior reviewed `firestore.rules` remain deployed via `fax.DeployRules` to `turnkey-pipe-6n96h` / `ai-studio-studyos-fa133adf-acce-4b15-87c3-7802069fd2f0`; **not redeployed** in this pass |
| Production smoke testing | **NOT RUN** | Requires an authorized disposable account on `https://currio.ai.studio` (never run destructive tests on `7009allthings@gmail.com`) |

---

## 2. Environment & Reference Baseline

| Item | Detail |
| --- | --- |
| Target repository | `https://github.com/Ritesh7009/StudyOS` |
| Reviewed commit | `e4db5e528d552442db8dfcdf17cff42051e3ad04` |
| Latest inspected CI run | `https://github.com/Ritesh7009/StudyOS/actions/runs/52497005992` (failed job: `162409075661`) |
| Production app URL | `https://currio.ai.studio` |
| Firebase project / named DB | `turnkey-pipe-6n96h` / `ai-studio-studyos-fa133adf-acce-4b15-87c3-7802069fd2f0` |
| Local Git checkout (`.git`) | Unavailable (`fatal: not a git repository`) |
| Available local tooling | `bun`, `npx`, Node.js |
| Missing local tooling | `java`, `chromium`, `google-chrome`, `docker` |

---

## 3. Confirmed Defects, Root Causes & Fixes

| # | Defect | Root Cause | Fix Applied |
| --- | --- | --- | --- |
| 1 | CI Playwright failure (`tests/workspace.spec.ts:488`) | Outdated assertion expected `"0 of 60 minutes scheduled"`, whereas `Planner.tsx` now renders `"0 min of 1h scheduled"` | Added `aria-label="Today's capacity"` `<section>` landmark in `Planner.tsx` (fixing its closing `</section>` tag) and scoped the assertion to `page.getByRole("region", { name: "Today's capacity" }).getByText("0 min of 1h scheduled", { exact: true })` plus asserting loading copy is gone |
| 2 | CI Playwright failure (`tests/workspace.spec.ts:637`) | Outdated regex `/1 cards · 1 decks/` after pluralization was fixed | Replaced with exact full-text assertion `"Spaced repetition · 1 due today · 1 card · 1 deck"` (avoiding a nested `<span>` that would trigger a strict-mode collision with line 365's `/501 cards/`) |
| 3 | Quick Study dropped overdue practice behind future current-lesson practice | `rankPractice()` gave future current-lesson items the same score (`2`) as overdue non-current items, then discarded the practice step if index `0` was future | Rewrote `src/lib/quickStudy.ts` with strict eligibility-before-selection and 12-tier `practiceBucket` ordering (overdue `0–2` → due today `3–5` → unscheduled `6–8` → future `9–11`), deterministic tie-breaking, deduplication, and completed-item exclusion |
| 4 | Quick Study copied unrelated course-wide task dates onto every practice item | `QuickStudy.tsx` fell back to `earliestTaskDateByCourse` when linking tasks to practice items | Updated `src/features/planner/QuickStudy.tsx` to derive `scheduled_date` strictly from explicit `scheduled_date` or exact `lesson_id` match on incomplete `Practice` tasks, added reactive midnight `today` refresh, and passed `done`, `created_at`, `resolved`, `next_review`, and `completed` |
| 5 | Remaining raw minutes / plural strings | A few surfaces still displayed raw `{m}m` or `note(s)` / `missed attempt(s)` / `lessons` | Applied `formatDurationMinutes` and `pluralize` in `QuickStudy.tsx`, `Analytics.tsx`, `Builder.tsx`, and `Import.tsx` |
| 6 | Planner retry button could be clicked repeatedly during refetch | Missing `disabled` / busy copy on preferences retry button | Updated `Planner.tsx` retry control to `disabled={prefs.isFetching}` with `"Retrying…"` / `"Couldn't load target (retry)"` |

---

## 4. Changed Files (This Pass)

- `src/lib/quickStudy.ts` — 12-tier `practiceBucket`, eligibility-before-selection, `rankTasks`, `rankMistakes`, `dedupeById`, `seenStepIds`, completed `currentLesson` exclusion, future-only fallback subtitle.
- `src/features/planner/QuickStudy.tsx` — reactive `today` state (60s interval + window `focus`), exact `lesson_id` task-date matching only, complete item metadata forwarding, `formatDurationMinutes`.
- `src/features/planner/Planner.tsx` — `<section aria-label="Today's capacity">` landmark with matching `</section>`, retry button `disabled={prefs.isFetching}` and busy label.
- `src/features/analytics/Analytics.tsx` — `formatDurationMinutes` chip and `pluralize` for `note` / `missed attempt`.
- `src/features/courses/Builder.tsx` — `pluralize` for module lesson counts.
- `src/features/courses/Import.tsx` — `pluralize` in review summary heading and module rows.
- `tests/beta-features.test.ts` — added `format.ts` coverage (`120`, `300`, `330` min; `course`/`review` plurals) and all 17 deterministic Quick Study scenarios.
- `tests/workspace.spec.ts` — updated lines `488` and `637`; added Landing subject-switcher sync test (rapid switches, keyboard `Enter`, reduced motion, `390×844` mobile) and Planner daily-target no-flash regression test (`300` → `120` → fresh user `60`).
- `docs/beta-readiness.md` — this consolidated report.

---

## 5. Quick Study Prioritization Algorithm & Repro Verification

- **Strict tiers (`practiceBucket`):**
  - Overdue (`scheduled_date < today`): current lesson `0`, current course `1`, other `2`
  - Due today (`scheduled_date === today`): current lesson `3`, current course `4`, other `5`
  - Unscheduled (`!scheduled_date`): current lesson `6`, current course `7`, other `8`
  - Future (`scheduled_date > today`): current lesson `9`, current course `10`, other `11`
- **Deterministic tie-breaking:** `scheduled_date` → `created_at` → `title` → `id`.
- **Eligibility-before-selection:** Future practice is only selected when zero non-future eligible practice items **and** zero relevant alternatives exist (labeled `"Scheduled for YYYY-MM-DD"`).
- **Direct repro check (`node --import tsx`):**
  - **Before fix:** `NONE (BUG: overdue practice dropped!)`
  - **After fix:** `{ id: 'practice-p-overdue', kind: 'practice', title: 'Practice: Overdue Practice', subtitle: 'Overdue practice', minutes: 10, href: '/practice', done: false }`

---

## 6. Verification Results

### Executed Locally
| Check | Result | Details |
| --- | --- | --- |
| `bun install --frozen-lockfile --ignore-scripts` | **PASS** | `1331 installs across 1309 packages (no changes)` |
| `npm run typecheck` | **PASS** | `tsc -p tsconfig.json && tsc -p tsconfig.server.json` |
| `npm run lint` (`lint_applet`) | **PASS** | `src`, `server`, `server.ts`, `tests`, `firestore.rules`, `firestore.rules.test.ts`, configs |
| `npx eslint firestore.rules` | **PASS** | Clean |
| Unit tests (`npm test`, part 1) | **PASS** | **33/33** passed (`0` failed, `0` skipped; `tests/beta-features.test.ts`: **18/18**) |
| Regression tests (`npm test`, part 2) | **PASS** | **34/34** passed (`0` failed, `0` skipped) |
| Route tests (`npm run test:routes`) | **PASS** | **1/1** passed |
| Production build (`npm run build` / `compile_applet`) | **PASS** | `vite build` completed in `15.38s`; PWA precache: `78 entries (3671.21 KiB)` |
| `dist/` hygiene | **PASS** | `CLEAN_NO_AISTUDIO`; zero `*prompt*`, `*.mp4`, or `*.md` files inside `dist/` |

### Blocked Locally (Run in GitHub Actions)
| Check | Status | Reason |
| --- | --- | --- |
| Firestore security rules emulator tests (`20` tests) | **BLOCKED** | `java` not installed in this container |
| Integration emulator tests (`10` tests) | **BLOCKED** | `java` not installed in this container |
| Playwright browser suite (`23` tests incl. 2 new regression tests) | **BLOCKED** | `chromium` / `google-chrome` not installed in this container |
| Docker build & health checks | **BLOCKED** | `docker` not installed in this container |

### Test Scope Note
- The new Planner Playwright test validates `daily: 300` (no premature `1h`/`60 min`/`over target` flash via `MutationObserver`), `daily: 120`, and a clean isolated browser context for a brand-new user (`1h` default). It intentionally does not inject fake gRPC/WebChannel failures against the live Firestore emulator to keep CI deterministic.

---

## 7. Production Bundle Sizes (`vite build`)

| Asset | Raw Size | Gzip Size |
| --- | --- | --- |
| `dist/assets/Analytics-DOUN2Uiv.js` | `490.61 kB` | `138.55 kB` |
| `dist/assets/Notes-CazxeNTJ.js` | `409.72 kB` | `121.72 kB` |
| `dist/assets/react-dom-DueB73-w.js` | `397.30 kB` | `119.56 kB` |
| `dist/assets/index-C2AaQcNB.js` | `386.47 kB` | `129.16 kB` |
| `dist/alpine.webp` | `311K` | — |
| `dist/assets/firestore-COdmiMDK.js` | `275.40 kB` | `79.40 kB` |
| `dist/assets/index-CK4i3c2N.js` | `210.98 kB` | `68.19 kB` |
| `dist/workbox-b0bf1a19.js` | `176K` | — |
| `dist/assets/Auth-CTAmUIOj.js` | `141.48 kB` | `43.03 kB` |
| `dist/assets/index-C-mEXc5T.css` | `101K` | — |

*(Non-blocking post-beta optimization: consider lazy-splitting charting/editor sub-chunks inside `Analytics` and `Notes`.)*

---

## 8. Data Safety & Firestore Rules

- `firestore.rules`, `firebase.production.json`, and `firebase-applet-config.json` were **not modified** and **not redeployed** in this pass.
- Both configs still target project **`turnkey-pipe-6n96h`** and named database **`ai-studio-studyos-fa133adf-acce-4b15-87c3-7802069fd2f0`**.
- Keep `ACCOUNT_ERASURE` unset in production during the personal beta.
- Never run destructive test flows against `7009allthings@gmail.com`.

---

## 9. 10-Day Personal Beta Checklist & Rollback

### Before Day 1
1. Push these workspace changes to GitHub (`https://github.com/Ritesh7009/StudyOS`) and confirm all 4 CI jobs (`static`, `firebase`, `browser` **23/23**, `docker`) pass.
2. Deploy the updated production build to `https://currio.ai.studio`.
3. Using an authorized disposable account, verify `/mistakes`, `/feedback` (query/fragment stripping), lesson understanding persistence + clear, `/planner` target loading (no `60 min` flash), and Landing subject-switch demo link sync.
4. Open `/courses`, `/notes`, `/bookmarks`, `/practice`, `/revision`, and `/planner` under `7009allthings@gmail.com` to confirm existing study records load cleanly.

### During the 10-Day Beta
- Log friction/bugs via `/feedback` (verify routes omit query strings/fragments).
- Export a backup JSON from `/settings` mid-beta and verify no incomplete-export warning appears.
- Note any Quick Study recommendation surprises after midnight rollover (`Asia/Kolkata`).

### Rollback
- **Application:** Revert the commit on GitHub and redeploy the prior green revision (`5f5f584957ccc7aff8d507ef56183a5e1ed72d23`).
- **Firestore rules (if ever needed):** In Firebase Console → Firestore Database → **`ai-studio-studyos-fa133adf-acce-4b15-87c3-7802069fd2f0`** → Rules → restore the prior published rules revision. Never delete user documents during rollback.
