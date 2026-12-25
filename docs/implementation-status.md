# Implementation Status

## Environment & Firebase Ownership Audit
- **Project**: `turnkey-pipe-6n96h` (Google-hosted AI Studio Starter Tier project).
- **Named Firestore Database**: `ai-studio-studyos-fa133adf-acce-4b15-87c3-7802069fd2f0`.
- **Admin SDK Limitation**: Server-side Firestore reads/writes, Firebase Auth user management, and token revocation checks (`verifyIdToken(token, true)`) via `firebase-admin` require IAM roles (`roles/datastore.user`, `roles/firebaseauth.admin`) that are **not available** on a Google-hosted Starter Tier project. No service account keys were requested and `firestore.rules` was kept strictly locked down.
- **Zero-IAM Token Verification (Live)**: `server.ts` verifies Firebase ID tokens (`RS256` against Google's public x509 certs, checking `aud`, `iss`, `sub`, `exp`, `iat`) with zero IAM or service account credentials.
- **Runtime Environment Checks**:
  - `YOUTUBE_API_KEY`: **Unset** in this container (manual YouTube imports work directly into Cloud Firestore; automatic playlist/video metadata preview returns HTTP 503 until a server key is configured).
  - `GOOGLE_APPLICATION_CREDENTIALS` / ADC file: **Unset / Not present**.
  - `firebase` CLI: **15.39.0** installed; **Java JRE**: **Not installed** (official Firestore Local Emulator requires Java).
  - `pip` / `uv` / `docker` / `psql`: **Not installed** in this container.

## Verified Live Checks
- **Production Build & TypeScript**: `compile_applet` (`vite build`) and `lint_applet` (`tsc --noEmit`) pass with zero errors.
- **Security Rules Linting & Deployment**: `npx eslint firestore.rules` passes (0 errors, 0 warnings); rules are deployed to `turnkey-pipe-6n96h`.
- **Live Cloud Firestore Rules Enforcement** (verified via REST probes against `ai-studio-studyos-fa133adf-acce-4b15-87c3-7802069fd2f0`):
  - Unauthenticated `GET /users/some-user-id/courses` → `403` (denied).
  - Unauthenticated `GET /users/some-user-id` → `403` (denied).
  - Unauthenticated `GET /test/connection` → `403` (default-deny).
  - Unauthenticated `PATCH /users/victim/notes/probe` → `403` (denied).
- **Live Firebase Auth Provider Check**:
  - `createAuthUri` → `200` (Firebase Auth endpoint live and reachable).
  - `signInWithPassword` probe → `400 PASSWORD_LOGIN_DISABLED` (confirms **Email/Password** provider is not yet enabled in Firebase Console → Authentication → Sign-in method).
- **Server Proxy Security Checks**:
  - `/health/live` → `200 {"ok":true}`.
  - `/health/ready` → `200 {"ok":true,"mode":"firebase-client-sdk","firebase_project_configured":true,"youtube_configured":false}`.
  - Unauthenticated / invalid Bearer token requests to `/api/v1/youtube/videos/preview` → `401`.
  - Missing `X-StudyOS: 1` CSRF header → `403`.
  - Vite HMR client WebSocket connect disabled (`HMR_CONNECT_DISABLED_OK`).
- **Static Rules/API Contract Suite (20/20 passed)**:
  - Verified default-deny catch-all, `allow list: if false` on user profiles, `email_verified == true` writes, `request.time` timestamps, append-only `card_reviews` and `attempts`, `https?://` URL regex, parent `exists()` checks, bounded `limit(...)` queries, no `firebase-admin` in client bundle, and all client routes wired cleanly.

## Completed Hardening (This Pass)
- Added `nonEmptyStr()` validation across user name, course title, note title, and flashcard front/back to avoid blank-string `PERMISSION_DENIED` rule errors.
- Added optimistic concurrency checks for course outlines (`version`) and notes (`modified` vs server `updatedAt`).
- Added cascade cleanup for `lessons/:id` DELETE (`progress` + `bookmarks`), `decks/:id` DELETE (deck `cards`), and `users/me` DELETE (all mutable user subcollections when `emailVerified` is true; immutable audit collections remain protected by `firestore.rules`).
- Populated real `analytics.recent` lessons from `progress` documents (previously empty array).
- Added `progress`, `bookmarks`, and `card_reviews` to `users/me/export` JSON export.

## Preserved Legacy PostgreSQL Backend (`/backend/`)
- Original Python FastAPI + SQLAlchemy async + PostgreSQL + Alembic codebase is preserved intact until a future upgrade to a user-owned Firebase project enables full `firebase-admin` server-side integration and migration verification.

## Remaining Items Requiring User Action / External Environment
1. **Enable Email/Password Auth**: Toggle on in **Firebase Console → Authentication → Sign-in method**.
2. **Add `YOUTUBE_API_KEY` (optional)**: Set as a server-side secret to test live YouTube playlist metadata previews (manual mode works now).
3. **Run Firestore Emulator Tests Locally**: Install Java + `@firebase/rules-unit-testing` and execute `npx firebase emulators:exec --only firestore "npx vitest run firestore.rules.test.ts"` to test authenticated multi-user isolation end-to-end.
4. **Interactive Browser Flows**: Verify Google popup sign-in, email verification/reset emails, and end-to-end persistence in the preview app once Email/Password is enabled.
5. **FastAPI `firebase-admin` Backend (only if desired later)**: Upgrading the project from Starter Tier to a standard user-owned Google Cloud project (`https://docs.cloud.google.com/docs/starter-tier`) is required for IAM access (`roles/datastore.user`, `roles/firebaseauth.admin`).
