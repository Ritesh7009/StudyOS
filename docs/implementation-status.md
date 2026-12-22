# Implementation status

## Phase 1
Built normalized PostgreSQL baseline, authentication, themes, responsive shell and disposable demo accounts. Alembic upgrade and check clean on PostgreSQL 18. One auth integration test and strict TypeScript passed. Session tokens stay in memory with rotating HttpOnly refresh cookies. Shell destinations follow in phases 2–5.

## Phase 2
Course, module and lesson CRUD, filters, versioned transactional reorder, drag handles and keyboard/buttons, bulk movement/deletion, undo and redo of ordering, JSON exchange. Three tests passed after fixing an aggregate query. TypeScript passed. Undo history is local to the builder and does not restore deleted content.

## Phase 3
YouTube Data API preview, 50-item pagination, manual mode, import receipts and IFrame component implemented. Six tests pass including mocked pagination, private entries, duplicates, quota denial and atomic rollback. TypeScript passed. No live video or API key tested.

## Phase 4
Checkpoint and completion APIs, learner outline and focus mode, timestamp Markdown authoring and seeking, notes and bookmarks. Seven tests passed including persistent progress and note isolation. TypeScript clean. Browser results appear under Phase 6.

## Phase 5
Implemented paths, resource collections and lesson links, planner with editable deterministic schedules, practice and attempt records, sessions and analytics, global search, settings, and isolated Python demo. Eight backend tests and production frontend build passed. Fixed font import to use the installed Geist CSS entry. Prerequisite text is advisory. Path sequence defines scheduling order.

## Phase 6 and final implementation report

**Release status** — Working local application with a tested core. Production rollout remains pending. No cloud resources were provisioned and no account credentials or API keys are bundled.

### Delivered

- The React SPA and FastAPI service run under Docker Compose, with Nginx SPA routing, PostgreSQL persistence and an Alembic baseline. See the [architecture and installation guide](../README.md).
- Account registration, login, logout, refresh, profile and password changes, personal export, deletion, disposable Python demo and authenticated workspaces are implemented. Refresh credentials rotate in HttpOnly cookies. The backend checks live session and ownership, validates origins and a custom request header on writes, and applies process-local authentication limits.
- The course lifecycle covers creation, settings, archive, duplicate, deletion, filters, ordered modules and lessons, bulk actions, playback, notes, bookmarks and progress. Shared JSON carries lesson sources and attached resource references. Personal exports are separate.
- The YouTube adapter uses HTTPX with bounded retries, metadata batching, preview selection, import receipts and manual fallback. An in-process job clears expired sessions and demo users, refreshes a bounded batch of video metadata and clears stale metadata. The frontend uses the official iframe with checkpoints and separate completion.
- Paths, resource collections, practice records, editable scheduling, study timer, manually recorded sessions, activity charts, search, keyboard actions and an installable shell with selected offline notes are available.
- The code includes Dockerfiles, Compose, Render configuration, GitHub Actions, environment examples, tests and actual application screenshots. The app has no paid AI dependencies.

### Verification on this workstation

| Check | Outcome |
| --- | --- |
| PostgreSQL 18 Alembic upgrade and schema comparison | Passed, no outstanding generated operations |
| PostgreSQL integration suite | 13 passed. Auth, ownership, course lifecycle, conflict rejection, JSON exchange, metadata cleanup, playback records, notes, resources, planner, practice, sessions and search |
| YouTube fixtures within the above suite | URL parsing, paginated 52-entry list with 50 unique available videos, duplicate and missing items, denied upstream access, rollback and idempotent replay passed |
| Strict TypeScript and production Vite/PWA build | Passed. Informational Rollup warnings about comments in Zod |
| Playwright with isolated PostgreSQL fixture service | 4 passed. Registration, creation, controlled import, keyboard drag, reordering, cross-module movement, simulated playback, time seeking, timer, completion, reload, reauthentication, cross-account denial, path creation, offline sync, navigation, loading and error handling |
| Responsive checks | Chrome at 360, 390, 768, 1024, 1440 and 1920 CSS pixels. Document width checked on sign-in, every main navigation route, builder, course preview and lesson. This does not establish full WCAG conformance |
| Docker | Compose configuration validated. Both images built. PostgreSQL 17, API and Nginx started. Smoke test passed twice, including final build. Liveness, readiness, manifest and OpenAPI returned HTTP 200. Mobile offline reload, note edit, online sync and sign-out cleanup passed |
| Source review | Strict unused TypeScript checks, Ruff import and undefined symbol checks, ignored local credentials, and common secret pattern scan. No hardcoded production credentials found |

### Limitations and further work

1. Automatic playlist and video metadata need a real server-side YouTube key. Live Data API responses, actual playback, ads, embed denials and metadata refresh against Google have not been verified. No API compliance certification is implied. A public operator must review retention, consent, terms and how the app presents source attribution.
2. The planner uses path and curriculum order for dependencies. Free-text prerequisites and milestones remain advisory. Repeated schedule generation does not deduplicate existing lesson allocations. Edits can exceed daily capacity. Practice responses are free-form, including multiple choice. There is no automated grading or code runner.
3. The course list paginates. Some secondary views read only the first 100–500 records and course selectors use 200 active courses. Large libraries need full pagination and server-side path aggregation. Resource bulk edits are individual requests. Sequential playlist imports can target one course. A single preview handles one playlist.
4. Outline history is in-memory and resets when membership changes. Undo does not restore deletions. The builder uses explicit forms for property changes and immediate saves for reorders. Some edits use inline controls instead of context menus. The study timer must be stopped before leaving the lesson workspace. The personal summary is stored as a named Markdown note.
5. Offline notes are opt-in plaintext device copies, with revision checks and draft export on conflicts. No encryption or automatic three-way merge. Session expiration, clearing site data or logout can remove local drafts. The PWA was checked in Chrome only. Other browser engines, assistive technologies and physical devices still need QA.
6. The GitHub Actions workflow, Render Blueprint and Neon connection have not run on their respective hosted services. The backend assumes a single worker for rate limits and periodic maintenance. Configure shared enforcement, proxy trust, backups, retention monitoring and independent security testing before production. There is no email verification, password recovery or public-service abuse management.

### Startup, configuration and next checks

The running local app is at http://localhost:5173. To restart, run `docker compose up -d --build --wait` in the project directory. Root Compose configuration uses `POSTGRES_PASSWORD`, `JWT_SECRET_KEY` and optionally `YOUTUBE_API_KEY`. Native API runs require `DATABASE_URL` and `JWT_SECRET_KEY`. The [README](../README.md) explains clean setup, migrations, test databases, secure production cookies, CORS, Neon and deployment. Next verify a public playlist and a real embedded video on a controlled HTTPS origin, then address large-list limits, privacy and operational readiness.
