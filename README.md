# StudyOS

**Turn scattered content into structured learning.**

StudyOS is a personal learning workspace. Build an ordered curriculum from YouTube, text, assignments and external links. Resume a lesson, take timestamped notes, plan the next week and track time you actually studied. The core runs on PostgreSQL and needs no AI service.

[Implementation status](docs/implementation-status.md) · [Build plan](docs/implementation-plan.md) · [Artwork provenance](docs/artwork.md)

![StudyOS sign-in screen](docs/sign-in.png)

## Start locally

The simplest option is Docker Compose. The root `.env` is local and ignored by Git. On a fresh checkout, create it once. Keep an existing file so the database password stays consistent.

```bash
cd ~/StudyOS
if [ ! -f .env ]; then
  umask 077
  printf 'JWT_SECRET_KEY=%s\nPOSTGRES_PASSWORD=%s\nYOUTUBE_API_KEY=\n' \
    "$(openssl rand -hex 48)" "$(openssl rand -hex 24)" > .env
fi
docker compose up -d --build --wait
```

Open [StudyOS](http://localhost:5173). Use **Create account** to save your own work, or **Explore demo workspace** for the optional Python Backend Engineering path. Each demo gets a separate database user, 13 empty courses and no invented progress or video metadata. Signing out deletes the demo. The maintenance task removes abandoned demos after a day.

The database stays in a Docker volume across restarts. Use `docker compose stop` to stop services. The frontend publishes only the local loopback port. Nginx forwards API requests and supports direct SPA links. Use [OpenAPI](http://localhost:5173/docs), [liveness](http://localhost:5173/health/live) and [database readiness](http://localhost:5173/health/ready) to check the installation.

![Demo overview with no recorded learning activity](docs/overview.png)

## How to use it

- Create a course and add modules. Use the handles, arrow buttons or checkboxes to move lessons. With a handle focused, Space starts a drag, arrow keys move and Space drops. Undo and redo cover ordering within the current builder session.
- Choose **Import playlist** to review a public playlist, or **Videos** to paste multiple links. Select the destination and confirm the import. Repeat for additional playlists. Manual mode takes one URL, title, optional creator and duration at a time.
- Preview a course, then start learning. Notes support Markdown, checklists, tags, multiple notes per lesson, pins and export. A timestamp becomes a seek link. Focus mode hides the outline and study tabs. Completion counts required lessons only. Playback position and completion are separate.
- In Settings, choose preferred days, available minutes and optional end-of-video behavior. The planner follows course and path order, skips completed lessons and splits extended lessons around existing tasks. Review or adjust dates and durations before saving.
- Add unassigned resources, organize collections, attach links to lessons, record practice answers and bookmark difficult lessons. The study timer requires an explicit stop and save. Analytics also accepts manual session records and distinguishes estimates and planned minutes.
- Use Ctrl or Cmd + K for search and actions. Use Escape to dismiss a dialog. Enable offline access for individual notes only on a trusted device.
- Course settings export version 1 JSON with ordered modules, external references and linked resource URLs. This excludes private notes and progress. Check URLs and descriptions for private content before sharing. Settings has a separate account-wide personal export. Only the course JSON format supports reimport.

![Course builder with synthetic test fixture titles](docs/builder.png)

![Python path in a separate demo workspace](docs/path.png)

## Architecture

```mermaid
flowchart LR
  Browser[React SPA and offline shell] --> Web[Nginx or Vite proxy]
  Web --> API[FastAPI /api/v1]
  API --> DB[(PostgreSQL)]
  API -->|metadata only| YT[YouTube Data API v3]
  Browser -->|official iframe| Player[YouTube player]
  Browser -->|selected notes only| Cache[Device note cache]
```

React, strict TypeScript, Vite, Tailwind, source-owned shadcn-style components with Radix primitives, Motion, Lucide, dnd-kit, React Router, TanStack Query, Zustand, React Hook Form, Zod and Recharts make up the client. The backend uses Python, FastAPI, Pydantic, SQLAlchemy async sessions, asyncpg, Alembic, HTTPX, PyJWT and Argon2. The repository includes both dependency lockfiles. No AI SDK or hosted authentication provider is required.

- `backend/app/api/v1/routers` handles HTTP. The services, ownership repository, schemas and YouTube integration contain domain logic. Database work commits at the request boundary. Bulk outline edits validate complete membership under a course lock and version check. Deferrable uniqueness constraints protect ordering.
- `frontend/src/app` handles routes and overlays. Feature modules own the views. The data service keeps bearer credentials in memory. Code-split pages load the builder, player, Markdown editor and charts separately.
- The service worker precaches app assets only. Selected notes and pending drafts are stored as plaintext on this browser profile. The client compares the last known server revision during sync and offers draft export on conflict. Signing out clears local copies. Export conflicting drafts before sign-out. YouTube media is never cached or offered offline.

## Local development without containers

Use Python 3.11, uv, Node 24, npm and PostgreSQL 17 or 18. Create databases using a PostgreSQL role with database creation privileges. Substitute credentials or a local authenticated socket appropriate to your system.

```bash
createdb studyos
createdb studyos_test
cd backend
uv sync --frozen --python 3.11
cp -n .env.example .env
# Set DATABASE_URL and JWT_SECRET_KEY in backend/.env before continuing
.venv/bin/alembic upgrade head
.venv/bin/alembic check
.venv/bin/uvicorn app.main:app --reload --port 8000
```

For local TCP access, the database URL has the form `postgresql+asyncpg://USER:PASSWORD@localhost:5432/studyos`. URL-encode credentials. Generate the signing secret with `openssl rand -hex 48`. Use another terminal in `frontend` and run `npm ci && npm run dev`. Stop Compose before using the same frontend port. Vite proxies the API by default. The development server exposes FastAPI documentation on port 8000.

The backend container runs migrations before Uvicorn starts. For manual migrations use `docker compose exec backend alembic upgrade head`. Review autogenerated revisions and back up existing data before schema changes. Run only one migration job during multi-instance deployments.

### Configuration

| Variable | Where and purpose |
| --- | --- |
| POSTGRES_PASSWORD | Root Compose environment. Use a random hex password for the local database. |
| DATABASE_URL | Backend only. PostgreSQL URL. Compose constructs it automatically. |
| JWT_SECRET_KEY | Backend only. At least 32 characters, randomly generated per deployment. |
| APP_ENV | Set to `production` on HTTPS deployments for Secure refresh cookies. |
| ACCESS_TOKEN_EXPIRE_MINUTES | Defaults to 15. |
| REFRESH_TOKEN_EXPIRE_DAYS | Defaults to 7. |
| YOUTUBE_API_KEY | Optional backend key for automatic video and playlist metadata. |
| FRONTEND_URL, CORS_ORIGINS | Exact browser origin and comma-separated additional allowed origins. No trailing slash. |
| LOG_LEVEL | Defaults to INFO. Set Uvicorn log level explicitly when overriding the server command. |
| VITE_API_BASE_URL | Optional frontend build variable. Default `/api/v1`. The frontend example points directly at the local API. |
| API_UPSTREAM | Nginx backend origin without a trailing slash. Compose defaults to the backend service. |

## YouTube setup and limits

Enable YouTube Data API v3 in an existing Google Cloud project, create a server key and restrict it to this API. Add it as `YOUTUBE_API_KEY` in the root Compose environment or the native backend environment. Recreate the backend with `docker compose up -d backend` and reload the browser. Never put the key in Vite variables.

The importer uses [playlistItems.list](https://developers.google.com/youtube/v3/docs/playlistItems/list), follows page tokens and requests video details in groups of 50. The preview distinguishes unavailable entries, duplicate references and embedding restrictions. Requests have timeouts, bounded retry for transient failures, a 100-page playlist safety limit and a 100-URL video batch limit. A repeated import with the same request key returns the original receipt. A new preview can intentionally add a duplicate.

The [IFrame API](https://developers.google.com/youtube/iframe_api_reference) provides playback, seeking and state changes. The app retains standard controls and offers an external YouTube link. It does not download media, fetch transcripts, bypass ads or award views. Third-party embeds can transmit information to Google. Review [YouTube developer policies](https://developers.google.com/youtube/terms/developer-policies), [YouTube terms](https://www.youtube.com/t/terms) and [Google privacy](https://policies.google.com/privacy) before launch.

Maintenance runs at startup and every six hours while the API process runs. It attempts a bounded refresh of 50 referenced metadata records older than 21 days per pass, and clears fetched metadata at 29 days. User-entered links and labels remain. A continuously running service or independently scheduled cleanup is necessary for retention deadlines. Large libraries, sleeping hosts and quota failures need monitoring. Complete an operator-specific privacy, consent and API policy review before public use.

## Tests and verification

Use a dedicated database ending in `_test`. The test suite inserts records. Stop any separate Uvicorn process using port 8000. The browser fixture uses ports 8000 and 5174. Configure your backend secret as above.

```bash
export TEST_DATABASE_URL='postgresql+asyncpg://USER:PASSWORD@localhost:5432/studyos_test'
(cd backend && ./check.sh)
(cd frontend && npm ci && npm run typecheck && npm run build)
(cd frontend && npm test)
```

Playwright uses local Google Chrome. For the CI Chromium build run `npx playwright install chromium` in the frontend and use `CI=true npm test`. Browser tests capture actual screenshots in `docs`. The Python fixture server replaces only the YouTube request adapter and uses real PostgreSQL and authentication. Playwright separately simulates the iframe. Neither verifies live Google responses or video playback.

With Compose running and frontend dependencies installed, run `cd frontend && npm run smoke` for the production PWA and API smoke test. It creates and deletes a disposable demo workspace on localhost. See [verification and gaps](docs/implementation-status.md).

## Deployment and security

The repository includes a [Render Blueprint](https://render.com/docs/blueprint-spec) and a Compose configuration. No external deployment is required for local use. Review pricing before creating cloud resources.

1. For [Neon](https://neon.com/docs/connect/connect-from-any-app), use a dedicated database and role. Copy the direct connection URL into the backend secret store. Use the asyncpg format with `?ssl=require` and no libpq-only connection parameters. Verify certificate requirements with your host. Use a direct endpoint for Alembic.
2. Configure the API service from `render.yaml`. Set the database URL, exact HTTPS frontend URL, explicit CORS origins and optional YouTube key. Render generates the JWT secret. Confirm readiness and the migration result.
3. Set the web service's `API_UPSTREAM` to the HTTPS API origin. Nginx serves the SPA and forwards API requests under the same browser origin. Verify refresh, logout, deep links, service worker registration and live embeds on the resulting domain.
4. For a direct API connection, use same-site HTTPS subdomains, configure `VITE_API_BASE_URL` at build time, and allow only the web origin with credentials. Unrelated sites can block SameSite=Lax cookies. Prefer the included proxy. Never enable wildcard credentialed CORS.

Passwords use Argon2. Refresh cookies are HttpOnly and rotate on use. The database stores only token digests. Access JWTs also require a live session. Writes require the custom `X-StudyOS: 1` header and reject untrusted browser origins. Set that header and a bearer token for applicable API clients. Ownership is derived from the authenticated session. Markdown rendering disables raw HTML. Practice code is never executed. Shared exports intentionally omit session and authentication material.

The in-process rate limiter is suitable for a single worker. Configure trusted proxy addresses carefully and shared edge limits for public multi-replica use. Secure database backups, exercise restore procedures, monitor cleanup and upstream failures, and provide a public privacy notice before opening registration. A formal security review and full WCAG audit remain open.

## Roadmap

Priorities are live YouTube acceptance on the production origin, expanded assistive technology and device testing, scalable library pagination, stronger offline conflict handling, structured prerequisite rules and richer practice grading. Optional AI adapters can later consume explicitly selected user-authored material through the services layer without changing the core learning workflow.
