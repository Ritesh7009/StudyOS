# Currio — Pre-Beta Readiness Report

**Final Verdict:** `CONDITIONALLY READY`

Both persistent Playwright failures from GitHub Actions run `52489786244` (commit `c8601dbde84a4c41192e5c9d9c6e2c2aa71b04f1`) are root-caused and fixed in source, the CI workflow is split into four independent parallel jobs (`static`, `firebase`, `browser`, `docker`) with failure artifact retention, and all locally runnable checks pass (**27/27** unit, **34/34** regression, **1/1** route, TypeScript, ESLint incl. `firestore.rules`, shell syntax check, and production build). Full personal-beta readiness remains **conditional** on pushing these changes to GitHub so the four CI jobs run end to end (Java 25 Firestore/Auth emulators, Playwright Chromium suite, Docker build + health checks), deploying the reviewed `firestore.rules` to the named production database, and completing the live smoke checks on `https://currio.ai.studio`.

---

## 1. Environment & CI Baseline

| Item | Status |
| --- | --- |
| Target repository | `https://github.com/Ritesh7009/StudyOS` |
| Last inspected commit | `c8601dbde84a4c41192e5c9d9c6e2c2aa71b04f1` |
| Last inspected CI run | `https://github.com/Ritesh7009/StudyOS/actions/runs/52489786244` (unit 27/27, regression 34/34, route 1/1, rules 20/20, integration 10/10, Playwright 19/21, Docker skipped) |
| Production app URL | `https://currio.ai.studio` |
| Firebase project / named DB | `turnkey-pipe-6n96h` / `ai-studio-studyos-fa133adf-acce-4b15-87c3-7802069fd2f0` |
| Local Git checkout (`.git`) | Unavailable in this AI Studio workspace (`NO_GIT`) |
| `bun` / `npx` | Available |
| Java JDK / Chromium / Docker | Unavailable in this container (`java`, `chromium`/`google-chrome`, `docker` missing) |
| Outbound GitHub / live Firebase deploy | Unavailable from this container |

No `.git` repository was initialized, no remote state was modified, and no emulator, browser, Docker, or live production results were fabricated.

---

## 2. Root Causes & Implemented Fixes

### A. Mobile Coding Draft Reset (`tests/workspace.spec.ts:768` — HIGH)
- **Scrolling element confirmed:** The document viewport (`html` / `document.scrollingElement`) controls scrolling; neither `.shell` (`min-height: 100dvh`) nor `.content` (`flex: 1`) uses `overflow-y: auto`.
- **Root causes confirmed:**
  1. **CSS cascade override:** `src/main.tsx` loads `main.css` before `workspace.css`. `src/styles/main.css` set `.shell .page { padding-bottom: calc(96px + env(safe-area-inset-bottom, 0px)); }` inside `@media (max-width: 820px)`, but `src/styles/workspace.css` (`@media (max-width: 650px)`) re-declared shorthand `.shell .page { padding: 16px; }`, collapsing bottom clearance back to **`16px`** on every screen `<= 650px`. Even scrolled to the bottom, the fixed `.mobile-bottom-nav` intercepted pointer events on `Reset`.
  2. **Z-index layering defect:** `.mobile-bottom-nav` used `z-index: 45`, placing it above the mobile navigation drawer (`24`/`25`) and regular dialogs/overlays (`30`/`31`).
- **Implemented fixes:**
  - `src/styles/main.css` (`@media (max-width: 820px)`): Defined `--mobile-nav-clearance: calc(96px + env(safe-area-inset-bottom, 0px))`; lowered `.mobile-bottom-nav` to `z-index: 20` (above sticky top bar `10`, below drawer `24`/`25`, modals `30`/`31`, confirm dialogs `70`/`71`, and floating study timer `80`); applied `scroll-padding-top: calc(var(--topbar-h) + 16px)` and `scroll-padding-bottom: var(--mobile-nav-clearance)` on `html`/`body`/`.shell .page`; added `scroll-margin-top`/`scroll-margin-bottom` on interactive controls inside `.shell .page` so scrolling and virtual-keyboard focus keep wrapped actions clear of both bars.
  - `src/styles/workspace.css` (`@media (max-width: 650px)`): Replaced shorthand `padding: 16px` with `padding-top: 16px; padding-inline: 16px; padding-bottom: var(--mobile-nav-clearance, calc(96px + env(safe-area-inset-bottom, 0px)));` so bottom-nav reservation survives on narrow phones. Desktop layout (`> 820px`) is unchanged.
  - `src/features/planner/Practice.tsx`: Added explicit `!gap-2` spacing on the wrapped coding action row (`Save draft`, `Submit snapshot`, `Copy code`, `Reset`).
  - `tests/workspace.spec.ts`: Expanded the coding draft test to **`320×780`, `360×800`, `390×844`, `412×915`, and `768×1024`** with normal pointer clicks (no `force: true`, no sleeps, no JS bypasses), verifying local reload recovery, `Save draft`, toast visibility, bounding-box clearance above `.mobile-bottom-nav` after natural scroll, `Reset` cancel (`Escape`), confirmed `Reset draft`, Firestore `draft_code === "a = 1"`, and reload persistence after reset.

### B. Lesson Understanding Playwright Strict-Mode Violation (`tests/workspace.spec.ts:933` — MEDIUM)
- **Root cause confirmed:** `group.getByRole("button", { name: "Understood" })` used substring matching, matching both `"Partially understood"` and `"Understood"`.
- **Implemented fixes:**
  - Switched **every** button locator in the understanding lifecycle test (initial state check, active loop, mutual-exclusivity loop, reload check, clear check, and final reload assertion) to `{ name: label, exact: true }`.
  - Recorded a video timestamp (`seconds === 82`) via `[data-start]` before testing understanding so the test verifies timestamp preservation, mutual exclusivity across all 4 levels (`revisit`, `partial`, `understood`, `independent`), clearing back to `null`, reload persistence, and independence from lesson completion (`completed === null` and `Mark complete` visible).
  - Tightened unambiguous `menuitem` locators (`Edit module`, `Edit lesson`, `Delete course`, `Export CSV`) in `tests/workspace.spec.ts` to `exact: true`.

### C. Independent CI Pipeline & Emulator Reliability
- `tests/emulated.sh`: Added optional mode parameter (`all` | `firebase` | `browser`, defaulting to `all` for `npm run test:emulators`), plus a bounded Node readiness wait polling `http://127.0.0.1:4192/health/live` before `tests/integration.test.ts` (exiting early if the server dies).
- `server.ts`: Skipped reading `firebase-applet-config.json` when `CURRIO_TEST=1` (since emulator mode always targets `demo-currio` / `(default)`), and called `server.closeIdleConnections?.()` during graceful `SIGTERM`/`SIGINT` shutdown so idle keep-alive sockets don't stall `tests/emulated.sh`.
- `package.json`: Cleans stale `dist-test/` cross-platform before rebuilding in `npm run test:emulators`.
- `playwright.config.ts`: Added `trace: "retain-on-failure"` to capture traces alongside screenshots and error context.
- `.github/workflows/ci.yml`: Split into **4 independent parallel jobs** (no `continue-on-error`, all required to pass):
  1. **Static verification (`static`):** frozen Bun install, `typecheck`, `lint`, `eslint firestore.rules`, `npm test`, `npm run build`, `npm run test:routes`.
  2. **Firebase verification (`firebase`):** Temurin Java 25 (required by `firebase-tools@16` Firestore emulator), emulator build, `firestore.rules.test.ts` + `tests/integration.test.ts` via `sh tests/emulated.sh firebase`.
  3. **Browser verification (`browser`):** Temurin Java 25, Chromium (`--only-shell`), emulator build, Playwright suite via `sh tests/emulated.sh browser`, uploading `test-results/` and `playwright-report/` on failure (`retention-days: 7`).
  4. **Docker verification (`docker`):** `docker compose config --quiet && docker compose build`, `docker compose up -d --wait`, HTTP health checks on `/health/live` and `/health/ready`, and `if: always()` teardown (`docker compose down -v --remove-orphans`).
- `tests/studyos-regression.test.mjs`: Updated regression test #33 to lock in `--mobile-nav-clearance`, `scroll-margin-bottom`, `.mobile-bottom-nav` `z-index: 20`, and the `workspace.css` non-shorthand `padding-bottom`.
- `tests/workspace.spec.ts` route sweep: Includes `/library`, `/mistakes`, `/quick-study`, and `/feedback` alongside the existing 13 routes.

---

## 3. Environment Variable Handling Audit

| Variable | Required? | Default Behavior | Exposure |
| --- | --- | --- | --- |
| `ACCOUNT_EXPORT` | Optional | Empty → administrative attempt export for deleted exercises disabled (`available: false`); normal personal JSON export remains enabled | Server-only |
| `ACCOUNT_ERASURE` | Optional | Empty → destructive account deletion disabled (`deletion_enabled: false`) | Server-only |
| `VITE_PRIVACY_EMAIL` | Optional | Empty → no fake email; Privacy/Contact modals omit `mailto:` link | Public client |
| `VITE_SUPPORT_EMAIL` | Optional | Empty → omitted from Contact modal | Public client |
| `VITE_RETENTION_NOTICE` | Optional | Empty → omitted; no unsupported retention claims | Public client |

Verified `.env.example` matches actual `server.ts`, `server/accounts.ts`, and `src/features/marketing/LegalModal.tsx` usage. No secrets are exposed via `VITE_*`, and the app starts safely with all optional variables unset.

---

## 4. Verification Results

### Executed & Passed in This Workspace
| Command | Result |
| --- | --- |
| `npm run typecheck` | PASS (`tsc -p tsconfig.json && tsc -p tsconfig.server.json`) |
| `npm run lint` (`lint_applet`) | PASS (zero errors across `src`, `server`, `server.ts`, `tests`, `firestore.rules`, `firestore.rules.test.ts`, configs) |
| `npx eslint firestore.rules` | PASS |
| `sh -n tests/emulated.sh` | PASS |
| `npm test` | PASS — **27/27** unit tests, **34/34** regression tests (**0** failed, **0** skipped) |
| `npm run test:routes` | PASS — **1/1** |
| `npm run build` / `compile_applet` | PASS |

### Requires External Verification (Not Executed in This Container)
| Check | Reason |
| --- | --- |
| `firebase emulators:exec ... "sh tests/emulated.sh firebase"` (20 rules + 10 integration) | Java 25 not installed in this container |
| `firebase emulators:exec ... "sh tests/emulated.sh browser"` (21 Playwright tests) | Java 25 and Chromium not installed in this container |
| `docker compose config --quiet && docker compose build` + container health checks | Docker CLI not installed in this container |
| Live production Firestore rules read & deployment | No Firebase CLI auth / outbound access from this container |
| GitHub Actions run on updated commit | No `.git` / outbound GitHub access from this container |

---

## 5. Firestore Production Readiness & Deployment

- **Verified config alignment:**
  - `firebase-applet-config.json` and `src/lib/database.ts` target project `turnkey-pipe-6n96h` and named database `ai-studio-studyos-fa133adf-acce-4b15-87c3-7802069fd2f0` (never `(default)`).
  - `firebase.production.json` explicitly maps `firestore[0].database` to `ai-studio-studyos-fa133adf-acce-4b15-87c3-7802069fd2f0` and `rules` to `firestore.rules`.
- **Rules coverage verified in `firestore.rules`:** owner-only, verified-email write, strict field allowlists, URL scheme checks, optional FK ID checks, and cross-account denial across `users`, `courses`, `modules`, `lessons`, `progress` (including optional `understanding`), `paths`, `notes`, `bookmarks`, `resources`, `tasks`, `routines`, `sessions`, `practice` + `attempts`, `decks`, `cards` (incl. destination deck existence on move), `card_reviews`, `mistakes`, and `feedback`.
- **Publication status:** **HELD** — do not publish until the updated commit passes the `firebase` and `browser` CI jobs.
- **Exact deployment command (run from an authenticated machine after CI is green):**
  ```bash
  npx --no-install firebase deploy --config firebase.production.json --project turnkey-pipe-6n96h --only firestore:rules
  ```
- **Destructive account deletion:** Keep `ACCOUNT_ERASURE` unset in production during this stabilization pass.

---

## 6. Post-Deploy Production Verification Checklist

Use an authorized disposable test account for write/resolve tests (never run destructive tests against `7009allthings@gmail.com`):

1. **Mistake Notebook (`/mistakes`):** Create an entry, click `Flashcard`, mark resolved, filter `Resolved`, click `Reopen`, wait for `"Mistake reopened"`, refresh, verify it appears under default `Unresolved` with the created flashcard preserved.
2. **Beta Feedback (`/feedback`):** Record an issue with `/practice?token=secret#section`, confirm stored route is `/practice`, click `Resolve`, wait for `"Feedback resolved"`, refresh, verify persistence.
3. **Lesson Understanding (`/courses/:id/learn/:lid`):** Test `Need to revisit` → `Partially understood` → `Understood` → `Can apply independently`, refresh to confirm persistence, click active choice to clear to `null`, refresh, and confirm video timestamp and `Mark complete` stay independent.
4. **Mobile Coding Drafts (`320px` / `390px`):** Open `/practice`, edit a coding draft, reload, `Save draft`, confirm `Reset` sits above the bottom navigation while the success toast is visible, cancel once, confirm reset, and reload.
5. **Existing data safety:** Confirm existing courses, notes, bookmarks, practice drafts, flashcards, planner tasks, and routines load normally for `7009allthings@gmail.com`.

---

## 7. Rollback Instructions

- **Application rollback:** Revert the commit on GitHub and redeploy the prior green revision (or roll back the release in your hosting platform).
- **Firestore rules rollback:** In Firebase Console → Firestore Database → select **`ai-studio-studyos-fa133adf-acce-4b15-87c3-7802069fd2f0`** → Rules → restore the prior published rules version (or deploy the previous commit's `firestore.rules` with the exact `firebase.production.json` command above). Never delete or overwrite user documents to roll back code or rules.

---

## 8. 10-Day Personal Beta Plan

| Days | Focus | Verify |
| --- | --- | --- |
| 1–2 | Core study loop | Import Corey Schafer Python lectures, timestamped notes, resume position, lesson understanding check-ins |
| 3–4 | Practice & FastAPI | Striver SDE Sheet exercises, coding draft autosave/reload/reset on desktop and phone, mistake logging |
| 5–6 | Planning & recall | Daily schedule, recurring weekday routines, Quick Study session logging, flashcard review & CSV export |
| 7–8 | Offline & reliability | Offline note draft recovery, reconnection sync, analytics accuracy, study timer pause/resume |
| 9 | Data safety & feedback | JSON export inspection, review `/feedback` items logged during the beta, check mobile `320px`/`390px` ergonomics |
| 10 | Public-beta go/no-go | Confirm zero unresolved P0/P1 issues, verify backups/exports, decide whether to enable `ACCOUNT_ERASURE` and public contact emails |

### Acceptance Criteria Status
- Automated static checks & unit/regression/route tests: **PASS** (27 + 34 + 1)
- Mobile `Reset` root-cause fix & strict `exact: true` understanding test fix: **Implemented** (awaiting CI Playwright execution)
- Independent 4-job CI workflow & Docker health check job: **Implemented** (awaiting GitHub Actions run)
- Production Firestore rules deployment & 3 live smoke checks: **Pending** green CI + operator deploy
