# Currio 3.0 beta review

Private beta decision — hold for staging and further testing. Worktree branch feat/currio-3-completion, based on origin/main 7b85c1f349c8157a87f2bf483663ef546fd8b8cb.

## Audit and baseline

The baseline included a Graphite and paper design system, marketing stack, preview controls, playlist importer, learning paths, course builder, timer, offline recovery, revision, analytics, feedback, email signup and partial new-user setup. The largest gaps were inside the workspace. The initial preview treated routine minutes as occupied. Onboarding used an unsupported settings payload and advanced despite a failed write. Focus state was component-local. These findings drove the order of implementation.

The baseline passed the frozen install, typecheck, lint, rules lint, production build, 39 unit tests, 34 regressions, one route check, 20 rules tests, 12 integration tests and 27 browser tests. Total 133. The initial emulator reloaded rules during the browser phase. Rollup warned about misplaced pure annotations in Zod. The build still succeeded.

## Implementation and review

The initial checkout was on fix/currio-beta-review at f0f1323 with independent edits. I fetched the remote and isolated this work in a separate worktree at /home/ritesh/currio-3. The fetched main matched the supplied review commit. No production account was used for QA. No remote push, rules deployment or site release has been made.

### Data contracts and bugs

- Setup previously sent unsupported fields and continued on failure. The shared preferences schema validates partial writes and merges legacy reads with field-level defaults. The user profile holds daily minutes (1–1440), nonempty distinct weekdays (Sunday 0 through Saturday 6), IANA study zone, subject and setup status. The save wrapper resolves to undefined on failures. The UI checks success, retains the form on failure, and offers retry and skip. A conditional transaction records pending setup without overwriting a finished account. Firebase signup and Google new-user metadata initiate setup. Settings can reopen it. Closing before completion resumes setup on a later load. Unsubmitted form choices are in memory.
- Dashboard focus was lost on remount. A UID-specific device choice now falls back to an eligible course when a selection becomes unavailable. The dashboard considers a live block, overdue work and today's plan, then recent activity. Linked practice and mistakes are shortcuts. There is no universal ranking score across revision, practice and lessons.
- Study routines previously consumed all free time. Fill mode now assigns ordered lesson segments by course ID to open routine occurrences. Each occurrence stores up to 12 validated parts in an optional allocations array. The parent remains the only appointment and source of planned minutes. Segments retain lesson IDs and can span days. Free capacity mode counts existing study appointments and excludes personal and career time. Replacement is opt-in for selected future generated IDs. The preview reports overflow and requires confirmation before saving an incomplete plan or removing generated work. Edited previews use current totals and compare changes against their initial values.
- Applying a generated plan re-runs the preview, checks the schedule fingerprint, slot identity, day, block, duration and ordering, and writes in a transaction with a shared profile version check. Allocated parents cannot be shortened below their assigned duration or relinked to another course. Legacy bulk tasks remain supported separately. A racing manual insert after the last query can still bypass the preview snapshot. A partially scheduled lesson is considered open until its existing work is resolved. The generator does not create durable backlog records for overflow. Recheck stale plans before retrying.
- Explicit archive transfer updates only active routine templates and eligible future open routine blocks in a transaction. Today, completed work, lesson-bearing tasks, allocated blocks and manual work stay with the original course. It does not rename blocks. Transfers above 440 linked records are refused. The default archive workflow pauses linked schedules. Restoring a course does not undo an explicit transfer.
- The study zone is set when reading the profile and preferences. Calendar ranges use date-only arithmetic. Workspace queries refresh on a detected study-day change. Existing date-only records retain their calendar values. Full overnight, device change, background reminder and multiple-zone behavior needs device testing.
- Notes preserve selection during formatting. Save queue and UID checks reduce stale writes. A storage failure is reported before closing. The new selection actions create an editable linked card, short-answer exercise or dated Planner task. Review scheduling here does not deliver a push notification. Keep offline drafts synced before sign-out. Browser storage can be unavailable or cleared.
- Feedback stays in the owner's existing collection. Copy, Markdown and JSON use a minimized report, with route allowlisting and redaction of common credential patterns, identifiers, links and emails. An editable review lets the user add expected behavior. Only a configured VITE_SUPPORT_EMAIL enables a mail draft. Opening the draft or copying it is not delivery. Review free text manually. No old reports are submitted, no public admin check or inbox was added.
- The UI regression run exposed the lesson title being merged with metadata for exact text selection. The title now has its own element. The old provider test now explicitly handles onboarding before checking reload. The formatting test uses real keyboard selection in the editor.

### Completion matrix

The Files column uses basenames under src unless otherwise indicated. Verification names the evidence available for each row, including existing regression coverage. A smoke check exercises the route and layout only.

| Area | Implemented | Verified | Files | Remaining work |
|------|-------------|----------|-------|----------------|
| Onboarding | Profile persistence, retry, skip, resume and re-entry | Email, denied write and Google popup in emulator | NewUserOnboarding, preferences, Workspace, firestoreApi | Cross-device continuation of individual unfinished fields |
| Authentication | New-account detection and workspace isolation, split layout and compact phone masthead | Signup, login, Google, reload and disposable deletion | Auth, main, api | Real redirects, recovery mail, provider expiry and visual refinement |
| Dashboard | UID focus, daily progress, contextual lesson, four metrics, practice and mistakes | Browser focus and archive fallback, screenshots | Home, QuickStudy | Cross-device focus, unified ranking and more populated layouts |
| Course cards | Start links, activity, cover motion, optional transfer | Browser library and archive, transfer integration | List, workspace.css, firestoreApi | Transfer dialog end-to-end and shared element transitions |
| Curriculum | Module numbers and meters, notes, bookmark, exercise and requirement indicators | Browser lesson creation, edit and navigation | Builder | Additional learning statuses, jump to current and richer timeline |
| Course builder | Filtered lesson views with existing bulk actions and history | CRUD, cross-module ID and playback retention | Builder | Large reorder benchmark |
| Import Studio | Quick create beside advanced workflow, editable ordered grouping suggestions | Browser quick and large import, duplicate and interrupted import integration | Import, chapters | Live YouTube failures and richer operation-specific progress |
| Learning workspace | Lesson context and progress, retained resizable panels and focus | Player fixture, checkpoint, resume and understanding tests | Learn | Completion sequence polish and real iframe/mobile keyboard testing |
| Notes | Selection formatting, editable actions, draft and queue guards, writing width | Autosave, successive edits, keyboard formatting, linked card and storage tests | Notes, storage, Shell | Cross-device conflict recovery, focus mode, selection actions on touch |
| Library | Grid/list, recent and alphabetical order, linked-course filtering and expandable note previews | Route smoke and linked note previews | Library | Pinned collections, filtered navigation and longer document previews |
| Practice | Schedule filters and counts, structured week and date ordering | Unit ordering, quiz and coding draft checks | Practice, workload, firestoreApi | Difficulty, estimates and more detailed coding presentation |
| Flashcards | Session rating breakdown, position and side indicator, retained scheduling | Review, 501-card pagination, export and incomplete record rendering | Revision | Physical swipe testing and rating breakdown assertions |
| Mistakes | Due-first sorting, status controls and grouped reasoning | CRUD, resolve, reopen and flashcard conversion | MistakeNotebook | Long code and populated narrow views |
| Planner | Three modes, allocations, edited capacity, consent, dirty preview, current block and live task estimates | Rules, allocation, stale edit, replacement, browser routine and dismissal checks | Planner, plan, firestoreApi, firestore.rules | Time-grid resizing, automatic redistribution, task notes and competing manual writers |
| Study timer | Retained explicit recording, immutable timer IDs and pause handling | Reload, two browser tabs, break exclusion and concurrent duplicate requests | Timer, studyClock, integration.test | Sleep recovery and optional playback tracking |
| Analytics | Calendar range fixes and textual planned/actual comparison | Integration totals and route smoke | Analytics, date | Subject distribution and broader date filters |
| Settings | Reopen setup, timezone, save guard, retained export and deletion flows | Reload, preferences and existing account checks | Settings | More section and save-state refinement |
| Feedback | Private log, sanitized export and reviewed email handoff | Browser review and private CRUD, rules and redaction tests | BetaFeedback, shareFeedback, mistakeHelpers | Secure inbox, optional attachments and contact consent |
| Landing page | Active miniature lesson tools and organized playlist preview | Responsive controls and demo switcher tests | LearningStack3D, PlaylistTransformation, landing.css | Full miniature interfaces and intermediate perspective review |
| Mobile | Responsive controls and viewport checks | Chromium route sweep and mobile flows | workspace.css, workspace.spec | Physical phones, keyboard overlap and all populated states |
| Accessibility | Labels, native progress, keyboard selection, table and motion preferences | Browser keyboard, reduced motion and focus checks | Learn, Notes, Analytics, workspace.css | Manual screen reader, contrast and full WCAG 2.2 AA audit |
| Performance | Existing route splitting retained, measured output | Production build and local preview | vite.config.ts inspected, no dependency changes | Field vitals, cold authenticated route and low-end devices |

## Design and verification notes

The existing light #315FAD and dark #93B8FF tokens remain in main.css. Interaction changes use existing Motion, CSS and native controls. [Skiper](https://skiper-ui.com/) informed thumbnail reveals and restrained elevation. [Cult](https://www.cult-ui.com/) and [Motion Primitives](https://motion-primitives.com/) informed disclosure controls, progress feedback and the compact import path. [Watermelon](https://ui.watermelon.sh/) informed the task and activity grouping. [Details](https://www.details.so/inspo) and [21st](https://21st.dev/) informed feedback review, form hierarchy and primary actions. The stack retains perspective and reduced motion with reference to [Osmo](https://www.osmo.supply/) and [ThreeUI](https://threeui.com/). [MotionSites](https://motionsites.ai/), [Apple](https://www.apple.com/) and [Gnani](https://www.gnani.ai/) provided additional public design references. [Animos](https://animos.app/editor) did not expose a usable editor preview in the reference inspection. No proprietary implementation or new animation runtime was imported.

New local React components are ArchiveOptions in List.tsx and SelectionTask in Notes.tsx. The new library files provide preference parsing, block allocation and capacity checks, chapter suggestions and feedback sanitization. No React components or packages were removed. No dependency, lockfile, project ID, authentication provider, server secret or existing route was changed. The existing emulator workflow runs with the repository's Java and Chromium setup. Use TEST_GAPI=1 for the optional Google emulator cases where provider scripts are reachable. No live Google identity is needed.

The browser sweep uses Chromium at 320, 360, 375, 390, 430, 768, 1024, 1280, 1366, 1440 and 1920 CSS pixels. It toggles light and dark, waits for fonts, and checks document width, headings, loading and alerts for Home, Courses, Notes, Paths, Library, Resources, Bookmarks, Practice, Mistakes, Planner, Quick Study, Revision, Analytics, Feedback, Settings, Help and Demo. CURRIO_VISUAL=1 captures 1280 light and 390 dark for local inspection. These were mostly new-account states. Visual review identified the initial ID-like greeting, limited empty-state guidance and excessive mobile authentication header height. Other browser tests exercise editing, importing, playback fixtures, dialogs, timers and landing controls. This does not prove every panel fits every screen or verify physical input methods.

### Deployment and rollback

The Firebase project configuration, auth provider setup and data collections remain intact. Deploy compatible owner rules before any client that writes new fields. Additional profile fields are optional and scoped to owner updates. Existing unchanged weekday values are tolerated, while new or changed lists must be nonempty and unique. Zone names are checked with Intl in the application and bounded in rules. Practice date and week fields and appointment allocations have rule validation. No batch migration, deletion, backfill or historical rewrite is needed.

Before a student pilot, test a staging instance with existing course data copied as synthetic fixtures. Recheck the authorized sign-in domains, verification redirect, server-side YouTube configuration, export completeness and account erasure readiness. No secure developer inbox was found. Keep feedback private unless the student chooses to share a reviewed draft. Direct delivery would require a server-authorized endpoint, rate limits, abuse review and negative authorization tests.

To roll back an unpublished build, switch to the previous worktree or use a separate checkout of 7b85c1f349c8157a87f2bf483663ef546fd8b8cb. For a deployed version, restore the previous web artifact and service worker together. Retain compatible owner rules while optional fields exist and test older clients against those documents before reverting any rule. Do not reset user documents or restore an old production database snapshot over newer work. A rollback does not undo student-authorized schedule changes.

## Performance investigation

Identical package lock and production builds on the fetched baseline and working branch give these sizes. All figures are bytes unless marked KiB. Gzip totals are the sum of independently compressed JS files. Precache comes from the build manifest.

| Measure | Baseline | Revised |
|---|---:|---:|
| Complete dist | 4,094,859 | 4,139,265 |
| All JavaScript | 2,900,137 | 2,939,504 |
| All JavaScript gzip | 913,866 | 926,542 |
| HTML entry and module preloads, 7 scripts | 781,734 | 783,173 |
| Entry and preload gzip | 253,045 | 253,511 |
| CSS | 190,992 | 196,031 |
| WOFF2 fonts | 160,636 | 160,636 |
| WebP | 707,586 | 707,586 |
| PNG | 112,091 | 112,091 |
| PWA assets, 87 entries in both | 3,264.23 KiB | 3,307.59 KiB |
| Landing JS transfer including resource timing overhead | 305,443 | 306,130 |
| Landing JS encoded body | 298,843 | 299,530 |
| Landing JS decoded body | 906,554 | 908,728 |

The 7.4 MB build was not reproduced. Total growth was 44,406 bytes. The largest output files include lazy Analytics (464.18 kB), application index (439.58 kB), lazy Notes (376.57 kB), alpine.webp (318,028 bytes) and Firestore (275.40 kB). The separate Landing bundle is about 41 KiB with 29 KiB CSS. Font and image sizes were unchanged. No recordings, prompt files or QA screenshots were found in the production output. A package tree scan found 33 package names with multiple installed versions, including tooling. React, React DOM, Firebase, Motion, Recharts, Lucide and Zod each had one version under their own package name. This does not determine bundled duplication. No identical files or unreferenced images and fonts were found by a hash and filename scan excluding precache references. The application already splits the chart, editor and marketing routes. No new chart or motion library was installed.

A single cold Chromium run per width used a local Vite preview of each production build. Service workers and external requests were blocked. At 6.5 seconds the page had requested 22 scripts in both builds. Measured LCP at 390px was 836 ms before and 512 ms after, CLS zero for both. At 1280px it was 636 ms before and 496 ms after with CLS about 0.00003 for both. These are unthrottled local observations subject to host load. They cannot establish a speedup, production Core Web Vitals or INP. No authenticated transfer budget was inferred from the landing page.

### Visual follow-up

A second pass used a disposable verified emulator identity and synthetic course, lesson, exercise, note, bookmark-free library, mistake, session, task and card data. I reviewed 1280px light and 390px dark views of Learn, Courses, Builder, Home, Planner, Practice, Mistakes, Revision, Analytics, Notes and Library. Chromium reported zero horizontal document overflow for these screens. External YouTube requests were blocked in this pass so the player exposed its recovery link. The incomplete fixture omitted the ease factor on a card. Revision threw on number formatting. The follow-up fix handles missing ease on the review screen, history and CSV export without editing the original card. Empty dashboards, the landing sample and all populated states still need real student usability testing.

Login and signup were checked at each requested width. At 320px the revised compact header kept the bottom of Sign in at about 522px and Create account at 589px. The consent and support content is reached through the existing Privacy Policy, Terms of Use and Contact & Feedback dialogs. I opened and closed each from login and signup at 320 and 1280. No horizontal dialog overflow was detected.

### Reproduction

Use the repository Bun lockfile and the CI Bun version. The local equivalent used npx with bun@1.5.0 and Java 26 for emulators. CI includes Java 25 and Playwright install steps. A sandboxed route attempt failed and was repeated with loopback available. A terminated emulator process was cleaned up before restarting the isolated checks.

```sh
bun install --frozen-lockfile --ignore-scripts
npm run typecheck
npm run lint
npx eslint firestore.rules
npm test
npm run build
npm run test:routes
TEST_GAPI=1 CURRIO_VISUAL=1 npm run test:emulators
docker compose config --quiet
docker compose build
```

The browser suite defaults to fixture video playback. The optional TEST_PLAYER live iframe run was excluded. The Docker check used a local Compose override on port 4397, checked /health/live and /health/ready, and took the container down. The isolated container reported Firebase configured, YouTube disabled and deletion disabled. Emulator deletion checks used disposable identities. No new secrets are required to review the UI.

### Change inventory

Implementation commit 2426d7d1404e0bb7c48733cdd79eefa33f9b4487 on feat/currio-3-completion. Timer test synchronization was adjusted in 196ff4361fe25ead4508f40784b3118ebffcf381. The report is a separate documentation commit. Run git rev-parse feat/currio-3-completion to identify the tip including this report. M means modified, A means added.

```text
M	firestore.rules
M	firestore.rules.test.ts
M	src/app/Settings.tsx
M	src/app/Workspace.tsx
M	src/components/layout/Shell.tsx
M	src/components/player/Learn.tsx
M	src/features/analytics/Analytics.tsx
M	src/features/auth/Auth.tsx
M	src/features/courses/Builder.tsx
M	src/features/courses/Import.tsx
M	src/features/courses/List.tsx
M	src/features/dashboard/Home.tsx
M	src/features/dashboard/NewUserOnboarding.tsx
M	src/features/feedback/BetaFeedback.tsx
M	src/features/marketing/LearningStack3D.tsx
M	src/features/marketing/PlaylistTransformation.tsx
M	src/features/marketing/landing.css
M	src/features/notes/Notes.tsx
M	src/features/planner/Planner.tsx
M	src/features/planner/Practice.tsx
M	src/features/planner/QuickStudy.tsx
M	src/features/practice/MistakeNotebook.tsx
M	src/features/resources/Library.tsx
M	src/features/revision/Revision.tsx
A	src/lib/chapters.ts
M	src/lib/date.ts
M	src/lib/mistakeHelpers.ts
A	src/lib/plan.ts
A	src/lib/preferences.ts
A	src/lib/shareFeedback.ts
M	src/lib/storage.ts
M	src/lib/workload.ts
M	src/main.tsx
M	src/services/api.ts
M	src/services/firestoreApi.ts
M	src/styles/main.css
M	src/styles/workspace.css
M	src/types/index.ts
M	tests/beta-features.test.ts
M	tests/integration.test.ts
M	tests/study-schedule.test.ts
M	tests/workspace.spec.ts
A	docs/currio-3-completion.md
```

## Readiness assessment

**Hold the student beta.** The branch is ready for internal staging review. It is a partial implementation of the full 3.0 brief. Before admitting students, verify sign-in redirects, resets, real YouTube playback and quota responses, schedule races, offline editing across sessions, recovery on shared devices, restore behavior and phone keyboard access on physical hardware. Verify the deployed rules with the new client and the rollback client. Use a disposable staging identity to verify export and deletion configuration. No application or Firestore changes have been deployed.

There are scope gaps beyond these launch checks. Curriculum personalization still lacks several requested statuses. Recovery tools for missed work, week-grid resizing, complete practice metadata, lesson completion motion, analytics distribution and a full cross-page motion and accessibility pass remain open. Explicit timer and manual study logs remain the source of truth. No automatic playback logging, arbitrary code execution, privileged inbox or paid service was introduced.

## QA status

The production bundle passed type checking, application and rules lint, 43 unit cases, 34 regression cases and one server route case. The demo Firebase project passed 21 rules and 17 integration cases. Additional coverage includes duplicate timer commits, moving a lesson across modules while preserving ID, bookmark and playback position, owner restrictions, setup state, selecting replacement IDs, capacity and archive transfer.

The existing controls and data paths were retained. Earlier runs caught the curriculum text regression, onboarding dialog handling and selection simulation. A note persistence test originally performed a hard navigation before the editor acknowledged saving. The test now awaits dialog closure. The editor also waits for pending writes when a learner reverts to an earlier value, preserves deliberately emptied draft fields and prevents older saves closing over later edits. A beforeunload warning covers in-flight changes. A forced exit before acknowledgment is still different from a confirmed cloud save.

A two-tab test exposed a timing assumption in the test. The timer correctly disables saving before a full second has elapsed. Waiting for the enabled control in the second tab before pausing produced three consecutive successful runs. The storage event cleared the timer from both tabs after one write. A separate test submits the same timer ID concurrently and verifies a single session.

The review gallery is a local deliverable outside version control at /home/ritesh/currio-3-qa.html. It contains 60 screenshots across 21 sections and no external images. It passed checks for broken image sources, internal links and document width at 320 and 1280. The gallery includes the repaired Revision route. It uses snapshots from multiple checkpoints and is excluded from dist.

### Final local results

| Suite | Baseline passed | Revised passed |
|---|---:|---:|
| Unit | 39 | 43 |
| Regression | 34 | 34 |
| Server routes | 1 | 1 |
| Auth and Firestore integration | 12 | 17 |
| Firestore rules | 20 | 21 |
| Playwright Chromium | 27 | 36 |
| Total | 133 | 152 |

The final Playwright rerun used the same emulator build and two workers with TEST_GAPI=1. All 36 passed in 3.6 minutes. The three timer repeats are excluded from the total. Earlier failed and interrupted runs are superseded by these results. The local frozen installation, typecheck, application lint, Firestore rules lint, production build, Docker image and both health probes passed. These local results predate the GitHub push. Production was not deployed. This result is for the checked-in application and tests, subject to the staging and product gaps above.

### GitHub follow-up

The first push exposed a race in the browser test for formatted text becoming a flashcard. A pending animation frame restored an older selection after Select All. Formatting and slash commands now restore selection in a layout effect when React commits the text. Typecheck and lint passed. The unchanged formatting and successive note editing tests passed four times each on the local emulators. See the Actions run for the current branch tip for remote status.
