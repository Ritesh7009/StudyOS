# StudyOS implementation plan

Work in vertical slices with PostgreSQL integration checks and strict TypeScript builds. Record outcomes in implementation-status.md.

1. Foundation — isolated monorepo, normalized schema and Alembic baseline, Argon2 and rotating sessions, shell, navigation and responsive authentication.
2. Courses — ownership-scoped editing, versioned atomic outline changes, accessible sorting, duplication and JSON exchange.
3. YouTube — official server-side metadata and pagination, selection, manual fallback, IFrame integration.
4. Study — checkpoints independent of completion, lesson navigation, Markdown notes with seek links, bookmarks.
5. Productivity — roadmap, resource collections, planner, practice, tracked sessions, activity, search and removable Python sample.
6. Release — offline notes, security and accessibility review, fixtures, browser acceptance checks, containers, CI and deployment guide. Live playback and cloud deployment require separate validation.

## Interface
Use #111111 canvas, #151515 navigation, #1C1C1C surfaces, #2A2A2A rules, #F4F4F5 text and #A8B5FF controls. Geist with Geist Mono for time. A twilight mountain illustration gives the entrance and course covers a recognizable identity. Keep content pages quiet, with left-aligned lesson titles and small inline actions.

    illustration + wordmark   | account form
    navigation | current lesson + course list | today's tasks
    outline    | player, actions, study tabs

Prefer an uninterrupted lesson canvas to a grid of metrics. Stack on phones and turn navigation into a drawer.
