# Currio Beta Readiness

## Current Architecture
- **Frontend:** React 19, Vite 7, TypeScript, Tailwind CSS v4, Motion, Radix primitives.
- **Backend / Server:** Express 5 (`server.ts`) serving built static assets (`dist/`) and server-side API routes.
- **Data & Auth:** Firebase Authentication and Cloud Firestore (owner-scoped `firestore.rules`, named database configured via environment).
- **Removed legacy stack:** The unused Python/FastAPI `backend/` directory was removed; Currio runs strictly on the Node/Express + Firebase architecture.

## Verification Commands
- `npm run lint` — ESLint across `src`, `server`, `server.ts`, `tests`, `firestore.rules`, and config files.
- `npm run typecheck` — TypeScript checks for both client (`tsconfig.json`) and server (`tsconfig.server.json`).
- `npm test` — Unit, bookmark, schedule, beta-feature, refinement, and regression suites.
- `npm run build` — Production Vite build into `dist/` (minified, zero source maps, no prompt/video attachments).
- `npm run test:routes` — Server route contract verification.
- `npm run test:emulators` — Firebase Auth & Firestore emulator rules, integration, and Playwright browser tests (`npx --yes firebase-tools@16`).

## Known Limitations & Environment Requirements
- Code exercises save local and synced drafts/snapshots; the editor does **not** execute arbitrary user code.
- Timed task reminders use `.ics` calendar export; background push notifications are not enabled.
- Running `npm run test:emulators` requires Java (Firestore emulator) and Chromium/Playwright browser binaries.
- Production build excludes platform attachment directories (`public/assets/aistudio/`).

## Production Smoke Checks
1. Open `/welcome`, confirm hero headline, interactive subject switcher (Python, Video editing, Photography, Mathematics), FAQ accordions, Contact modal, and theme toggle.
2. Open `/demo?subject=python&lesson=py-1` and verify local demo isolation (zero auth mutations).
3. Sign in, open `/` (Home), verify next lesson, Quick Study deep links (`/revision?mode=due`, `/practice?item=...`, `/mistakes?item=...`), and `<1%` course progress formatting on large courses.
4. Open `/planner`, confirm real `dailyTarget` loads without flashing a `60 min` fallback.
5. Open `/revision`, reveal a card, and confirm rating buttons expose accessible names (`Again (1)`–`Easy (4)`) and keyboard shortcuts (`1`–`4`).
6. Open `/practice`, `/revision`, and `/mistakes`, confirming shared `PracticeSectionNav` navigation and deep-link highlighting/fallback notices.

## Rollback & Safety
- Never deploy `firestore.rules` without reviewing emulator rule test results first.
- Keep user data intact; never overwrite or delete personal account collections during release checks.
- Roll back by redeploying the previous known-good container/commit tag via your hosting provider.
