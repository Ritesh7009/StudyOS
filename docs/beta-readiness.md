# Currio — Pre-Beta Readiness Report

**Final Verdict:** `CONDITIONALLY READY`

All targeted code fixes, accessibility/layout fixes, error/export improvements, unit/regression tests (**56/56**), TypeScript checks, ESLint checks (including `firestore.rules`), route tests (**1/1**), locked dependency check, and production build are complete and passing in this workspace. Full personal-beta readiness remains **conditional** on running the unexecuted CI checks (Firestore/Auth emulators, Playwright Chromium suite, Docker build), publishing the reviewed `firestore.rules` after emulator validation, and confirming the three live smoke checks on `https://currio.ai.studio`.

---

## 1. Environment & Synchronization Boundary

| Item | Status |
| --- | --- |
| Local Git repository (`.git`) | Unavailable in this AI Studio workspace (`NO_GIT`) |
| Target GitHub repository | `https://github.com/Ritesh7009/StudyOS` (baseline commit `9f536d486052739b6cfde1c1fed1bcc3fffecf15`) |
| Baseline failed CI run | `https://github.com/Ritesh7009/StudyOS/actions/runs/52345815580` |
| Firebase project / named DB | `turnkey-pipe-6n96h` / `ai-studio-studyos-fa133adf-acce-4b15-87c3-7802069fd2f0` |
| `bun` | Available (`/usr/local/bin/bun`, `v1.4.5`) — `--frozen-lockfile --ignore-scripts` passed |
| Java JRE / Firestore emulators | Unavailable (`java` not installed) |
| Playwright Chromium binary | Unavailable (`chromium` / `google-chrome` not installed) |
| Docker CLI | Unavailable (`docker` not installed) |
| Outbound GitHub / live site / active rules read | Unavailable from this container |

No `.git` repo was initialized, no remote state was overwritten, and no emulator, CI, Docker, or live production results were fabricated.

---

## 2. Targeted Fixes Completed

### 1. Lesson Understanding End to End
- **Root cause confirmed:** `src/services/firestoreApi.ts` wrote `understanding` on `PUT lessons/:id/understanding`, but both `getCourseFull` (`courses/:id`) and `analytics` mapped `progress` **without returning `understanding`**. As a result, `Learn.tsx` always lost the active selection on refresh.
- **Fixes:**
  - Added `normalizeUnderstanding(value)` helper (`"revisit" | "partial" | "understood" | "independent" | null`) so legacy documents without `understanding` (or unexpected values) safely normalize to `null`.
  - Included `understanding: normalizeUnderstanding(p.understanding)` in `getCourseFull`, `analytics`, `PUT lessons/:id/progress`, `PUT lessons/:id/understanding`, and `POST lessons/:id/complete`.
  - Returned `{ ok: true, understanding: level, progress: { ...next, updated_at: nowIso } }` from `PUT lessons/:id/understanding` and rejected invalid non-empty levels.
  - Added targeted `snapshots.delete(.../progress)` on `/understanding` writes in `firestoreRequest`.
  - Updated `src/components/player/Learn.tsx`:
    - Added `savingUnderstanding`, `understandingError`, and `understandingSeqRef` guard so rapid clicks cannot race and stale concurrent `checkpoint()` responses never overwrite a newer `understanding` choice.
    - Updated cache only **after** a verified successful write, then invalidated course detail and analytics queries.
    - Preserved `seconds`, `ended`, `completed`, and `accessed` fields independently of understanding.
    - Surfaced inline `role="alert"` error message (in addition to toast) if the write fails.

### 2. Mobile 320px / 390px Draft Reset, Toast & Nav Overlap
- **Root cause confirmed:** `<Toaster richColors />` in `src/main.tsx` defaulted to `position="bottom-right"`, stacking directly over the fixed mobile bottom navigation (`.mobile-bottom-nav`) and the `Reset` button after `Save draft`. In addition, `src/styles/main.css` had no `scroll-padding-bottom` on mobile, so scrolling controls into view could leave them tucked behind the fixed bottom nav.
- **Fixes:**
  - Added `ResponsiveToaster` in `src/main.tsx` using `matchMedia("(max-width: 820px)")` to dock toasts at `top-center` (`offset={64}`, `mobileOffset={{ top: 64, left: 12, right: 12 }}`) on mobile and `bottom-right` on desktop, with `closeButton` enabled so notifications stay readable and dismissible without blocking `Reset` or bottom navigation.
  - Added `scroll-padding-top: 72px`, `scroll-padding-bottom: calc(96px + env(safe-area-inset-bottom, 0px))` on `html` and `.shell .page`, and raised `.shell .page` `padding-bottom` to `calc(96px + env(safe-area-inset-bottom, 0px))` inside `@media (max-width: 820px)`.
  - Verified empty-draft behavior in `src/features/planner/Practice.tsx`: `localStorage.getItem(key) ?? original` preserves an intentionally empty **local** draft across reloads, while `POST practice` stores `draft_code: ""` on unset exercises (so `item.draft_code || item.starter_code || ""` remains required to prefill starter code without a Firestore schema/rules change). Added a clear inline notice when the editor is empty over non-empty starter code explaining this behavior and pointing to `Reset`.

### 3. Mistake Notebook & Beta Feedback Reliability and Error UX
- **Root cause confirmed:** `MistakeNotebook.tsx` (and `BetaFeedback.tsx`) had no per-row pending/error state, no duplicate-click guard, and no saved confirmation after `PATCH` + query invalidation. In addition, `src/services/api.ts` did not list `mistakes` or `feedback` in the targeted invalidation map, and `src/services/firestoreApi.ts` did not include them in the targeted `snapshots.delete` list.
- **Fixes:**
  - Added `mistakes` and `feedback` to targeted cache invalidation in `src/services/api.ts` and `src/services/firestoreApi.ts`.
  - Added per-row `rowBusy` and `rowError` state to both `src/features/practice/MistakeNotebook.tsx` and `src/features/feedback/BetaFeedback.tsx`: disables only the affected row during mutation, shows `"Saving…"`, emits `"Mistake marked resolved"` / `"Mistake reopened"` (and `"Feedback resolved"` / `"Feedback reopened"`) only after save + invalidation succeed, and shows inline error without discarding user input or blocking other rows.
  - Replaced raw error dumps on failed `/mistakes` and `/feedback` reads with classified learner-facing guidance (unverified email, permission denied, offline/unreachable, temporary failure), a **Retry** button calling `refetch()`, and sanitized error code display (no URLs or user content).

### 4. Data Portability & Route Sanitization
- Fixed `sanitizeRoutePath` in `src/lib/safeRedirect.ts` so routes without a leading `/` prepend `"/"` **before** `.slice(0, 160)` and whitespace-only strings return `"/"`, matching `firestoreApi.ts` and `firestore.rules`.
- Enhanced `safeOptionalCol` in `src/services/firestoreApi.ts` to emit error-specific guidance (verification, permissions, offline, temporary failure) and an explicit `export_notes.failed_collections` array.
- Updated `src/app/Settings.tsx` JSON export handler to include `failed_collections` in the persistent incomplete-export warning toast while downloading `currio-personal-incomplete.json`.

### 5. Playwright Assertions Updated (`tests/workspace.spec.ts`)
| Scenario | Change Made |
| --- | --- |
| Account deletion | Asserts current signed-out landing heading (`Turn a YouTube playlist into a course you can finish.`) and `Sign in` link, checks `/courses` redirects to `/login`, keeps cancel/reauth/storage cleanup/`auth/user-not-found`/doc removal checks. |
| 501 flashcards | Switches `All Cards` and `Due Today` to `getByRole("tab", ...)` while retaining pagination, deck filtering, search, and CSV row/formula-escaping assertions. |
| Sample organizer | After deselecting `Trim your clips` and building the module, asserts `Blend two shots` heading opens, `Trim your clips` is absent, and `0 of 4 completed` matches the selection. |
| Mobile coding drafts | Runs reload, `Save draft`, cancel `Reset`, confirm `Reset`, and starter-code persistence checks at both `320px` and `390px` with normal clicks (no forced clicks or sleeps). |
| Landing preview | Asserts `02:18` for `Trim your clips` and `06:42` after selecting `Blend two shots`, plus Photography (`02:05`), Python lessons, overflow checks, 3D `FlipCard`, theme toggle, and `Try a sample course`. |
| Mistake Notebook | Waits for verified `"Mistake marked resolved"` / `"Mistake reopened"` toast and Firestore `resolved` state before reload; verifies entry reappears under default `unresolved` filter with created flashcard intact. |
| Beta Feedback | Waits for `"Feedback resolved"` toast and Firestore `resolved === true` before reload; verifies query/hash stripping (`route === "/practice"`). |
| Lesson understanding | Tests all 4 levels (`revisit`, `partial`, `understood`, `independent`) **plus clearing back to `null`**, across reloads, asserting `completed === null` and `Mark complete` remains visible. |

---

## 3. Verification Results

### Executed & Passed in This Workspace
| Command | Result |
| --- | --- |
| `bun install --frozen-lockfile --ignore-scripts` | PASS (`1331` installs checked, no changes) |
| `npm run typecheck` | PASS (`tsc -p tsconfig.json && tsc -p tsconfig.server.json`) |
| `npm run lint` (`lint_applet`) | PASS (zero errors across `src`, `server`, `server.ts`, `tests`, `firestore.rules`, `firestore.rules.test.ts`, configs) |
| `npm test` | PASS — **56/56** (`22` unit + `34` regression, `0` fail, `0` skipped) |
| `npm run build` / `compile_applet` | PASS — `4.6M` `dist/`, 91 precache entries (`4527.04 KiB`), zero `*aistudio*` / `*.mp4` artifacts |
| `npm run test:routes` | PASS — **1/1** |

### Blocked / Not Executed Locally (Run in GitHub CI)
| Command | Blocker |
| --- | --- |
| `npm run test:emulators` | Java JRE and Playwright Chromium binary are not installed in this container |
| `docker compose config --quiet && docker compose build` | `docker` CLI is not installed in this container |
| Live production active-rules inspection & smoke checks | No outbound Firebase Admin / GitHub / `https://currio.ai.studio` access from this container |

Note how CI invokes Playwright: `.github/workflows/ci.yml` installs Temurin Java 25, Bun 1.5.0, Playwright Chromium (`--only-shell`), then runs `npm run test:emulators`, which calls `tests/emulated.sh` (`firestore.rules.test.ts` → `tests/integration.test.ts` → `node_modules/.bin/playwright test --reporter=list`).

---

## 4. Production Firestore Status & Exact Deployment Command

- **Client config vs. rules target (verified matching):**
  - `src/lib/firebase.ts` imports `firebase-applet-config.json` (`projectId: "turnkey-pipe-6n96h"`, `firestoreDatabaseId: "ai-studio-studyos-fa133adf-acce-4b15-87c3-7802069fd2f0"`).
  - `firebase.production.json` explicitly targets named database `ai-studio-studyos-fa133adf-acce-4b15-87c3-7802069fd2f0` with `firestore.rules` (never `(default)`).
  - `firestore.rules` already defines owner-only, verified-write rules for `/mistakes`, `/feedback`, and optional `progress.understanding`.
- **Active production rules inspection:** Blocked from this container (no Firebase CLI auth / outbound access).
- **Rules publication status:** **HELD** — do not publish until `npm run test:emulators` passes in GitHub CI on the exact reviewed commit.
- **App deployment status:** **NOT DEPLOYED** from this workspace (kept separate from rules publication).
- **Exact reviewed rules deployment command (run only after CI emulator pass):**
  ```bash
  npx --no-install firebase deploy --config firebase.production.json --project turnkey-pipe-6n96h --only firestore:rules
  ```
- **Three required post-deploy production smoke checks (use an authorized disposable test account, never `7009allthings@gmail.com` for destructive tests):**
  1. `/mistakes`: create entry, create flashcard, mark resolved, filter Resolved, reopen, wait for `"Mistake reopened"`, refresh, verify it appears under default Unresolved filter, then clean up test data.
  2. `/feedback`: record entry with `/practice?token=secret#frag`, confirm stored route is `/practice`, resolve, wait for `"Feedback resolved"`, refresh, verify persistence, then clean up test data.
  3. Lesson player: set `revisit` → `partial` → `understood` → `independent`, refresh to verify persistence, click active choice to clear to `null`, refresh, and confirm `Mark complete` stays independent.

---

## 5. Changed Files in This Pass
- `src/services/firestoreApi.ts`
- `src/services/api.ts`
- `src/lib/safeRedirect.ts`
- `src/components/player/Learn.tsx`
- `src/main.tsx`
- `src/styles/main.css`
- `src/features/practice/MistakeNotebook.tsx`
- `src/features/feedback/BetaFeedback.tsx`
- `src/app/Settings.tsx`
- `src/features/planner/Practice.tsx`
- `tests/workspace.spec.ts`
- `tests/beta-features.test.ts`
- `tests/studyos-regression.test.mjs`
- `docs/beta-readiness.md`

### Sync & Run Sequence on GitHub
```bash
git checkout -b fix/currio-personal-beta-blockers
# Copy the changed files listed above into your local clone
bun install --frozen-lockfile --ignore-scripts
npm run typecheck && npm run lint && npm test
npm run build && npm run test:routes
npm run test:emulators
docker compose config --quiet && docker compose build
```
Once GitHub CI is green on that commit, publish `firestore.rules` with the command in Section 4, deploy the app separately, and record the results of the three live smoke checks above to upgrade the verdict to `READY FOR PERSONAL BETA`.
