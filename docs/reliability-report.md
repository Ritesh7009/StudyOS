# Currio 2.2 reliability report

25 December 2026 · Branch `currio-2.2` · [Audited baseline a05e9ed](https://github.com/Ritesh7009/StudyOS/tree/a05e9ed302d3d8149af874886ece9a168001f743)

**Verdict — ready for controlled beta review. Hold production erasure and broad release.** The changes and checks are local. No deployment, new Firebase project, production account test, migration or production data modification took place. No hosted CI run was triggered. Existing Firebase project identifiers and the historical Python backend were preserved.

## Changes and evidence

| Area | Correction | Verification |
| --- | --- | --- |
| Bookmarks and routes | Restored the missing Loading import. Checked route dependencies, surfaced secondary query failures on overview, paths and practice, and provided recovery for a missing course. | Rendered Bookmarks with pending, failed, empty and populated React Query states. Chromium opened a saved bookmark and exercised empty routes, a broken course link and navigation back. |
| Resume | Header, palette, dashboard and course views derive the target from recorded access to an existing lesson. A newly created course cannot displace a real visit. Bulk completion and reset preserve visit chronology. The player records short pauses, uses the course ID for lookups and restores the saved time. | Integration checks cover empty courses, bulk changes and completion. Chromium navigated to the second imported lesson through the palette and dashboard and confirmed the header link and player start at 82 seconds. |
| Revision | Applied deck, local due date and suspension checks across all pages. Search stays within its view. Deck counts, due queue and CSV cover the full selection. Cards, decks and history can display more rows. CSV quotes fields and escapes formula prefixes. | Only card 501 was due. Browser checked a 502-line CSV including the header, the last card, a second display page, search and deck filtering. Integration checked analytics and SM-2 rescheduling. |
| Read limits | Replaced one-page reads and page-count ceilings with owner-scoped snapshot cursors. All remaining Firestore limits in the client set page size. Courses, modules, lessons, paths, progress, notes, resources, bookmarks, sessions, tasks, practice items, submissions, reviews and cards traverse to exhaustion. Search and analytics consume the resulting sets. | Exercised 2,000 lessons and 501 each of tasks, cards and attempts. Full results and a nested export were asserted. Course list navigation, recent activity previews and chart time windows remain deliberate display choices. |
| Progress and analytics | Shared in-flight reads and 30-second snapshots by UID and collection. Reused lesson and attempt reads, joined difficult and recent lessons by ID and computed required totals and remaining duration from actual records. Removed the 365-day streak ceiling. Scoped invalidation makes note saves independent of the course library. | Measured counts below. The integration suite checks that a new attempt invalidates its history and a new note refreshes analytics without rescanning lessons. |
| Notes and planner | Transactional saves preserve concurrent progress and reject stale note revisions. Offline drafts stay tied to the signed-in account. Planner writes use chunks, task toggles await completion and generated tasks use a distinct ID prefix. Clearing the generated plan preserves manual work. | Tested timestamp insertion and autosave against persisted Firestore data, a stale edit, planner CRUD, 201 generated tasks and preservation of a manually linked task. |
| Actions and validation | Aligned link and collection bounds with rules, preserved answer choices when editing private practice, checked duplicate options and array bounds, and prevented hidden resource selections from participating in bulk deletion. Failed resource operations remain selected for retry. Updated menu handling, modal shortcut guards, theme control, analytics navigation, pagination and empty results. | Browser exercised creation, editing and deletion, confirmation cancellation, invalid resource URL, bulk selection, Ctrl+K, practice feedback and review. Some checks are source inspections. Every possible combination of inputs and menu states has not been exercised manually. |
| Public experience | Kept Currio branding. The explicitly local interactive demo lets visitors choose sample lessons and create a module without persisting sample data. Replaced operator placeholders with Ritesh Kumar Choubey, independent developer in India, [Currio](https://currio.ai.studio/) Beta. | The public GitHub API reported Issues enabled for the unarchived repository. The browser test checks the operator, public warning and destination. [GitHub Issues](https://github.com/Ritesh7009/StudyOS/issues) is for general feedback, feature requests and non-sensitive bugs only. Never post private notes, account information or privacy requests there. |
| Delivery | The root CI workflow checks the active app. Docker uses a frozen build stage and a non-root Node runtime serving Express and Vite output together. Compose binds loopback. Render automatic deployment is disabled in the blueprint. Retired the obsolete frontend lock, Nginx proxy and frontend Dockerfile. | Local production server and container smoke checks. No PostgreSQL, Python service or paid service is required for the app. |
| Loading cost | Split Firestore initialization from login, use dynamic imports and explicit SDK chunks, and keep heavy route chunks out of the PWA install cache. | The production HTML omits the Firestore preload. The measured JS totals below include preloads. |

## Data export and deletion

Settings offers JSON download before the destructive flow. Version 2 includes the profile and preferences, courses with sorted modules and lessons, unassigned lessons, paths, progress and playback, notes, bookmarks, linked resources, tasks, study sessions, practice with nested attempts and submitted answers, decks, cards with schedules, review history and attributable drafts and offline notes on this browser. Analytics are derived from these records. External files are links. Credentials and tokens are excluded.

Older exercise deletions could leave immutable submissions under missing parents. With trusted account export enabled, the same-origin server lists practice document references including missing parents and reads attempts filtered to the verified owner. The supplemental `allAttempts` includes active and deleted exercises, so do not sum it with nested attempts. Without this capability, the download and UI explicitly warn that deleted-parent history is unverified. Complete historical export therefore requires authorized server reads. Other devices' unsynced drafts cannot be downloaded from this browser.

**Production deletion is off by default.** Both the Settings action and server route are gated. The intended policy removes all user-owned learning and personal data. No learning-history retention exception was added. Direct client deletion of the profile is denied and attempts and reviews remain append-only. A server-only job marker blocks writes during account cleanup. Ownership and verified-content-write requirements still apply.

1. The user confirms permanent deletion and reauthenticates by password or Google popup. The server checks the request header, a verified non-revoked Firebase ID token and an authentication time no more than five minutes old. The verified UID alone selects the workspace.
2. The server records a phase under `accountCleanup/{uid}`, recursively deletes the entire `users/{uid}` tree, then checks the profile and child collections before deleting the Authentication identity. This includes nested history under deleted parents and future collections under the same root.
3. On completion the server removes the marker. The app signs out, clears local note caches, drafts, last lesson, onboarding and course filters and discards in-memory queries. Workbox caches static assets. A browser cannot guarantee clearing offline data on other devices.
4. A lock or data failure leaves the login available for reauthentication and retry. If login deletion fails after cleanup, retry with the same account if it still exists. Repeating traversal is safe for missing documents. If finalization fails or the connection drops after Auth removal, a trusted operator must verify the UID's Auth and Firestore state and remove a remaining marker only after confirming cleanup. A partial result is never presented as success. A pending marker contains a UID in its path. Its lifecycle must be monitored.

## Measurements

- With 20 courses of 100 lessons, 501 tasks, 501 cards, one exercise and 501 attempts, the combined cold courses, analytics and tasks requests returned 3,524 documents in 34 paged queries. Lesson reads were 2,000 compared with the audit fixture's 4,000. The immediate courses and analytics refresh after a note creation returned one document and zero lessons. These counters measure returned snapshots in the page readers. They exclude individual gets, rule evaluation, empty-query charges and network retries. They are not a billing estimate.
- The production entry was 212.17 kB minified and 69.08 kB gzipped. The entry and five script preloads together totaled 554,470 bytes, or 175,559 bytes gzipped individually. The previous entry alone was 1,096,790 bytes and about 338 kB gzipped. The PWA precache was 66 assets totaling 1,997.81 KiB. Route requests, other assets and service worker traffic are separate.
- Pagination removes hard result caps. Full aggregation, filtering and export still use memory proportional to library size. A cold progress summary still reads lesson documents once. The 30-second cache favors nearby page visits. Other devices' edits can require refetching. Large active libraries should be profiled before adding recurring schedules and background work. Future features should keep personal data inside the user's subtree, extend export coverage and include new rules and read-budget tests.

## Verification performed

Local tools included Bun 1.5.0, Node 26.9.0 and OpenJDK 26.0.1. The Docker runtime uses Node 24. CI specifies Node 24 and Java 25. The following commands run from the repository root.

| Command | Observed result |
| --- | --- |
| `bun install --frozen-lockfile --ignore-scripts` | Passed. The final workspace check found no changes. The image also installed from the frozen lock. |
| `npm run typecheck` | Both client and server TypeScript projects passed. |
| `npm run lint` | Passed for app, server, tests, build configuration and Firestore rules. |
| `npm test` | Passed. Three unit cases, the four-state Bookmarks render test and 26 source regression checks. Unit and render files also ran individually. |
| `npm run build` | Passed. Vite emitted non-fatal third-party annotation warnings and generated the production service worker. |
| `npm run test:routes` | Passed. Express served the SPA, a deep link and hashed asset, returned health responses and correct missing-file behavior, rejected unauthenticated API access and returned 503 for disabled deletion. |
| `npm run test:emulators` | Passed. 13 rules tests, six integration tests and nine Chromium workflows. The final browser run took 59.5 seconds. Emulators stopped cleanly. |
| Responsive sweep within Playwright | Passed 39 horizontal-overflow checks. Tested 360, 768 and 1440 pixels wide at 900 pixels high on overview, courses, notes, paths, resources, bookmarks, practice, planner, revision, analytics, settings, help and demo. |
| `docker compose config --quiet` and `docker compose build` | Passed. A disposable container with external networking disabled returned 200 for both health endpoints, the root and a course deep link. |
| `git diff --check` and `git diff --cached --check` | Passed. No changes under `backend/`. |

For a fresh machine, install the browser first with `npx playwright install --with-deps chromium --only-shell`. The Auth and Firestore test servers use loopback ports 9099 and 8089. Tests pin the local demo ID and use disposable accounts. No cloud project is created. Test mode builds a separate `dist-test`. The real Auth client, Firestore SDK, rules, Express handlers and browser UI are exercised. The outbound YouTube Data API and iframe player use test-only fixtures. No production key is needed. Assertions cover authentication, import, curriculum CRUD, playback events, resume, note autosave, resource management, planner, practice history, card review, pagination, downloads, cancellation, invalid password, confirmed deletion and browser cleanup.

Rules tests exercise signed-out, unverified, owner and foreign identities, invalid inputs, nested ownership, immutable history and the server-only lock. Integration tests resume an existing marker for verified and unverified users, check orphan attempts and an extra nested device collection, reject missing authentication and missing request headers and preserve a second user's data. These are emulator results. They do not establish production IAM access or simulate every network interruption.

## Release gates and deployment

1. Review the diff and repeat the commands above in CI. Preserve the current project and the exact named database in `firebase-applet-config.json`. The checked-in `firebase.json` targets local emulator rules. Do **not** deploy it blindly to a default database. An authorized operator must compare the actual deployed rules with this version, preserve any additional protections, publish the reviewed rules to the named database and verify the lock before enabling privileged cleanup.
2. Supply the server-only YouTube key through the host's secret settings if metadata previews are needed. Build with optional public `VITE_SUPPORT_EMAIL`, `VITE_PRIVACY_EMAIL` and `VITE_RETENTION_NOTICE` only after the operator approves real values. No support email or private contact has been supplied. Provide a private channel before broad release. Confirm applicable obligations, backup and log treatment and any third-party retention before publishing a notice. No immediate erasure of backups, logs or third-party data and no legal compliance claim are made.
3. Deploy the reviewed image manually or use `npm run build` followed by `npm start` with environment variables exported. The default Compose service runs on 127.0.0.1 port 3000 with administration disabled. Use same-origin HTTPS for the UI, API and health routes. Never ship test assets or emulator environment variables. Check authorized Auth domains, login, a real playlist preview and real playback in a controlled environment. A healthy readiness response describes configuration only.
4. **Starter Tier blocker.** There is no verified, authorized production runtime identity here for Firebase Auth user lookup and deletion, revocation checks and named-database collection listing, document reads, recursive deletion and cleanup-marker writes. No production IAM denial was tested or inferred. Normal client rules intentionally prohibit deleting immutable history. Keep both administration flags unset if the existing project cannot grant these permissions. Never move an Admin credential into the browser or relax rules to work around missing IAM.
5. A secure path requires the project owner to grant a least-privileged server identity on the existing project using Application Default Credentials, or arrange a trusted operator-controlled service with the same permissions and token checks. Review every storage location, handling of concurrently active devices, already issued tokens after Auth deletion and recovery of abandoned jobs before enabling erasure. For stronger protection against late writes, keep a server-only write barrier until outstanding tokens can no longer be accepted, with a reviewed expiry and cleanup procedure. This would retain a temporary identifier and needs explicit owner review. No such retention period has been selected.
6. Only after permission review, enable `ACCOUNT_EXPORT=enabled` for historical reads. Keep `ACCOUNT_ERASURE` unset until the deletion prerequisites are met. Enabling `ACCOUNT_ERASURE=erase-all` enables both capabilities. Verify destructive behavior only with disposable emulator users. The protected endpoints are `GET /api/v1/account/attempts` and `DELETE /api/v1/account`. To roll back, disable administration first, reconcile pending jobs and restore the previous reviewed image while preserving restrictive rules. An image rollback cannot restore erased records.

## Remaining boundaries

Google sign-in and reauthentication, real YouTube playback and quotas, physical devices, Safari and Firefox, multi-device synchronization, large-scale memory use and hosted CI still need external verification. The browser tests block service workers and exercise responsive geometry, not visual parity on every device. Existing historical access timestamps cannot always distinguish older bulk changes from visits. Old tasks without an explicit generated ID are intentionally left for individual review. No new behavioral tracking was enabled. Measuring seven-day return requires an operator decision about collection and retention.

## Changed files

### Application and types

- `src/app/Offline.tsx`
- `src/app/Settings.tsx`
- `src/app/Workspace.tsx`
- `src/components/layout/Shell.tsx`
- `src/components/player/Learn.tsx`
- `src/components/player/YouTube.tsx`
- `src/components/ui/ActionMenu.tsx`
- `src/features/analytics/Analytics.tsx`
- `src/features/auth/Auth.tsx`
- `src/features/courses/Builder.tsx`
- `src/features/courses/Import.tsx`
- `src/features/courses/List.tsx`
- `src/features/dashboard/Home.tsx`
- `src/features/learning-paths/Paths.tsx`
- `src/features/marketing/DemoWorkspace.tsx`
- `src/features/marketing/Landing.tsx`
- `src/features/marketing/LegalModal.tsx`
- `src/features/notes/Notes.tsx`
- `src/features/planner/Planner.tsx`
- `src/features/planner/Practice.tsx`
- `src/features/resources/Resources.tsx`
- `src/features/revision/Revision.tsx`
- `src/lib/database.ts`
- `src/lib/firebase.ts`
- `src/lib/validation.ts`
- `src/services/api.ts`
- `src/services/firestoreApi.ts`
- `src/types/index.ts`

### Release, configuration and documentation

- `.dockerignore`
- `.env.example`
- `.github/workflows/ci.yml`
- `.gitignore`
- `Dockerfile`
- `README.md`
- `bun.lock`
- `compose.yaml`
- `docs/reliability-report.md`
- `eslint.config.js`
- `firebase.json`
- `package.json`
- `render.yaml`
- `tsconfig.server.json`
- `vite.config.ts`

### Server and rules

- `firestore.rules`
- `server.ts`
- `server/accounts.ts`

### Tests

- `firestore.rules.test.ts`
- `playwright.config.ts`
- `tests/bookmarks.test.tsx`
- `tests/emulated.sh`
- `tests/integration.test.ts`
- `tests/local.ts`
- `tests/routes.test.mjs`
- `tests/run-server.sh`
- `tests/studyos-regression.test.mjs`
- `tests/unit.test.ts`
- `tests/workspace.spec.ts`
- `tests/youtube.mjs`

### Removed obsolete files

- `Dockerfile.frontend`
- `frontend/package-lock.json`
- `nginx.conf`
