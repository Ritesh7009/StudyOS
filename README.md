# StudyOS

StudyOS is a personal learning management platform that turns YouTube playlists, videos, documentation, and study resources into structured, self-paced courses with notes, spaced repetition, practice drills, deterministic planning, and real analytics.

## Active Architecture (Firebase Auth + Cloud Firestore)

- `src/lib/firebase.ts` — Firebase client SDK initialization targeting the provisioned Cloud Firestore database in `firebase-applet-config.json`.
- `src/services/firestoreApi.ts` — Owner-scoped Cloud Firestore repository for users, courses, modules, lessons, progress, learning paths (including the 13-course Python Backend Engineer template), notes, bookmarks, resources, tasks/planner, study sessions, practice & attempts, decks, SM-2 flashcards & reviews, analytics, global search, and JSON export.
- `firestore.rules` & `firebase-blueprint.json` — Hardened owner-only security rules enforcing strict schema validation, bounded arrays, `request.time` timestamps, parent existence checks, append-only history, and `email_verified == true` on content writes.
- `server.ts` — Stateless Express server hosting health endpoints (`/health/live`, `/health/ready`) and authenticated YouTube Data API v3 metadata previews (`/api/v1/youtube/playlists/preview`, `/api/v1/youtube/videos/preview`) verified with Google's public x509 certs (no IAM or service account key required).
- `backend/` — Legacy Python FastAPI + SQLAlchemy async + PostgreSQL + Alembic codebase preserved intact until the server-side `firebase-admin` migration and data migration utility are confirmed and verified.

## Environment Configuration

Copy `.env.example` to `.env` as needed. Runtime PostgreSQL and JWT secrets (`DATABASE_URL`, `POSTGRES_PASSWORD`, `JWT_SECRET_KEY`) are no longer required for the Firebase runtime:

- `FIREBASE_PROJECT_ID` / `FIREBASE_DATABASE_ID` — Optional overrides (auto-read from `firebase-applet-config.json`).
- `YOUTUBE_API_KEY` — Optional server-side YouTube Data API v3 key. When unset, manual YouTube import works directly into Cloud Firestore.
- `API_UPSTREAM` — Optional and not required for the current runtime (which uses same-origin requests to the integrated `server.ts` proxy). Only set this if routing `/api/` and `/health/` to a separately deployed FastAPI backend in the future.
- `VITE_API_BASE_URL` — Optional and not required for the current runtime (defaults to same-origin `/api/v1`). Only set this when pointing a future deployment to an external backend URL; mixed-content HTTP and stale `localhost` overrides are ignored on remote HTTPS origins.

## Firebase Setup Notes

- **Google Sign-In** is enabled automatically.
- **Email/Password** registration, sign-in, password reset, and email verification require enabling the **Email/Password** provider in **Firebase Console → Authentication → Sign-in method**.
- **Authorized Domains**: Add your preview or production domain under **Firebase Console → Authentication → Settings → Authorized domains** if popup sign-in reports `auth/unauthorized-domain`.
- **Security Rules Review**: Before sharing StudyOS broadly, review and test `firestore.rules` against your deployment using the Firebase Emulator and `firestore.rules.test.ts`.
- **Spark Free-Tier Optimizations**: Playback checkpoints are throttled to 45s (skipping `<10s` deltas), note autosaves are debounced, queries are bounded with `limit(...)`, and unnecessary real-time listeners are avoided.

## Security Rules & Linting

```bash
npx eslint firestore.rules
```

## Health Endpoints

- Liveness: `GET /health/live`
- Readiness: `GET /health/ready`
