# Currio — Pre-Beta Readiness Report

**Final Verdict:** `CONDITIONALLY READY`

Local code fixes, unit/regression tests, TypeScript checks, ESLint checks (including `firestore.rules`), route tests, production build (`4.6M`), and Playwright selector updates are complete and verified. Production readiness is **conditional** on running the unexecuted CI checks (Firestore/Auth emulators, Playwright Chromium suite, Docker build) and deploying the reviewed `firestore.rules` **after** the emulator security suite passes.

---

## 1. Environment & Synchronization Boundary

| Item | Status |
| --- | --- |
| Local Git repository (`.git`) | Unavailable in this AI Studio workspace |
| Target GitHub repository | `https://github.com/Ritesh7009/StudyOS` (last referenced commit `1bf1048308d4f30b0b41f93bfe4e8ba166932dcb`) |
| Last referenced failed CI run | `https://github.com/Ritesh7009/StudyOS/actions/runs/52339207624` (10 passed, 8 failed) |
| Firebase project / named DB | `turnkey-pipe-6n96h` / `ai-studio-studyos-fa133adf-acce-4b15-87c3-7802069fd2f0` |
| Java JRE / Firestore emulators | Unavailable (`java: not found`, non-root, no `sudo`) |
| Playwright Chromium binary | Unavailable (`/ms-playwright/chromium-1260/chrome-linux64/chrome` missing) |
| Docker CLI | Unavailable (`docker` not installed) |
| Outbound GitHub / live site access | Unavailable from this container |

No `.git` repo was initialized, no remote state was overwritten, and no emulator/CI/live results were fabricated.

---

## 2. Confirmed Issues & Root Causes

### A. Mistake Notebook (`/mistakes`) and Beta Feedback (`/feedback`) Permission Errors
- **Config verification:** `firebase-applet-config.json` and `firebase.production.json` both point to project `turnkey-pipe-6n96h` and named database `ai-studio-studyos-fa133adf-acce-4b15-87c3-7802069fd2f0`.
- **Query verification:** `listAllCol()` always includes `where("ownerId", "==", userId)` with `limit(500)`.
- **Rules verification:** `firestore.rules` matches every field, enum, type, and timestamp emitted by `firestoreApi.ts` for `/mistakes`, `/feedback`, and optional `progress.understanding`.
- **Root cause:** The updated `firestore.rules` file (which defines `/mistakes`, `/feedback`, and optional `progress.understanding`) has **not yet been deployed** to `ai-studio-studyos-fa133adf-acce-4b15-87c3-7802069fd2f0`. Firestore's default-deny catch-all blocks all reads and writes on those collections.
- **Secondary edge case found & fixed:** In `src/services/firestoreApi.ts`, `feedback.route` previously sliced to 160 characters **before** prepending `"/"`, which could produce a 161-character route and fail `firestore.rules`.

### B. Application & Accessibility Issues Fixed
1. **`src/services/firestoreApi.ts` — `safeRoute` length overflow:** Prepends `"/"` (when non-empty and missing) **before** `.slice(0, 160)` so `feedback.route` never exceeds the 160-character rules limit.
2. **`src/app/Settings.tsx` — partial JSON export warning missed:** Export handler previously checked only `routineExportWarning`. It now also checks `export_notes?.warnings`, shows a persistent warning toast, and downloads `currio-personal-incomplete.json` instead of silently saving `currio-personal.json`.
3. **`src/features/learning-paths/Paths.tsx` — roadmap template option label regression:** Appending `(${t.category})` to `<option>` labels broke exact-title selection (`selectOption({ label: "DevOps" })`). Grouped options with `<optgroup label={cat}>` while restoring exact `<option value={i}>{t.title}</option>` labels.
4. **`src/styles/main.css` — card spacing & mobile Dynamic Island overlap:**
   - Added `gap: inherit;` to `.fx-spotlight-content` so vertical stack spacing inside `<SpotlightCard className="card stack">` views is preserved.
   - Fixed the mobile `@media (max-width: 820px)` selector from `.dynamic-island` to `.fx-island-anchor` so the active-session Dynamic Island HUD clears the mobile bottom navigation bar.
5. **`src/features/planner/Practice.tsx` — external draft refresh sync:** Added a `useEffect` in `CodingArea` to sync `committed` (and `code` only when clean) when `item.draft_code` / `starter_code` refreshes externally, without overwriting unsaved local edits.
6. **`src/components/ui/Motion.tsx` — `FlipCard` keyboard accessibility:** Added `role="button"`, `tabIndex={0}`, `aria-pressed={flipped}`, and Enter/Space handling (with `e.target === e.currentTarget` and `e.stopPropagation()` so nested controls and `Revision.tsx` window shortcuts do not double-toggle).

### C. Deployment Artifact Hygiene
- Deleted `/public/assets/aistudio/Currio_Final_Pre_Beta_Master_Prompt_42de7ea0.md` and removed empty `public/assets/aistudio/` and `public/assets/` directories.
- Verified `dist/` contains zero `*aistudio*` or `*.mp4` files.
- `backend/` (legacy FastAPI backend) was intentionally left intact because no local `.git` repository is available to archive it under `archive/legacy-fastapi` first.

---

## 3. Resolution of All 8 Failing Playwright Tests (`tests/workspace.spec.ts`)

| # | Test / Location | Classification | Root Cause | Resolution |
| --- | --- | --- | --- | --- |
| 1 | JSON export (`:228`) | Obsolete selector | `Export personal data (JSON)` moved under the `Data & Privacy` tab in `Settings.tsx`. | Test now clicks `Data & Privacy` tab first; also asserts `Array.isArray(data.mistakes)` and `Array.isArray(data.feedback)`. |
| 2 | Account deletion (`:243`) | Obsolete selector | `Current password` and `Delete account` moved under the `Data & Privacy` tab. | Test now clicks `Data & Privacy` tab before filling `Current password`. |
| 3 | 501 cards CSV export (`:353`) | Obsolete selector | `Export CSV` moved inside `<ActionMenu label="Import or export flashcards">` in `Revision.tsx`. | Test now opens `Import or export flashcards` menu and clicks menuitem `Export CSV`. |
| 4 | Public operator / demo (`:380`, `:383`) | Obsolete selectors | Link text is `Currio issue tracker on GitHub`; demo CTA is `Try a sample course`; organize button is `Organize playlist`. | Updated selectors verbatim and added `target="_blank"` / `rel="noopener noreferrer"` assertions on the tracker link. |
| 5 | Roadmap template (`:581`) | **Real regression** | Category suffix appended to `<option>` labels broke `{ label: "DevOps" }`. | Fixed in `Paths.tsx` with `<optgroup label={cat}>` + exact `{t.title}` labels; kept original test assertion unchanged. |
| 6 | Mobile drawer nav (`:727`) | Obsolete selector | Primary nav label for `/courses` is `Learn` (5-destination shell). | Updated drawer link selector from `My Courses` to `Learn`. |
| 7 | Mobile coding draft `Reset` (`:760`) | Layout/HUD overlap risk | `.fx-spotlight-content` collapsed stack gap and `.fx-island-anchor` lacked mobile bottom-nav clearance. | Fixed both in `main.css`; preserved `button(page, "Reset")` test assertion without extra timeouts. |
| 8 | Landing preview (`:804`, `:806`, `:816`) | Obsolete selectors | Redesigned `Landing.tsx` uses `.lp-frame-note time`, `.lp-frame-outline`, `Plan & remember` tab with 3D `FlipCard`, and `Try a sample course`. | Updated selectors to current DOM and tested flipping the card on the `Plan & remember` tab (`FlipCard` also made keyboard-accessible). |

### New Regression Tests Added
- **`firestore.rules.test.ts` (3 emulator suites):**
  - `mistakes`: owner CRUD, resolve/reopen, invalid field/enum/extra-key/ownerId denials, unverified read-only/write-denied, foreign/anonymous denials.
  - `feedback`: owner CRUD, resolve/reopen, invalid `route` (`?query`, `#hash`, missing `/`, 161 chars), invalid `category`/`priority`/`createdAt`/unexpected/ownerId denials, unverified/foreign/anonymous denials.
  - `progress.understanding`: legacy doc without `understanding`, valid enums (`revisit`, `partial`, `understood`, `independent`, `null`), invalid values (`"mastered"`, `123`), foreign write denial.
- **`tests/workspace.spec.ts` (3 Playwright tests):**
  - `Mistake Notebook persists CRUD, resolve/reopen, and flashcard creation`
  - `Beta Feedback sanitizes route query strings and persists resolve/reopen`
  - `lesson understanding check-in persists independently across reload`
- **`tests/studyos-regression.test.mjs` (#29–#31):**
  - `feedback safeRoute` slash-before-slice clamping
  - `Settings.tsx` `export_notes.warnings` incomplete export filename/warning handling
  - `Paths.tsx` `<optgroup>` template labels, `main.css` `.fx-spotlight-content` gap + `.fx-island-anchor` offset, and `Practice.tsx` `CodingArea` external refresh sync

---

## 4. Verification Results

### Executed & Passed Locally
| Check | Result |
| --- | --- |
| `compile_applet` | PASS (`Build succeeded - the applet is compiled`) |
| `lint_applet` (`eslint src server server.ts tests firestore.rules firestore.rules.test.ts vite.config.ts playwright.config.ts`) | PASS |
| `npm run typecheck` (`tsc -p tsconfig.json && tsc -p tsconfig.server.json`) | PASS |
| `npx eslint firestore.rules` | PASS |
| `npm test` (unit + regression) | PASS — **53/53** (22 unit + 31 regression, 0 fail, 0 skipped) |
| `npm run build` | PASS — **`4.6M` `dist/`**, 91 precache entries (`4520.49 KiB`), zero `aistudio`/`.mp4` artifacts |
| `npm run test:routes` | PASS — **1/1** |

Largest built bundles: `Analytics` (`490.60 kB` / `138.49 kB` gz), `Notes` (`409.61 kB` / `121.64 kB` gz), `react-dom` (`397.30 kB` / `119.56 kB` gz), `index` (`380.01 kB` / `127.07 kB` gz), `firestore` (`275.40 kB` / `79.40 kB` gz).

### Not Executed (Container Blockers — Must Run in GitHub CI)
- `npm run test:emulators` (Firestore rules + Auth emulator tests) — blocked by `NO_JAVA` / `NO_SUDO`.
- Playwright Chromium suite (`tests/workspace.spec.ts`) — blocked by missing Chromium binary.
- `docker compose build` — blocked by `NO_DOCKER`.
- Live verification on `https://currio.ai.studio/` — blocked by no outbound network access.

---

## 5. Firestore Security Rules Deployment Status

- **Status:** **HELD (NOT DEPLOYED)** in compliance with your instruction to wait for emulator / GitHub CI validation before production deployment.
- **Target:** Project `turnkey-pipe-6n96h`, database `ai-studio-studyos-fa133adf-acce-4b15-87c3-7802069fd2f0`.
- **Deploy ONLY after `npm run test:emulators` passes in CI:**
  ```bash
  npx --no-install firebase deploy --config firebase.production.json --project turnkey-pipe-6n96h --only firestore:rules
  ```
- **Post-deploy live checks:**
  1. Open `/mistakes`, log a test entry, resolve/reopen, refresh, then delete the test entry.
  2. Open `/feedback`, record a test issue with a `?foo=bar` route, confirm query string is stripped, refresh, then delete.
  3. Open a lesson in `/courses/:id/learn/:lessonId`, set an understanding level, refresh, confirm it persists independently of completion.

---

## 6. GitHub Sync Instructions & Rollback

### Files Changed / Added / Deleted in This Pass
- Modified: `src/services/firestoreApi.ts`, `src/app/Settings.tsx`, `src/features/learning-paths/Paths.tsx`, `src/styles/main.css`, `src/features/planner/Practice.tsx`, `src/components/ui/Motion.tsx`, `firestore.rules.test.ts`, `tests/workspace.spec.ts`, `tests/studyos-regression.test.mjs`
- Added: `docs/beta-readiness.md`
- Deleted: `public/assets/aistudio/Currio_Final_Pre_Beta_Master_Prompt_42de7ea0.md` (and empty parent dirs)

### Sync Steps
1. From your local clone of `Ritesh7009/StudyOS`, create a branch:
   ```bash
   git checkout -b fix/currio-final-beta-stabilization
   ```
2. Export/copy the changed files above into the branch (do not overwrite unrelated local work).
3. Optional archival step for legacy FastAPI backend:
   ```bash
   git tag archive/legacy-fastapi HEAD
   # only after verifying nothing depends on backend/
   ```
4. Push the branch and confirm GitHub Actions runs **green** across:
   - `npm run typecheck`, `npm run lint`, `npm test`, `npm run build`, `npm run test:routes`
   - `npm run test:emulators` (including the 3 new rules suites)
   - Playwright Chromium suite (all existing + 3 new tests)
   - Docker image build
5. Deploy `firestore.rules` (Section 5) and verify `/mistakes`, `/feedback`, and lesson understanding on `https://currio.ai.studio`.

### Rollback Procedure
- **Rules rollback:** In Firebase Console → Firestore → Database `ai-studio-studyos-fa133adf-acce-4b15-87c3-7802069fd2f0` → Rules → History, restore the previous ruleset version (no user data is deleted).
- **App rollback:** Revert the merged commit on `main` (or redeploy the previous container/release tag). Keep user-created documents intact.

---

## 7. Remaining Blockers Before Declaring `READY FOR PERSONAL BETA`
1. GitHub CI pass on `firestore.rules.test.ts` emulator suite (Java unavailable locally).
2. GitHub CI pass on updated `tests/workspace.spec.ts` in Chromium (browser unavailable locally).
3. Docker build verification in CI (`docker` unavailable locally).
4. Production deployment of reviewed `firestore.rules` to `ai-studio-studyos-fa133adf-acce-4b15-87c3-7802069fd2f0` and live smoke test of `/mistakes`, `/feedback`, and lesson understanding.
5. Confirm Email/Password sign-in is enabled in Firebase Auth if needed alongside Google Sign-In.

---

## 8. 10-Day Personal Beta Checklist

- **Day 1–2 (Python / Corey Schafer):** Import playlist, trim extra videos, organize into modules, take timestamped `#t=` notes, verify resume opens at the exact second.
- **Day 3–4 (FastAPI + Notes):** Verify offline draft recovery & `Saving… / Saved / Offline draft` statuses in Notes; export Markdown backup once.
- **Day 5–6 (Striver SDE Practice):** Add coding exercises, edit drafts on mobile and desktop, verify `Reset` confirmation and attempt snapshots; log tough edge cases in Mistake Notebook.
- **Day 7 (Schedules & Recurring Routines):** Create a weekday study routine, preview 14 days, verify reminder panel, export `.ics` calendar.
- **Day 8 (Revision & Flashcards):** Turn a Mistake Notebook entry into a flashcard, run SM-2 review with keyboard (`Space`, `1–4`), test CSV export/import.
- **Day 9 (Analytics & Understanding):** Confirm actual recorded study minutes stay separate from planned minutes; confirm lesson understanding check-in persists independently of completion.
- **Day 10 (Data Portability & Review):** Run JSON export in Settings → Data & Privacy (confirm no incomplete warning), export Mistake Notebook & Beta Feedback Markdown logs, review top friction items.

### Private Issue-Report Template (Use `/feedback` — never paste tokens/notes/emails)
```text
Title: [short summary]
Category: Bug | Friction | Feature idea | General suggestion
Priority: low | medium | high
Route: /path-only-no-query-string
Description: What happened vs. what you expected
Steps to reproduce:
1.
2.
3.
Viewport / Device: e.g. Desktop 1440px / Phone 390px
```
