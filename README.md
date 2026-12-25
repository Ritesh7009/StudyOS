# Currio 2.2

[Currio](https://currio.ai.studio/) is a beta study workspace operated by Ritesh Kumar Choubey, an independent developer in India. It connects courses, lessons, notes, practice, revision and study plans.

## Run locally

Use Node 24, Bun 1.5.0 and the repository root.

```sh
bun install --frozen-lockfile --ignore-scripts
npm run dev
```

The default app connects to the existing Firebase project and named Firestore database in `firebase-applet-config.json`. Use the isolated emulator suite below for tests. Never use a live account to test destructive actions.

React, TypeScript and Vite build the client. Express serves the built app on port 3000, verifies Firebase tokens and proxies YouTube metadata. Export `YOUTUBE_API_KEY` in the server environment for previews. Manual links work without it. Keep secrets out of Vite variables, Git and Docker build arguments. `backend/` preserves the historical Python implementation. Running Currio requires neither Python nor PostgreSQL.

## Verify

Install Java 25 or later and Chromium for Playwright. The Firebase CLI and Playwright runner are locked project dependencies.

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

The emulator script builds a separate test client, starts Auth and Firestore for the local demo ID, runs rules and integration tests, then launches browser tests. Keep ports 8089, 9099, 4192 and 4193 free. The first run may need to download emulator files.

## Release and support

Run `npm start` after a production build, or use `docker compose up --build`. See the [reliability report](docs/reliability-report.md) before changing rules or enabling account administration. Deletion is disabled by default. The example environment file lists optional settings.

Use [GitHub Issues](https://github.com/Ritesh7009/StudyOS/issues) for general feedback, feature requests and non-sensitive bugs. Never post account details, private notes or privacy requests there. A private contact has yet to be provided.
