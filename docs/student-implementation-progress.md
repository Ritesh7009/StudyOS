# Student-first implementation — incremental delivery

## Timed tasks and recurring routines

- Timed tasks store civil dates, start minutes, duration, IANA timezone and optional calendar alarm lead time. All-day and backlog tasks are retained.
- Daily agenda is ordered by start time. Calendar export uses actual UTC timestamps, stable UIDs and optional VALARM. Import into your calendar and enable alerts; **closed-app push is not yet implemented**.
- Routine templates are owner-scoped. Preview a 14-day horizon, then apply the exact reviewed candidate IDs. Stable occurrence IDs and transaction checks preserve existing, moved, completed and canceled occurrences. Edit a template to extend future periods; existing dated appointments are deliberately not rewritten. Archive stops expansion without deleting history.
- A canceled routine occurrence is retained as a private tombstone so extending the same date range won't recreate it. Export includes templates and tombstones. Account cleanup remains gated and recursive. Removing a linked course archives and detaches its routine.
- DST gaps are rejected, ambiguous local times use the earlier instant, and intervals spanning clock changes must be split. Overlaps are detected by the SDK from current task snapshots; simultaneous different-routine writes from disconnected clients are not globally serialized.
- Existing date-only tasks remain date-only. Timed overdue blocks are not silently moved by bulk recovery.
- Updated Firestore rules are required before deploying this version. Do not publish rules or production app until emulator and provider checks are reviewed.

## Reminders while Currio is open

- The header bell lists active and upcoming timed blocks for the next 24 hours, excluding canceled and completed tasks. In-app alerts honor lead times and can catch up during an active block after reopening. Optional desktop alerts require an explicit browser permission and an open Currio tab; background delivery may be delayed or suspended by the browser.
- User-scoped local storage and Web Locks (where supported) suppress duplicate reminders in multiple tabs. Fallback is best-effort; device-level permission and reminder receipts do not sync to other devices. Calendar export remains the closed-app alternative.

## Remaining core work

Goal/track and topic relationships; automatic topic/activity allocation, explicit series edits and conflict resolution; guided study sessions and evidence; topic-linked practice catalog, original exercises and mastery; final responsive and authenticated workflow QA. Optional AI and trustworthy background push remain conditional.
