# Currio

[Currio](https://currio.ai.studio/) is a personal learning workspace operated by Ritesh Kumar Choubey, an independent developer in India. It turns YouTube playlists, individual videos, articles, and notes into structured courses with active recall, practice tracking, mistake logging, and study planning.

## Architecture

- **Frontend**: React 19, TypeScript, Vite 7, Tailwind CSS v4, Motion, Radix primitives (`tabs`, `switch`, `checkbox`, `dialog`, `slot`), TanStack Query, Zustand, and Workbox PWA.
- **Navigation**: Five primary destinations — **Home** (`/`), **Learn** (`/courses`, `/paths`), **Library** (`/library`, `/notes`, `/resources`, `/bookmarks`), **Practice** (`/practice`, `/revision`, `/mistakes`), and **Plan** (`/planner`, `/quick-study`) — plus secondary views (`/analytics`, `/feedback`, `/settings`).
- **Server**: Express 5 (`server.ts`) serves the built app on port `3000`, verifies Firebase ID tokens, exposes `/health/live` and `/health/ready`, and proxies YouTube metadata when `YOUTUBE_API_KEY` is configured.
- **Data & Auth**: Firebase Authentication and Cloud Firestore using the project and named database configured in `firebase-applet-config.json` (`turnkey-pipe-6n96h` / `ai-studio-studyos-fa133adf-acce-4b15-87c3-7802069fd2f0`). No Python or PostgreSQL service is required.
- **Historical backend**: `backend/` preserves the legacy FastAPI/PostgreSQL implementation (read-only historical reference; excluded from active builds and CI).

## Run locally

Docker and CI pin **Node 24** and **Bun 1.5.0**; local runs also work on **Node 22.6+** and **Bun 1.4+**:

```sh
bun install --frozen-lockfile --ignore-scripts
npm run dev
```

Copy `.env.example` for optional settings. Export `YOUTUBE_API_KEY` server-side for playlist/video metadata previews (manual links work without it). Never place private credentials in `VITE_*` variables, Git, or Docker build arguments.

## Verify

Java 25+ and Chromium (Playwright) are required only for emulator and browser tests.

```sh
npm run typecheck
npm run lint
npm test
npm run build
npm run test:routes
npx playwright install --with-deps chromium --only-shell
npm run test:emulators
docker compose config --quiet
docker compose build
```

`npm run test:emulators` builds `dist-test/`, starts isolated local Auth and Firestore emulators (`demo-currio` on ports `9099` and `8089`), runs rules and integration tests, and executes Playwright end-to-end checks.

## Firestore rules & deployment

The root `firebase.json` targets local emulators. Production rules target the named database via `firebase.production.json` and must be reviewed before publishing (see [docs/routine-access.md](docs/routine-access.md) and [docs/reliability-report.md](docs/reliability-report.md)).

Run `npm start` after `npm run build`, or `docker compose up --build`. Production account erasure (`ACCOUNT_ERASURE`) remains disabled by default until IAM prerequisites are satisfied on a standard user-owned project.

## Known limitations & beta notes

- Live Firebase Auth requires enabling **Email/Password** in Firebase Console → Authentication → Sign-in method if password sign-in is used alongside Google sign-in.
- Local beta updates (`mistakes`, `feedback`, and optional `progress.understanding`) require deploying the updated `firestore.rules` to the named Firestore database.
- Attachments placed in `public/assets/aistudio/` are excluded by `.gitignore`, `.dockerignore`, `vite.config.ts`, and Workbox precaching.

## Documentation & support

- [Reliability report](docs/reliability-report.md) — architecture, export, deletion, and release gates.
- [Routine access & rules deploy](docs/routine-access.md) — deploying rules to the named Firestore database.
- [Artwork provenance](docs/artwork.md) — original illustration prompt and asset location.
- [Security specification](security_spec.md) — Firestore security model and invariants.

Use [GitHub Issues](https://github.com/Ritesh7009/StudyOS/issues) for general feedback, feature requests, and non-sensitive bugs only. Never post account details, private notes, or privacy requests there.

