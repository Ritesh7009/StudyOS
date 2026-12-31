# Currio 3.1.3 — Beta Stability & Reliability Update

31 December 2026 · Private beta release candidate · No production deployment or rules publication

**CONDITIONALLY READY — SPECIFIC VERIFICATION REQUIRED**

Before rollout, check the head and merge checks on the [release branch](https://github.com/Ritesh7009/StudyOS/commits/fix/currio-3.1.3-beta-hardening/), rehearse the update on staging, and verify the private deletion contact. Keep self-service off unless the separate erasure checklist below passes. The final mobile lab result missed the performance and LCP targets. Check a real phone on the target host before broadening access.

## Baseline and scope

- Independently verified [main at ac18cbd](https://github.com/Ritesh7009/StudyOS/commit/ac18cbd3a4517dcbb98fe74dff6c1f03d829628b). The [main workflow](https://github.com/Ritesh7009/StudyOS/actions/runs/52805196832) passed Static, Firebase, Browser and Docker. This supersedes the earlier 3.1.2 report about failing CI at f1a5c81. Its [original evidence](https://github.com/Ritesh7009/StudyOS/blob/ac18cbd/docs/beta-release-candidate.md) remains in Git.
- Used a clean clone on `fix/currio-3.1.3-beta-hardening`. The older checkout had uncommitted changes to HTML, startup, shared UI, demo, feedback, Firestore and tests plus untracked files. All pre-existing worktrees and patches were left alone. No resets, migrations, production sign-ins, email sends, account operations or personal schedule changes.
- [Runtime candidate 60233b9](https://github.com/Ritesh7009/StudyOS/commit/60233b93c66d1890bd966c78e03a527a2b832c4c) and [Google test 6524c31](https://github.com/Ritesh7009/StudyOS/commit/6524c31). The [branch comparison](https://github.com/Ritesh7009/StudyOS/compare/main...fix/currio-3.1.3-beta-hardening) identifies the final head including this report. Use the immutable SHA recorded by CI when releasing.
- Public [site](https://currio.ai.studio/) and [readiness](https://currio.ai.studio/health/ready) responded. Firebase project, YouTube and feedback reported configured, erasure false. The public entry was index-0BhZm4Et.js versus local baseline index-ClcqxMDi.js. Only 12 of 69 JS/CSS names in the two worker manifests matched. Build settings and toolchains can change hashes. The live revision, actual IAM, credentials and published rules remain unverified.
- Live public checks covered the desktop and phone landing page, sample Python code preview, lesson navigation, playlist organizer and the sign-in redirect to Import Studio. The authenticated checks below used isolated fixtures.
- Active app is the root React/Vite PWA, Express and Firebase. Docker uses the root lockfile and runs as the node user. The older backend/frontend remnants are outside that build. Render has auto-deployment off in the checked-in blueprint. Neither the blueprint nor Compose establishes the actual hosted environment.

## Issue register

| Issue | Severity | Root cause | Fix | Verification | Status |
| --- | --- | --- | --- | --- | --- |
| Erasure readiness could overpromise | P0 | Only the environment flag was checked | Require reviewed rules, service reads and IAM preflight | Disabled route, enabled emulator and Docker | PASS locally, production gate BLOCKED |
| Duplicate or partial erasure | P0 | No exclusive claim and the final lock disappeared while issued tokens could remain valid | Renewable-by-retry lease, bounded recursive cleanup, verify data before Auth removal, TTL guard | Rules, nested orphan, legacy feedback, competing claim, peer and provider tests | PASS on emulators |
| Shared-device deletion | P0 | Global sign-out cleanup followed scoped deletion and some legacy keys lacked ownership checks | Scope cleanup and cache synchronization to the departing identity | Storage, deletion and account-switch tests | PASS |
| Overdue recovery failed or raced | P1 | Date query lacked owner predicate and cached totals were outside retry logic | Query by owner/date on every attempt after reading shared revision | Retry, independent tabs, devices, archived and changed preferences | PASS |
| Stale recovery UI and hidden backlog | P1 | Dashboard opened Today and recovery skipped query invalidation | Deep link, two groups, normal edit controls, refresh | Two browser races and direct navigation | PASS |
| Distant practice weeks appeared first | P1 | Creation time broke ties before course week | Rank eligible weeks before creation date and prefer incomplete work | Quick Study unit tests | PASS |
| Public transfer and crawler metadata | P1 | Express served raw hashed JS/CSS and routed robots.txt to HTML | Gzip negotiation plus plain robots file | Decoded-byte equivalence, Lighthouse | PASS for transfer, mobile target FAIL |
| Provider regression risk | P0 | Maintenance changes could alter retries and consent | Preserve direct delivery, validate references and extend fixtures | Mocked provider, clipboard, retry and privacy tests | PASS |
| Stale release metadata | P2 | Product release 3.1.2 still had 2.2.0 runtime fallbacks | Package version feeds HTML, diagnostics and health | Build, route, Docker | PASS |
| Error and export handling | P1 | Parser errors could log payload fragments and leading spaces could hide CSV operators | Generic errors and raw plus trimmed formula checks | Invalid/oversized JSON, 501-card export | PASS |

## Erasure and manual privacy requests

In the baseline, false means the running flag was not exactly `ACCOUNT_ERASURE=erase-all` if the deployed handler matched main. The repository supplied no default opt-in. The response cannot prove why it was off or whether administrator credentials exist. A false result is the expected safe default.

1. In Settings → Data & Privacy, offer JSON export first. If automated cleanup is off, use the configured private mail link (`VITE_PRIVACY_EMAIL`, public build-time address). Otherwise a verified user can choose Other in Send feedback, explicitly allow contact, and request deletion. When sending is unavailable, contact the beta organizer privately. Do not use public issues, send passwords, or treat opening a draft or provider acceptance as completion.
2. Operator verifies the request through the registered identity before acting, resolves exactly one UID in the configured project, and records only necessary case metadata. Use a reviewed, authorized cleanup procedure with the same lock, recursive verification, Auth-last order and stale-token protection. Confirm completion privately. Escalate to the project administrator if permissions are missing. Address email, Resend, browser copies on other devices and backup retention separately. No automated inbox or new feedback database was added.
3. Automatic deletion requires confirmation, fresh password or Google reauthentication, refreshed token, matching identity and server verification including revocation and an auth time from zero to 300 seconds old. The server derives the target solely from the token. Progress and errors use the existing accessible dialog. Duplicate client submission is guarded synchronously.
4. A transaction claims `accountCleanup/{uid}` for five minutes. A concurrent claimant gets 409. All client workspace writes are denied while the marker exists, including profile recreation. The lease controls who can retry, never when client writes resume. The Admin SDK recursively traverses `users/{uid}` including orphan subcollections in bounded BulkWriter batches with 100 initial and 400 maximum operations per second. It verifies the root and subcollections before removing Auth. No application Storage object uploads or separate owner object paths were found. Revisit this gate before adding any.
5. This includes profile/preferences, paths and milestones, courses/modules/lessons, progress and understanding, resources, notes, bookmarks, practice and attempts including drafts, decks/cards/card_reviews, mistakes, tasks, routines, sessions and legacy feedback. No ordinary learner data schema migration. Firestore memory caches are process-scoped. Success removes this UID's browser records on the current device, signs out and returns to the landing page.
6. On data failure leave Auth intact. Reauthenticate and retry from Settings. After a worker crash wait for the lease to expire. Retry traverses remaining documents from the root. A login-phase failure requires checking Auth before retry. If Auth is already absent, an operator must verify the empty subtree and finalize the guard. A finalization failure keeps the blocking marker and logs a sanitized reference for operator reconciliation. Never remove a lock just to resume writes.
7. Success replaces the job atomically with `accountErased/{uid}` and `expiresAt` two hours ahead. This minimal server-only marker blocks old tokens. Configure TTL on the accountErased collection group. Without TTL, markers remain until reviewed removal. Never recycle a UID. No change to the original project's identifiers, auth providers or credential values.

### Separate production erasure gate

- Keep `ACCOUNT_ERASURE` and `ACCOUNT_RULES_REVIEWED` unset during ordinary deployment. Review the deployed rules diff against `firestore.rules` in the named database from `firebase.production.json`. The root firebase.json is for emulators. Follow [routine and rules instructions](routine-access.md) only with explicit owner approval. Both cleanup collections must remain server-only. New rules add a guard lookup for writes. No new composite index file or backfill is required by the emulator. Check owner/date equality queries on staging before release.
- Supply server-only Application Default Credentials through the runtime identity. Enable Firestore, Firebase Authentication and Cloud Resource Manager permission testing. Grant only required rights in the intended project. The preflight checks `firebaseauth.users.get`, `firebaseauth.users.delete`, `datastore.databases.get` and `datastore.entities.{get,list,create,update,delete}`. See [Auth permissions](https://docs.cloud.google.com/iam/docs/roles-permissions/firebaseauth), [Firestore IAM](https://docs.cloud.google.com/firestore/native/docs/security/iam) and [project permission checks](https://docs.cloud.google.com/resource-manager/reference/rest/v1/projects/testIamPermissions). Conditional or narrower grants can fail this conservative project-level check. Do not expand credentials just to turn the indicator green.
- Validate locks, TTL, lost-response recovery and both providers on a separately authorized staging project first. Only after reviewing published rules set `ACCOUNT_RULES_REVIEWED=3.1.3` and explicitly opt in with `ACCOUNT_ERASURE=erase-all`. It is an operator attestation, not an automatic rules comparison. The non-destructive probe reads an unassigned UID and marker, checks permissions, fails closed on errors or timeout, caches readiness for 60 seconds and repeats before cleanup. A passing probe cannot guarantee a future write. `ACCOUNT_EXPORT=enabled` remains optional for orphan attempt export. No production rule or TTL changes were made.

## Scheduling and data reliability

The dashboard opens `/planner?filter=overdue`. Untimed tasks are separate from fixed-time and routine entries. Each retains the edit action, and the filter persists across reload until the user changes views. Recovery requires confirmation. Scheduled work has a date. Upcoming work is later today or on a future date. Missed denotes an elapsed timed slot today, overdue means incomplete on an earlier study date, completed means done, and unscheduled means no assigned date. Remaining workload counts open work. Available capacity deducts occupied study minutes including completed slots and revision. Personal, career, cancelled and open archived work are excluded. A routine allocation uses its parent minutes once.

- Recovery reads the existing user profile in a transaction before reading the source task and querying the server by owner and date in pages of 250. The web SDK query itself is outside the transaction read set. Participating writers update the same profile timestamp atomically with task changes. Firestore retries a stale profile read, repeating the workload query. There is no stored total to initialize or reconcile. Linked course reads detect archiving. Both auto-distribution and single-date recovery check capacity. Backlog clears the date only.
- Task creation, edits, completion, reopening, cancellation, deletion, manual moves, bulk changes, routine creation, archive transfer, recovery and plan application use the shared revision. Extra cost is a profile write per participating batch or transaction, plus fresh day and relevant course reads on recovery. The pre-existing profile timestamp remains compatible. Other profile edits may trigger conservative retries. Require clients to reload after rollout. Old clients, privileged imports and direct writes that bypass the revision are outside the guarantee. Manual planning remains user-controlled.
- A missing profile, failed workload query, invalid usage, stale source, changed date, inactive weekday or insufficient time cannot turn into an automatic move. Each task commits independently. A failed item does not spend minutes, and the UI refreshes workload and summarizes partial results. The legacy recovery entry uses bounded groups of 100. No unattended recovery or removal of overdue tasks.
- Quick Study continues to prioritize due work and exact lesson matches. Numbered weeks now break comparable ties before creation time. A completed last lesson gives way to pending work. Existing strict, prerequisite-aware and parallel generator modes remain. No new course prerequisite graph was introduced into Quick Study.
- The SDK uses memory caching. List helpers page at 500, share owner-keyed read promises for 30 seconds and evict rejected loads. Analytics still aggregates complete history. The synthetic large course test read 3,524 documents including 2,000 lessons in 34 queries across cold courses, analytics and tasks. No new polling or realtime listeners. Larger-history aggregation and server-side reporting are deferred. Account changes clear query, study and import state. Late results, offline note synchronization and export warnings are guarded against crossing accounts.

## Feedback, privacy and security

The owner previously confirmed delivery. No real email was sent during this pass. Keep `RESEND_API_KEY`, `FEEDBACK_FROM_EMAIL`, `FEEDBACK_TO_EMAIL` and `FEEDBACK_ENABLED` unchanged and server-only. Readiness indicates local configuration. HTTP success means provider acceptance, not inbox delivery. The server uses verified identity, stable per-user submission keys, escaped content, header validation and process-local rate limits. Reply-To and diagnostics remain optional. A retry must reuse the original payload and identifier. No feedback history, draft store, inbox, public board or new provider integration was added. Legacy data remains exportable and erasable.

Tests cover provider acceptance, invalid credentials, sender and testing recipient restrictions, validation, 429, timeout, transient failure, malformed success, duplicate and concurrent submissions, retry, contact consent, diagnostic filtering, clipboard fallback and preserved form text. The duplicate guarantee relies on the provider's idempotency window. Cross-instance rate limiting remains deferred.

The write middleware checks the existing custom header and rejects mismatched origins and cross-site fetches. Preserve the public Host and forwarded protocol at the trusted proxy. The parser caps JSON at 256 KB. Feedback has its own tighter checks. API responses use no-store and Workbox NetworkOnly. The URL allowlists, Markdown sanitation before highlighting and CSV escaping remain in place. Authenticated API data never enters the compressed asset map.

The production artifact inventory contained only built HTML, JS, CSS, fonts, app images, icons, robots and manifest files. No AI Studio attachments, fixture files, private reports, environment files or source maps were observed. Pattern checks for Resend settings, private key headers, provider tokens and credential references found no hits. The public Firebase client configuration was intentionally retained. These checks cannot certify every possible secret format. No repository dependencies or active artwork were removed.

## Performance and accessibility

Local Express production builds, same machine, Node 24.24.0, Bun 1.5.0, Chrome headless and Lighthouse 13.9.1. Three independent runs per build and form factor on the local root, desktop preset and default simulated mobile. Scores below use medians. Lab results depend on the host, startup curtain, network and external Google resources. No field INP measurements.

| Build and device | Performance runs → median | Accessibility | Best practices | SEO | LCP | CLS | Blocking time | Transfer |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Baseline desktop | 91, 86, 90 → 90 | 96 | 100 | 92 | 1.63 s | 0.052 | 97 ms | 1,339,994 B |
| 3.1.3 desktop | 99, 99, 99 → 99 | 96 | 100 | 100 | 0.97 s | 0 | 8 ms | 444,821 B |
| Baseline mobile | 36, 37, 62 → 37 | 96 | 100 | 92 | 10.23 s | 0.001 | 1,128 ms | 1,403,183 B |
| 3.1.3 mobile | 91, 71, 63 → 71 | 96 | 100 | 100 | 5.53 s | 0.001 | 202 ms | 510,621 B |

An intermediate build measured 98 desktop and 91 mobile with mobile LCP 2.78 s. The final mobile traces varied between the curtain and hero copy as the largest element. The two slower traces also loaded Google's iframe script. This is a correlation. Preserve the approved animation and Firebase configuration. Recheck on physical devices and the hosted proxy. Lighthouse flagged contrast on the scroll-reveal words during transition. No visual redesign or contrast override was applied.

| Local artifact | ac18cbd | 60233b9 |
| --- | ---: | ---: |
| Files | 97 | 98 |
| dist bytes | 4,232,733 | 4,236,466 |
| JavaScript bytes | 3,007,721 | 3,011,376 |
| CSS bytes | 221,282 | 221,282 |
| Fonts bytes | 160,636 | 160,636 |
| Workbox precache | 90 entries, 3,398.62 KiB | 90 entries, 3,402.25 KiB |
| Seven initial linked JS/CSS files, raw | 961,002 B | 961,666 B |
| Same files via local Express, gzip-capable client, excluding headers | 961,002 B | about 290,498 B |

Raw artifacts grew slightly. Gzip negotiation and a bounded in-memory map for known build outputs reduce wire bytes. An upstream proxy may already compress production. Analytics, timer and Quick Study no longer import the Planner runtime for a date helper. Charts, Markdown/highlighting, Notes, import, planner, revision, settings and the public experiences keep route boundaries. Preserve full shell JS precaching to support offline lazy navigation and the existing route invariant. Runtime caching remains for images and fonts.

The Playwright sweep checks 17 routes in both themes at 320, 360, 375, 390, 430, 768, 1024, 1280, 1366, 1440 and 1920 CSS pixels. It checks page width, loading, headings and alerts. Additional coverage includes modal Escape, focus return, keyboard selection, reduced motion, mobile drafts, sample switching, pause/resume, tablet organizer layout, preview links and onboarding. An overflow pass does not certify every hit target, focus indicator, contrast state, long title, toast, island or mobile safe area. Physical touch devices, screen readers and full manual contrast inspection remain NOT TESTED.

A separate loopback worker test served the old shell, waited for startup, seeded and checked a synthetic local draft, updated to the new worker, reloaded the HTML version and opened a lazy demo lesson. The draft survived. An initial fixture had seeded the draft before a signed-out baseline reload, which cleared it before the upgrade. The installed-app test also verified offline editing, reconnection, synchronization, worker update, absence of API URLs in caches and a different learner signing in.

## Verification record

| Check | Baseline | Candidate | Status |
| --- | --- | --- | --- |
| Frozen Bun install, TypeScript, lint, explicit rules lint | Clean | Clean | PASS |
| Unit tests | 62 | 65 | PASS |
| Regression tests | 34 | 34 | PASS |
| Production build and route verification | 1 route test | 1 expanded route test | PASS |
| Firestore rules | 21 | 22 | PASS |
| Auth and Firestore integration | 17 | 20 | PASS |
| Chromium default | 34 passed, 1 skipped | 37 passed, 1 skipped | PASS with documented exception |
| Google popup opt-in | Skipped by default | 3 passed separately including deletion | PASS on emulator |
| Docker Compose build, wait and both health endpoints | Main CI passed | Local and candidate CI passed | PASS |
| [Candidate Actions at 60233b9](https://github.com/Ritesh7009/StudyOS/actions/runs/52899636281) | All four main jobs passed | Static, Firebase, Browser and Docker passed | PASS |
| Production erasure, real Google OAuth, external YouTube playback, actual expired production token, real email | No production writes | Deliberately not exercised here | NOT TESTED |
| Hosted IAM, TTL and rules review | Unknown | Requires operator access and explicit authorization | BLOCKED |

Firebase, browser and Docker baseline counts refer to main CI and the previous release record. The new Google test and report follow the runtime commit. Use the [current workflow runs](https://github.com/Ritesh7009/StudyOS/actions/workflows/ci.yml?query=branch%3Afix%2Fcurrio-3.1.3-beta-hardening) for the exact branch tip. The GitHub workflow does not publish rules or deploy.

Reproduction from the repository root with Node 24, Bun 1.5.0, Chromium and Java 25+ (local emulator used JDK 26) follows.

```sh
bun install --frozen-lockfile --ignore-scripts
npm run typecheck
npm run lint
npx eslint firestore.rules
npm test
npm run build
npm run test:routes
npm run test:emulators
docker compose config --quiet
docker compose build
docker compose up -d --wait
curl --fail http://127.0.0.1:3000/health/live
curl --fail http://127.0.0.1:3000/health/ready
docker compose down
```

Use a clean, isolated Compose project with integrations unset for health verification. The emulator command builds dist-test, starts demo-currio Auth and Firestore, then runs rules, integration and Playwright with the repository configuration. Retain the local host guards. For the extra Google checks set `TEST_GAPI=1` on the emulator command with access to the existing Google helper script. Default CI blocks external scripts. The opt-in run used only synthetic provider identities, tested first setup, persistence across reload and Google popup reauthentication through account erasure. On authorized staging repeat with a disposable provider account, verify popup cancellation, skip or complete setup, reopen in a new session and verify the setup dialog stays closed. Never test erasure on personal accounts.

- Coverage includes email signup and restoration, emulator email verification, password reset, reused action rejection, wrong password, recent-login boundaries, protected redirects, logout and switching. The real expired-token exchange remains a staging check.
- The learning suite exercises course construction and organization, example single-video and playlist handling, duplicates, progress, checkpoints, player events, resume, notes and autosave, bookmarks, Library, practice and mobile code drafts, mistakes, cards, review and timers. YouTube metadata and playback use fixtures. The provider tests stub Resend. These are behavioral checks on isolated data.
- Planner coverage includes partial failures, retries, simultaneous independent sessions and same-context tabs, inactive days, changed preferences, India study dates and simulated rollover. Failed workload reads are injected. Offline editing was tested separately. No physical overnight soak was performed.
- A separate release-browser test paused the landing preview for longer than its rotation interval, resumed it and verified the tab changed. It checked the organizer header and page width across all nine requested widths including 1024 px.
- Regression assertions that named the old unscoped logout call and unsafe recovery batch now check the scoped and transactional paths. Behavioral tests verify peer storage survival, capacity and actual UI refresh. Existing skips were retained. Rollup's existing Zod annotation warnings were non-fatal.

## Changed areas and deferred work

- `server/accounts.ts`, `server.ts`, `firestore.rules`, Settings, main, Shell, Offline, storage and API services cover readiness, identity, cleanup and stale result isolation. No new user collections or changes to existing document payload requirements.
- `firestoreApi.ts`, `recovery.ts`, Planner, dashboard TodayTimeline, QuickStudy and its helper cover contention, workload, navigation and ranking. Revision protects exported CSV cells. Timer, Analytics and Home avoid Planner runtime imports where only dates or types are needed.
- `package.json` is the single release source. Vite emits application-version metadata. Express and both feedback layers consume that version. Optional runtime `BUILD_SHA` accepts 7–40 hexadecimal characters. Missing metadata is safe. Existing metadata.json has no version field. The lockfile and dependency set are unchanged.
- `server/staticAssets.ts` isolates compression, `public/robots.txt` fixes the crawler response, Compose and the environment template document optional runtime settings. The changes to tests cover rules, integration, browser, privacy, provider, routes and recovery. Keep the existing attribution, artwork, security and migration materials.
- Large-file review, baseline → candidate lines. Firestore service 3,939 → 3,984, Planner 1,420 → 1,451, Express entry 705 → 724, workspace browser suite 1,408 → 1,510. DEFERRED broader domain splits and UI reorganization. Shared transaction logic, cache invalidation and fixtures make a large move risky before beta. No verified disposable production artwork was found.

## Deployment, smoke checks and rollback

1. Review the comparison and all four checks on the exact proposed SHA. Obtain explicit approval before merging, deploying or publishing any rule. Preserve the current container digest, rules version and environment configuration for rollback. Build the root Dockerfile from the reviewed SHA, using the same public build arguments and existing runtime secrets. Never put service account material or Resend values into Vite or image layers.
2. Stage the container with erasure off. Verify HTTPS, proxy forwarding, same-origin feedback status for a verified staging user, public health, diagnostic version and optional build ID. Confirm the privacy request channel works. Check cache headers, updated shell, offline notes and reconnection. Keep the separate rules and erasure gate above closed pending review.
3. After approval, roll out the immutable image. Check landing, subject switching, sample organizer, sign-in redirect, returning dashboard and session restoration. On a disposable authorized account check import, note save/reload, an overdue link, recovery capacity, a due card, JSON and CSV downloads, sign-out and account isolation. Verify feedback status without submitting. Do not send a live email or delete a production account as a smoke test.
4. If stale assets, denied writes, unexpected data changes or auth regressions appear, stop rollout, keep erasure disabled, retain locks and reconcile active jobs. Restore the prior known-good image and compatible environment. Verify both health routes, reload through the worker update path and repeat read-only smoke checks. Do not clear browser drafts, reset Firestore, restore old user snapshots or roll back rules that protect active locks or live tokens. Review any rules rollback independently with the operator. Restoring an image cannot undo completed erasure.
