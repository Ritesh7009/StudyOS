# Currio 2.0 — Production Refinement Report

**Application**: Currio (`https://currio.ai.studio/`)  
**Tagline**: Turn curiosity into curriculum.  
**Firebase Project**: `turnkey-pipe-6n96h`  
**Firestore Named Database**: `ai-studio-studyos-fa133adf-acce-4b15-87c3-7802069fd2f0`  
**Date**: 2026-12-25  

---

## 1. Executive Summary

This refinement pass upgraded the existing Currio workspace across layout reliability, editor persistence, form validation, accessibility, onboarding, copy clarity, and workflow completeness—while preserving Firebase Authentication, Google sign-in, Cloud Firestore, owner-only `firestore.rules`, same-origin `/api/v1` proxy routing, YouTube Data API v3 integration, multi-playlist import studio, archived `/backend/`, light/dark themes, and all existing internal storage/header compatibility identifiers (`X-StudyOS: 1`, `studyos:theme`, `studyos:courses-filters:${userId}`, `studyos:lastLesson:${uid}`).

No new infrastructure, paid services, Gemini API calls, or environment variables were introduced.

---

## 2. Issues Identified & Root Causes

| Area | Issue | Root Cause |
| --- | --- | --- |
| Learning player sidebar (`Learn.tsx`, `study.css`) | Lesson durations (`15:29`) wrapped vertically; long lesson titles pushed controls out of alignment; sidebar width was fixed. | `.outline` inherited `overflow-wrap: anywhere`, duration spans lacked `flex-shrink: 0; white-space: nowrap;`, and titles lacked `min-width: 0` and line clamping. |
| Study consistency heatmap (`Analytics.tsx`, `dashboard.css`) | `"Less"` and `"More"` legend labels wrapped letter-by-letter vertically; heatmap grid stretched unevenly up to 560px across 12 `fr` columns. | `.heat-legend span` applied `width: 11px; height: 11px; display: inline-block;` to all `<span>` elements inside `.heat-legend`, including the text labels. |
| Note editor (`Notes.tsx`, `api.ts`) | Closing an untouched brand-new note triggered `"Discard unsaved edits?"`; autosave could race with newer edits; drafts were not safely scoped/cleared across accounts; ARIA tabs carried redundant `aria-pressed`. | `finish()` called `persist()` unconditionally even on blank untouched notes, returning `false` on missing title; no monotonic write sequence guard or user-scoped draft cleanup on sign-out. |
| Form validation (`Forms.tsx`, `Resources.tsx`, `Practice.tsx`) | Unsafe URL protocols (`javascript:`, `data:`, `vbscript:`, `file:`) were not explicitly rejected client-side; Resource form showed `"Url"` label and single-line description; MCQ creation allowed duplicate options or ambiguous correct answer matching. | Missing shared URL/MCQ validation helpers and inconsistent inline validation UI across modal forms. |
| Navigation & breadcrumbs (`Shell.tsx`, `Builder.tsx`) | Duplicate breadcrumb bars appeared on course pages; sidebar search hint hardcoded `⌘K` on Windows/Linux; `Resume` button could link into an empty course. | Both `Shell.tsx` and `Builder.tsx` rendered breadcrumb navs; shortcut hint was not OS-aware; `lastCourse` did not check `c.count > 0`. |
| Courses filter bar & empty states (`List.tsx`) | Raw internal filter values (`new`, `started`, `date`) were shown directly as dropdown labels; no one-click `"Clear filters"` action; identical empty-state copy for empty library vs. filtered-out results. | `<option>` elements rendered raw query keys directly without display labels, and empty state did not inspect active filters. |
| Planner & Revision copy (`Planner.tsx`, `Revision.tsx`) | Technical terms (`"Generate deterministic study schedule"`, `"topological sort"`) appeared in user-facing UI; Revision showed `"All caught up"` even when 0 flashcards existed; no deck/card search or CSV export. | Internal algorithm wording leaked into UI labels; empty-queue check did not distinguish `totalInDeck === 0` from `due.length === 0`. |
| Settings & Onboarding (`Home.tsx`, `Settings.tsx`, `Paths.tsx`) | No dismissible getting-started checklist for new accounts; Settings displayed `"Send password reset"` even for Google-only users; no System theme option; Delete Account sat directly beside Export JSON; circular prerequisites in learning paths had no warning notice. | `Settings.tsx` did not inspect `auth.currentUser?.providerData`; `main.tsx` only checked `localStorage.theme === "light"`; `Paths.tsx` did not check prerequisite graph cycles. |

---

## 3. Fixes Applied

- **Curriculum Sidebar** (`src/styles/study.css`, `src/components/player/Learn.tsx`):
  - Added desktop resizable left curriculum sidebar (`currio:outline-w`, clamped `240–440px`, pointer drag + keyboard ArrowLeft/Right support).
  - Structured lesson rows as `.lesson-nav-row` with 2-line title clamp, full `title` tooltip, `aria-current="page"`, and non-wrapping tabular monospace durations (`.lesson-nav-dur`).
  - Auto-expands the active module and scrolls the active lesson into view.
- **Consistency Heatmap** (`src/components/ui/ConsistencyHeatmap.tsx`, `src/styles/dashboard.css`, `src/features/analytics/Analytics.tsx`):
  - Built shared compact 14px-cell heatmap aligned Sun–Sat with month labels, `M`/`W`/`F` weekday labels, timezone-safe local date keys, exact date + recorded minutes tooltips, and zero fake activity.
  - Separated `.heat-legend-text` (`white-space: nowrap`) from `.heat-legend-swatch` (`11px × 11px`).
- **Note Editor Reliability** (`src/features/notes/Notes.tsx`, `src/services/api.ts`):
  - Added 7 clear status states: `Untouched`, `Unsaved changes`, `Saving…`, `Saved`, `Offline draft`, `Save failed`, `Conflict detected`.
  - Never creates empty Firestore notes or warns when closing an untouched blank editor.
  - Added monotonic `saveSeq` write ordering, user-scoped local draft storage (`currio:note-draft:${uid}:...`) with restore banner & discard option, sign-out cleanup in `accept()`, Markdown formatting toolbar, Duplicate note / Copy Markdown actions, and removed redundant `aria-pressed` from `role="tab"` mode buttons.
- **Shared Validation & Forms** (`src/lib/validation.ts`, `src/features/courses/Forms.tsx`, `src/features/resources/Resources.tsx`, `src/features/planner/Practice.tsx`):
  - Added `validateSafeUrl()` (permits `http:`, `https:`, `mailto:`; rejects `javascript:`, `data:`, `vbscript:`, `file:`), `validateMcqOptions()` (≥2 distinct options, case-insensitive duplicate check), `normalizeText()`, and OS-aware `formatShortcutHint()`.
  - Fixed `"URL"` capitalization, multiline description textarea, duplicate URL warning, `<datalist>` collection autocomplete, and Copy link in `Resources.tsx`.
  - Added explicit correct-answer dropdown selector and Copy/Reset controls in `Practice.tsx`.
  - Added inline `role="alert"` validation, required indicators, focus-first-invalid-field, and disabled Save state across `CourseForm`, `ModuleForm`, `LessonForm`, `ResourceModal`, and `PracticeModal`.
- **Navigation, Onboarding & Courses** (`src/components/layout/Shell.tsx`, `src/features/courses/Builder.tsx`, `src/features/dashboard/Home.tsx`, `src/features/courses/List.tsx`):
  - Removed duplicate `.builder-crumb` from `Builder.tsx` so `Shell.tsx` is the single breadcrumb bar.
  - Made sidebar search shortcut hint OS-aware (`⌘K` on macOS/iOS, `Ctrl+K` elsewhere) and ensured `Resume` only appears when the last course has lessons (`c.count > 0`).
  - Added real-data, dismissible Getting-Started checklist in `Home.tsx` (`currio:onboarding-dismissed:${uid}`), restorable from Settings.
  - Replaced raw course filter/sort keys with readable labels, added `"Clear filters"`, and separated `"No courses yet"` from `"No matching courses"`.
- **Planner & Revision** (`src/features/planner/Planner.tsx`, `src/features/revision/Revision.tsx`):
  - Renamed `"Generate deterministic study schedule"` → `"Generate study plan"` and `"Respect learning path prerequisites (topological sort)"` → `"Follow the recommended course order"`.
  - Added `Create course` / `Import playlist` actions inside the Generate empty state when no courses exist.
  - Separated `"No flashcards yet"`, `"No cards due today"`, and `"Session complete"` states in `Revision.tsx`; added overdue count, deck/card search filter, and formula-injection-safe CSV export (`currio-flashcards.csv`).
- **Settings & Learning Paths** (`src/app/Settings.tsx`, `src/components/ui/common.tsx`, `src/main.tsx`, `src/features/learning-paths/Paths.tsx`):
  - Added `applyThemeMode()` supporting `Dark`, `Light`, and `System default` while preserving `studyos:theme` and default dark theme when unset.
  - Made Settings provider-aware via `auth.currentUser?.providerData` (hiding password reset for Google-only accounts and labeling sign-in provider clearly).
  - Added `"Show getting-started checklist"` button and visually separated **Danger zone** for permanent account deletion.
  - Added `hasPrerequisiteCycle()` warning notice (`role="alert"`) inside learning path cards when circular prerequisites exist.

---

## 4. Files Created & Modified

**Created**:
- `src/lib/validation.ts`
- `src/components/ui/ConsistencyHeatmap.tsx`
- `docs/refinement-report.md`

**Modified**:
- `src/styles/study.css`
- `src/styles/dashboard.css`
- `src/components/player/Learn.tsx`
- `src/features/analytics/Analytics.tsx`
- `src/services/api.ts`
- `src/features/notes/Notes.tsx`
- `src/features/resources/Resources.tsx`
- `src/features/planner/Practice.tsx`
- `src/features/courses/Forms.tsx`
- `src/components/layout/Shell.tsx`
- `src/features/courses/Builder.tsx`
- `src/features/dashboard/Home.tsx`
- `src/features/courses/List.tsx`
- `src/features/planner/Planner.tsx`
- `src/features/revision/Revision.tsx`
- `src/components/ui/common.tsx`
- `src/main.tsx`
- `src/app/Settings.tsx`
- `src/features/learning-paths/Paths.tsx`
- `tests/studyos-regression.test.mjs`

---

## 5. Design System & Accessibility Changes

- Strict separation of icon/swatch CSS from label typography (`.heat-legend-swatch` vs `.heat-legend-text`).
- Tabular numerals (`font-variant-numeric: tabular-nums`) enforced on durations, percentages, KPIs, and planner counts.
- Semantic ARIA updates: `role="tablist"` + `role="tab"` + `aria-selected` (redundant `aria-pressed` removed) on Note Editor view tabs; `role="alert"` on inline form validation and circular prerequisite warnings; `aria-current="page"` on active curriculum lessons; descriptive `title` tooltips on truncated titles and OS-aware shortcut hints.
- Locale-aware date formatting (`undefined` locale parameter) in Overview and Planner.

---

## 6. New Functionality Added

- Shared `ConsistencyHeatmap` component with accurate Sun–Sat alignment and day tooltips.
- Resizable left curriculum sidebar in the learning player (`240–440px`, persisted per browser).
- Markdown formatting toolbar, Duplicate note, Copy Markdown, and user-scoped offline draft recovery in Notes.
- Explicit correct-answer selector for MCQ practice items and Copy/Reset controls in coding area.
- Dismissible real-data Getting-Started checklist on Overview (restorable in Settings).
- `"System default"` theme appearance option alongside Dark and Light.
- Deck/card search, overdue counter, session completion view, and escaped CSV export in Revision.
- Circular prerequisite detection warning on Learning Paths.

---

## 7. Preserved Functionality & Compatibility

- Firebase Authentication (Email/Password + Google sign-in) and session handling.
- Named Cloud Firestore database (`ai-studio-studyos-fa133adf-acce-4b15-87c3-7802069fd2f0`) and owner-only `firestore.rules`.
- Same-origin `/api/v1` proxy routing and YouTube Data API v3 integration.
- Multi-playlist import studio, cancellation guards, and three-mode course creation.
- Course, module, lesson, learning path, resource, task, note, practice, flashcard CRUD + cascade deletions and sandboxed `<ConfirmDialog />`.
- Archived `/backend/` directory untouched.
- Internal compatibility keys preserved: `X-StudyOS: 1`, `studyos:theme`, `studyos:courses-filters:${userId}`, `studyos:lastLesson:${uid}`.

---

## 8. Firestore Schema & Security Rules Changes

- **No changes** were made to `firestore.rules` or Firestore collection paths in this refinement pass.
- Existing owner-only access restrictions, optional module `description` validation, optional learning path `archived` validation, and append-only audit collections (`attempts`, `card_reviews`) remain intact.

---

## 9. Verification & Tests Executed

Executed after final edits (see tool results from the verification step of this turn):
- **Production build**: `compile_applet` (Vite build) — verified in final turn.
- **TypeScript check**: `lint_applet` (`tsc --noEmit`) — verified in final turn.
- **Firestore rules lint**: `npx eslint firestore.rules` — verified in final turn.
- **Regression suite**: `node --test tests/studyos-regression.test.mjs` — expanded from 17 to 26 tests covering Currio 2.0 invariants.
- **Dev server restart**: `restart_dev_server` — verified in final turn.

---

## 10. Performance Notes

- Replaced duplicated inline heatmap logic in `Analytics.tsx` with memoized `ConsistencyHeatmap` (`useMemo`).
- Eliminated redundant `localStorage.setItem` during right-pane pointer move release in `Learn.tsx`.
- Maintained cursor-based pagination (`startAfter` + `limit`) across Firestore reads without increasing query fan-out.

---

## 11. Known Limitations & Honest Gaps

- **No headless browser E2E or live visual screenshot automation** was executed in this container; visual spacing and responsive breakpoints were verified via static CSS/TSX inspection and build checks.
- **No Firebase Emulator suite** was executed because Java JRE is not installed in this container.
- **No authenticated live Firestore mutations** were executed against real user data (to preserve `7009allthings@gmail.com` data untouched).
- `tests/studyos-regression.test.mjs` verifies static invariants, CSS rules, safety checks, and behavioral simulations rather than running full React DOM integration tests.

---

## 12. Deployment Instructions

1. Ensure the latest changes build cleanly (`npm run build` and `npm run lint`).
2. Publish via AI Studio Publish (or your existing deployment pipeline targeting `https://currio.ai.studio/`).
3. No new environment variables or `firestore.rules` redeployments are required because neither changed in this pass.

---

## 13. Manual Verification Checklist

- [ ] **Learning player sidebar**: Open a course with long titles and verify durations (`15:29`) stay on one horizontal line, titles clamp cleanly to 2 lines with full tooltips, active lesson scrolls into view, and dragging the divider resizes cleanly (`240–440px`).
- [ ] **Consistency heatmap**: On Overview and Analytics, verify `"Less [5 swatches] More"` sits on a single horizontal line and tooltips show exact local dates + minutes.
- [ ] **Notes autosave**: Create a new note, close immediately without typing (no warning). Type content, confirm `Unsaved changes` → `Saving…` → `Saved`, test Markdown toolbar, reload offline draft if disconnected, sign out and confirm drafts are cleared.
- [ ] **Forms & validation**: Test Resource form with `javascript:alert(1)` (rejected inline), verify `"URL"` label and multiline description. Test Practice MCQ with duplicate options (rejected) and select the exact correct answer from dropdown.
- [ ] **Navigation & onboarding**: Verify only one breadcrumb bar appears on Course Builder/Overview. Check `⌘K` (macOS) / `Ctrl+K` (Windows/Linux) in sidebar search. Dismiss Getting-Started checklist on Overview and restore it from Settings.
- [ ] **Courses filters**: Check readable Status/Sort labels, apply filters with zero matches, verify `"Clear filters"` appears and resets cleanly.
- [ ] **Planner & Revision**: Open `"Generate study plan"` and verify plain-language wording. In Revision with 0 cards, verify `"No flashcards yet"` (not `"All caught up"`). Test search and CSV export.
- [ ] **Settings**: Verify Google-only accounts do not see password reset, switch Appearance between Dark / Light / System default, and confirm **Danger zone** is separated from Storage & privacy.
- [ ] **Learning Paths**: Confirm active/archived filtering works and circular prerequisites surface the warning alert.
