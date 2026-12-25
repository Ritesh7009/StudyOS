# Currio workspace refinement on 2.2

25 December 2026 · [Implementation baseline 180cba1](https://github.com/Ritesh7009/StudyOS/tree/180cba131677fad9e7f7c2e25fc35b4dfc9aaddb)

**Release decision — controlled beta review.** Keep production publishing manual. Confirm the rules on the existing named database, real provider configuration and device checks below before a wider release. The requested report name retains the earlier project label. The application remains at 2.2.0.

## What changed

| Area | User-visible result and engineering changes |
| --- | --- |
| A · Form safety | Multiple choice starts with “Select the correct answer”. A valid explicit selection gates Save. Changing the options preserves a matching edited answer and removes a deleted answer. Client and data layer validation reject ambiguous and empty choices. Controlled practice and resource forms compare state. Other guarded dialogs compare initial values, including checkboxes and hidden curriculum state, on dismissal. Reverted or untouched forms close immediately. Failed writes leave the editor available. |
| A · Design and accessibility | The workspace uses shared neutral surfaces, restrained lavender, type sizing, compact rows, visible focus, pressed states and reduced motion. Loading layouts follow the route while the shell stays mounted across standard page changes. The full-screen studio and player have dedicated fallbacks. The phone drawer moves focus inside, makes background content inert and returns focus when dismissed. |
| A · Analytics and planning | The heatmap shares space with weekly consistency, stacks on narrow screens and has empty-state guidance. Course completion follows without a large unused region. Retained the working planner capacity breakdown and regression-tested “0 of 60 minutes scheduled”. |
| B · Overview | A new learner gets a name-based greeting, import and creation actions, a dismissible checklist and links to templates and study tools. Returning learners see the actual lesson, module, artwork, remaining estimate, tasks, revision and active courses, seven days of activity and recent notes and bookmarks when present. All content comes from the signed-in workspace. |
| B · Library | New YouTube imports can store the playlist thumbnail, with a local landscape fallback and manual cover choices. Cards and rows expose level, module and lesson counts, completion, remaining duration, recent access and a direct study action. Compact filters, explicit grid/list state and existing archive/restore actions support larger collections. |
| B · Import Studio | A dedicated route at `/courses/import` separates method, source entry, lesson selection, curriculum and final review. Scratch creation stays compact. Back and Next retain preview and organization state, including manual source fields. Unchanged sources reuse the preview. A virtualized selection list supports search, range, filtered selection, availability, duplicates and assignment. Organize as one module, per playlist, by size, by exact count or manually. Drag targets have selection and range alternatives. Review shows the cover, lesson and duration totals, exclusions and modules. |
| B · Recovery | Import writes retain the existing 400-operation chunks. Cancellation and a failed batch preserve acknowledged work and the remaining plan. Retry uses the same course and acknowledged module IDs. A failed lesson batch stops later writes to preserve ordering. The result offers Start learning, Edit curriculum and View course. Keep the result open until retry completes. |
| C · Builder | The sticky editing controls include module jump, search, expand/collapse, keyboard and drag ordering, bulk movement and eligible undo/redo. Failed outline changes can be retried. Reordering writes changed positions while keeping course-version checks. Existing module descriptions, deletion confirmations and reference cleanup remain available. |
| C · Player | Searchable modules show completion, two-line lesson titles, title tooltips and unbroken durations. Desktop panels resize and remember preferences. Mobile uses a curriculum drawer and study tools below the lesson. The official YouTube iframe, fallback URL, previous/next, bookmark and completion remain accessible. Focus hides secondary panels. F toggles focus and Escape exits. Notes, Practice, Resources and Summary support keyboard navigation and manual summaries. |
| D · Roadmaps | Preserved Python Backend Engineer. Added DSA with Python, full-stack Python and FastAPI, Java and Spring Boot, frontend development, machine learning fundamentals, DevOps, system design and computer science interview preparation. Each outline contains editable topics, objectives and milestones. Learners can attach courses and target dates. The stage list shows state, prerequisites, progress and missing links. Circular course prerequisites block saving. Templates supply structure only. |
| D · Study tools | Denser notes, keyboard editor modes, code copy and mobile reading improve the existing Markdown, pin, tag, timestamp, offline draft and autosave flows. Practice adds topic filtering, course association, local code recovery and a single confirmed draft reset. Existing attempt history and categories remain. Revision keeps SM-2, keyboard grading and CSV export. CSV import validates a UTF-8 file up to 2 MB, accepts quoted multiline fields, skips matching front/back pairs in the chosen deck and can retry the remaining cards. Imports create new schedules. Resource validation, favorites, type icons and collections were retained. |
| E · Responsive behavior | The course filters compact into two columns, long titles wrap, import headers and actions stay available, notes stack and controls accommodate narrow screens. The browser audit includes overflow assertions, screenshot review and mobile actions. |
| F · Focus timer | Stopwatch, adjustable focus and break intervals, pause, resume, reset and completion state are integrated below lessons. The timer uses an account-scoped local start time and accumulated active time. Intervals cap at the chosen length and the stopwatch caps at 24 hours. Stop & save credits whole seconds to the starting date and lesson. Breaks never write sessions. A deterministic session ID and Firestore transaction protect retries. Video checkpoints do not write additional study sessions. No notification permission is requested. |

## Storage, security and compatibility

- Existing Auth accounts, Firestore paths, owner checks, verified writes, immutable review and attempt history, deletion locks, data export and same-origin proxy remain in place. There was no production data operation or migration.
- Course creation optionally accepts `playlistThumbnail` on HTTPS `i.ytimg.com` and a boolean `usePlaylistCover`. Owners can change the display flag. The thumbnail is immutable on normal updates. Old courses remain valid without either field. Existing imported courses have no automatic artwork backfill.
- Roadmap stage metadata reuses the bounded `milestones_list` and linked course entries. Module descriptions already have a rule. Timer entries use the established sessions schema. Local practice drafts and pending timer state join personal export and local cleanup. Presentation settings are device preferences.
- No new backend dependency, hosted service, paid call, PostgreSQL runtime, cloud project or IAM requirement was added. The historical Python service, deployment settings and application version were left intact. See [the 2.2 reliability report](reliability-report.md) for account deletion prerequisites and recovery.

## Verification

Run in the repository root. Local tooling used Bun 1.5, Node 26 and OpenJDK 26. For a fresh browser installation run `npx playwright install --with-deps chromium --only-shell`. Emulator mode builds `dist-test`, uses the local demo project ID and stores test accounts in the disposable Auth and Firestore emulators. The test harness uses ports 9099, 8089 and 4192.

| Command | Observed outcome |
| --- | --- |
| `bun install --frozen-lockfile --ignore-scripts` | Passed with no dependency changes. |
| `npm run typecheck` | Client and server both passed. |
| `npm run lint` | ESLint passed across source, server, test and configuration targets including Firestore rules. |
| `npm test` | Passed both test files and all 26 source regression checks. Running `node --import tsx tests/unit.test.ts` and `node --import tsx tests/bookmarks.test.tsx` separately confirmed six unit cases and one four-state render test. |
| `npm run build` | Passed. Vite emitted non-fatal third-party annotation warnings. The production service worker was generated. |
| `TEST_GAPI=1 TEST_PLAYER=1 npm run test:emulators` | Passed 14 Firestore rules tests, eight integration tests and all 17 authenticated and public Chromium workflows. The final browser run took 2.2 minutes. Emulators stopped cleanly. |
| `npm run test:routes` | Passed. The production server served the SPA, deep links and assets, checked health, rejected unauthorized API calls and kept deletion gated. |
| `docker compose config --quiet` and `docker compose build` | Passed. A disposable network-isolated container returned 200 for both health endpoints, the root and a learning deep link. |
| `git diff --check` and `git diff --cached --check` | Passed. |

`npm run test:emulators` without flags is the default isolated suite. The two opt-in flags enable Google SDK loading with the emulator and live official YouTube iframe playback respectively. Both require network access. The normal player fixture permits deterministic 82-second checkpoint assertions. The live test clicks the player’s own Play button, observes advancing video time, pauses, checks the emulator progress document and checks the iframe start parameter on reload.

During development the artwork test used an account locked by the erasure test. A separate owner fixture resolved the failure while retaining the lock. A Google popup test also clicked before the provider UI was initialized. After waiting for the provider screen it passed twice in isolation and again in the complete suite. The live player check uses the embedded Play button to start playback.

The viewport matrix covers **320, 375, 390, 430, 768, 1024, 1280, 1440 and 1920 px**. The route sweep also checks 360 px. It measures document width across overview, courses, notes, paths, resources, bookmarks, practice, planner, revision, analytics, settings, help and demo. A second pass measures the studio selection and organization steps, builder, populated grid and list, overview and player. It captures 375 and 1440 px screenshots and checks the long-title duration for nowrap. The tests also exercise the mobile drawer, focus return, manual form navigation and the compact player.

### Reproducing the outstanding live playlist check

The ordinary test server deliberately uses a fixture for YouTube metadata. To check one small public playlist without writing to production Firebase, use a server-only `YOUTUBE_API_KEY` supplied through a local secret manager to the server process. Do not include its value in shell history, browser configuration or the repository. This optional manual check consumes YouTube quota. It was not run here.

```sh
npx vite build --mode emulator --outDir dist-test
npx firebase emulators:exec --project demo-currio --only auth,firestore \
  'env CURRIO_TEST=1 GCLOUD_PROJECT=demo-currio FIRESTORE_EMULATOR_HOST=127.0.0.1:8089 FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099 PORT=4192 NODE_ENV=production node server.ts'
```

Open `http://127.0.0.1:4192/login`, create a disposable identity through the local Google provider and preview the playlist in Import Studio. Check the title, channel, availability, image and lesson durations against the source. Import a subset, open the player, then stop the process and emulators. Do not publish the emulator build.

### Measurements

- The production entry and five JavaScript preloads totaled 555,009 bytes, or 175,752 bytes compressed individually with gzip. This adds 193 compressed bytes over the 2.2 report. The PWA precache is 65 entries and 2,031.57 KiB. Full production hosting latency was not measured.
- The emulator fixture with 2,000 lessons returned 3,524 documents over 34 queries for concurrent courses, analytics and tasks, matching 2.2. After a note write a courses and analytics refresh read only the new note. Instrumentation counts returned documents. Billing can differ. The library requests extra module reads for visible courses, shared with the detailed course cache. The fixture excludes the extra library module counts and path reads.
- The preview list renders a window of video rows. Filtering and aggregate counts still scale with the in-memory collection. Course summaries, exports and analytics remain proportional to user data. CSV writes are sequential with a retryable tail.

## Limits and deliberate deferrals

- The Google SDK and local Auth provider flow use disposable emulator identities. Production Google OAuth, consent, project origin configuration and genuine user records were outside this test. No server-side YouTube Data API key was configured in the test workspace. Metadata and pagination use a deterministic upstream fixture through the authenticated Express route. The live player check uses a public video with fixture metadata.
- The large import test samples a 120-video, three-page preview, imports nine lessons into four modules and checks Back, Next, layout, editing and playback navigation. The separate integration test cancels a 401-lesson write after 400 and repeats the retry to check deduplication. These tests do not establish unlimited browser capacity or simulate every network outage. Recovery state for interrupted imports is in memory. Refreshing or closing the studio loses the pending plan. Committed records persist.
- Dialog protection covers close controls and Escape. The studio also requests the browser’s standard unload warning for unsaved sources and selections. Browser history navigation within the SPA is not a universal navigation blocker. Device drafts can be lost on sign-out or storage clearing. The timer measures elapsed running time, including time away until paused or capped. It does not infer attention, split sessions at midnight or synchronize a running interval across devices.
- Optional Python execution was deferred. [Pyodide workers](https://pyodide.org/en/stable/usage/webworker.html) can keep execution off the UI thread. A same-origin worker can also reach [IndexedDB](https://developer.mozilla.org/en-US/docs/Web/API/WorkerGlobalScope/indexedDB) and [network requests](https://developer.mozilla.org/en-US/docs/Web/API/WorkerGlobalScope/fetch). A separate credential-free isolation boundary with a restrictive network policy, bounded output, termination and a narrow message interface needs review first. The existing non-executing editor remains available.
- Chromium viewport emulation cannot validate physical keyboards, all touch gestures, device safe areas, Safari or assistive technology. The audit is a sample of meaningful workflows. It does not certify every permutation or accessibility compliance.

## Manual verification and publishing

1. Review this diff and run the verification commands above in CI with Node 24+, Bun, Java and Chromium. Confirm that the operator approves release timing. The GitHub push workflow runs verification only. Production publishing is separate.
2. Compare `firestore.rules` against the deployed rules of the existing **named** Firestore database in `firebase-applet-config.json`. Preserve any additional production protections. Have an authorized maintainer publish the reviewed optional cover fields to that database before publishing the client. The emulator configuration targets local testing. Avoid deploying it against a default cloud database by mistake. There is no data rewrite.
3. In a controlled preview of the existing host, configure `YOUTUBE_API_KEY` only on the server. Verify a public playlist, multiple sources, a private or unavailable entry, duplicate filtering, a subset, custom module titles and a second import into an existing module. Confirm playlist quota and image fallbacks. Sign in with an authorized test Google account, reload and sign out. Check the official iframe and resume on the intended origin.
4. Use disposable emulator records for destructive checks. Review the three themes, keyboard-only operation and focus return, reduced motion, browser zoom, offline drafts and retry, export, archived courses, path references and timer attribution. Repeat import, editing, note entry and deletion on touch devices with the keyboard open. Do not delete real accounts as a smoke test.
5. Serve production `dist` and Express from the same origin with `npm start` or the verified Docker image. Check health, a deep course URL, API authentication and service-worker update behavior. Retain the prior image for rollback and preserve additive schema support if older clients are restored.
6. Keep production erasure gated under Starter Tier until trusted cleanup access is independently confirmed. Keep privacy contact, support email and retention notices operator-configured. Public Issues is for non-sensitive feedback only. No claim is made about immediate backup or infrastructure-log erasure.

## Files in this refinement

- `docs/currio-2.1-refinement-report.md` (new)
- `firestore.rules`
- `firestore.rules.test.ts`
- `src/app/Settings.tsx`
- `src/app/Workspace.tsx`
- `src/components/layout/Shell.tsx`
- `src/components/player/Learn.tsx`
- `src/components/player/Timer.tsx`
- `src/components/ui/Skeletons.tsx`
- `src/components/ui/common.tsx`
- `src/features/analytics/Analytics.tsx`
- `src/features/courses/Builder.tsx`
- `src/features/courses/Forms.tsx`
- `src/features/courses/Import.tsx`
- `src/features/courses/List.tsx`
- `src/features/courses/VirtualVideoList.tsx`
- `src/features/dashboard/Home.tsx`
- `src/features/learning-paths/Paths.tsx`
- `src/features/learning-paths/templates.ts` (new)
- `src/features/notes/Notes.tsx`
- `src/features/planner/Planner.tsx`
- `src/features/planner/Practice.tsx`
- `src/features/resources/Resources.tsx`
- `src/features/revision/Revision.tsx`
- `src/features/revision/csv.ts` (new)
- `src/lib/studyClock.ts` (new)
- `src/lib/validation.ts`
- `src/main.tsx`
- `src/services/api.ts`
- `src/services/firestoreApi.ts`
- `src/styles/workspace.css` (new)
- `src/types/index.ts`
- `tests/integration.test.ts`
- `tests/unit.test.ts`
- `tests/workspace.spec.ts`
- `tests/youtube.mjs`
