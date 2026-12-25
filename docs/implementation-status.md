# Implementation Status

## Environment & Firebase Ownership Audit
- **Project**: `turnkey-pipe-6n96h` (Google-hosted AI Studio Starter Tier project).
- **Named Firestore Database**: `ai-studio-studyos-fa133adf-acce-4b15-87c3-7802069fd2f0`.
- **Admin SDK Limitation**: Server-side Firestore reads/writes, Firebase Auth user management, and token revocation checks (`verifyIdToken(token, true)`) via `firebase-admin` require IAM roles (`roles/datastore.user`, `roles/firebaseauth.admin`) that are **not available** on a Google-hosted Starter Tier project. No service account keys were requested and `firestore.rules` was kept strictly locked down.
- **Zero-IAM Token Verification (Live)**: `server.ts` verifies Firebase ID tokens (`RS256` against Google's public x509 certs, checking `aud`, `iss`, `sub`, `exp`, `iat`) with zero IAM or service account credentials.
- **Runtime Environment Checks**:
  - `YOUTUBE_API_KEY`: **Configured** (`youtube_configured: true` on `/health/ready`).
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
  - `/health/ready` → `200 {"ok":true,"mode":"firebase-client-sdk","firebase_project_configured":true,"youtube_configured":true}`.
  - Unauthenticated / invalid Bearer token requests to `/api/v1/youtube/videos/preview` → `401`.
  - Missing `X-StudyOS: 1` CSRF header → `403`.
  - Vite HMR client WebSocket connect disabled (`HMR_CONNECT_DISABLED_OK`).
- **Static Rules/API Contract Suite (20/20 passed)**:
  - Verified default-deny catch-all, `allow list: if false` on user profiles, `email_verified == true` writes, `request.time` timestamps, append-only `card_reviews` and `attempts`, `https?://` URL regex, parent `exists()` checks, bounded `limit(...)` queries, no `firebase-admin` in client bundle, and all client routes wired cleanly.

## Completed Hardening & Functional Audit
- **Removed all native browser `confirm()` calls (root cause of broken deletion in sandboxed iframes)**:
  - Replaced all 7 `window.confirm()` sites (`api.ts`, `common.tsx`, `Forms.tsx`, `Builder.tsx`, `Notes.tsx`, `Resources.tsx`, `Settings.tsx`) with a unified, accessible Radix `ConfirmDialog` (`src/stores/confirm.ts`, `src/components/ui/ConfirmDialog.tsx`) featuring explicit consequence lists, async busy-lock, progress bars, retry on partial failure, and secondary choice actions.
- **Added standardized three-dot `ActionMenu` (`src/components/ui/ActionMenu.tsx`)**:
  - Portal-positioned, keyboard-navigable (Arrow keys, Home/End, Escape), viewport-clamped menus wired into Courses (`List.tsx`), Modules & Lessons (`Builder.tsx`), Learning Paths (`Paths.tsx`), Notes (`Notes.tsx`), Resources (`Resources.tsx`), Planner Tasks (`Planner.tsx`), Practice (`Practice.tsx`), and Flashcard Decks & Cards (`Revision.tsx`).
- **Fixed Course & Module Deletion / Duplication (`src/services/firestoreApi.ts`, `src/services/actions.ts`)**:
  - `deleteCourseCascade`: cleans up `paths` (`courses[]`/`entries[]`/prerequisites), course-specific `tasks`, strips deleted lesson IDs from `resources.lessons[]` (shared resources kept), clears stale `courseId`/`lessonId` on `notes` (independent notes kept), deletes `progress` and `bookmarks` (by ID and `courseId`), deletes lessons and modules in 400-op progress-reported batches, and deletes the course document **last** so partial failures can safely retry. Immutable study sessions and review logs remain preserved.
  - `deleteModuleCascade`: uses direct `courses/:cid/modules/:mid` path (no N+1 loop), supports **Move lessons to another existing module, then delete** (preserving lesson IDs, progress, bookmarks, and notes) vs. **Delete module & lessons**, cleans up linked references on delete, and recalculates remaining module positions.
  - Fixed module duplication to use chunked `commitOps()` (prevents >500-lesson batch crash) and added `copyTitle()` length clamping across course, module, lesson, and path duplication.
  - Added `POST /lessons/:id/duplicate` (new ID, zero copied progress/history) and `POST /courses/:id/lessons/bulk` (bulk mark complete, mark incomplete, remove bookmarks).
- **Fixed Additional CRUD, Validation, Scale & Resilience Bugs**:
  - Course `PATCH`: validates `cover`/`difficulty` enums and enforces exact `firestore.rules` field limits (`category: 80`, `tags: 255`, `objectives: 2000`, `prerequisites: 2000`).
  - Cards `PATCH /cards/:id`: fixed missing `deckId` update so moving flashcards between decks now persists.
  - Practice `PATCH /practice/:id`: supports editing all mutable fields (`kind`, `topic`, `options`, `correct_answer`, `language`, `starter_code`, `examples`, `constraints`, links) while preserving blank `correct_answer` when editing MCQs and keeping append-only `attempts`. Addressed duplicate-submit protection on quiz/attempt forms.
  - Planner: validates `start <= end`, skips missing/deleted courses referenced by paths with a warning, switches `recover` to chunked `commitOps()`, and adds `POST /planner/clear` to remove incomplete generated tasks while preserving manual and completed tasks.
  - Resources: rejects whitespace-only titles before write, adds lesson-only unlink action, and adds safe collection label removal (`manageResourceCollection`) without deleting resources.
  - Paths: added `POST /paths/:id/duplicate`, missing-course indicator, and safe delete messaging confirming courses are preserved.
  - Raised query limits from `500` → `2500` in course reset, deck delete, planner preview, and analytics (`progress`/`cards`).
  - Clamped `progress()` and `Meter` calculations safely to `0–100%` (handles 0-lesson and `NaN` cases).
- **Automated Regression Suite (`tests/studyos-regression.test.mjs`)**:
  - 12 checks covering zero native `confirm`/`alert`/`prompt` calls, global `ConfirmDialog`, `ActionMenu` coverage, cascade delete ordering, module move/delete & schema compliance, chunked module duplication, course `PATCH` limits/enums, card deck move, practice full edit, planner resilience, progress edge cases, resource title validation, immutable audit logs, and raised query limits.

## Preserved Legacy PostgreSQL Backend (`/backend/`)
- Original Python FastAPI + SQLAlchemy async + PostgreSQL + Alembic codebase is preserved intact until a future upgrade to a user-owned Firebase project enables full `firebase-admin` server-side integration and migration verification.

## Currio Rebrand & Workspace Redesign
- **Brand & Design System**: Rebranded across app shell, auth, manifest, icons, exports, and docs (`Deep indigo #1E2138`, `Soft lavender #BFAEED`, `Warm ivory #F4F2EA`) using centralized CSS tokens in `src/styles/main.css` with `Geist Variable` and `JetBrains Mono Variable`.
- **Auth & Input Polish**: Fixed global double-bordered inputs (`.input > input`), refined split-screen auth with dual-theme Google button, added `auth/cancelled-popup-request` & `auth/user-token-expired` handling, and wired honest `LegalModal` notices (Privacy, Terms, Contact).
- **Public Landing & Read-Only Demo**: Added `/` marketing page (`Landing.tsx`) with interactive 4-tab preview, 5-step workflow, and 6-feature bento grid (zero fabricated metrics/testimonials), plus safe local-state-only `/demo` (`DemoWorkspace.tsx`) with zero Firestore writes.
- **Workspace Shell & Screens**: Added collapsible desktop icon-only sidebar (`currio:sidebar-collapsed`), top-bar breadcrumbs, Grid/List view toggles in Courses (`currio:courses-view`) and Resources (`currio:resources-view`), 5-step Import Studio progress bar, sticky Builder toolbar with module duration/progress/expand-collapse/jump-to-module, desktop resizable Learn study pane (`currio:pane-w`), Learning Path stage labels (`Completed`/`Current`/`Upcoming`), standalone Notes master-detail split view, Planner today highlight & daily capacity meter, Revision session progress bar & `Space`/`1–4` shortcuts, Analytics heatmap legend & themed Recharts tooltips, and upgraded `Ctrl/Cmd + K` Command Palette.

## Remaining Limitations & Items Requiring User Action
1. **Enable Email/Password Auth**: Toggle on in **Firebase Console → Authentication → Sign-in method** if not already enabled.
2. **Run Firestore Emulator Tests Locally**: Install Java + `@firebase/rules-unit-testing` and execute `npx firebase emulators:exec --only firestore "npx vitest run firestore.rules.test.ts"` to test authenticated multi-user isolation end-to-end (Java JRE is not installed in this container).
3. **Live Signed-In Browser Verification**: End-to-end visual and interactive verification (light/dark theme contrast, responsive mobile drawer, Google sign-in, creating/deleting courses, dragging builder items, resizing study pane, Flashcard shortcuts, Playlist imports) should be performed manually in the live browser preview.
4. **Legal Policy Review**: The Privacy Policy, Terms of Use, and Contact modal contain accurate architecture-based notices that should be reviewed by the product owner prior to public launch.
5. **FastAPI `firebase-admin` Backend (only if desired later)**: Upgrading the project from Starter Tier to a standard user-owned Google Cloud project (`https://docs.cloud.google.com/docs/starter-tier`) is required for IAM access (`roles/datastore.user`, `roles/firebaseauth.admin`).

