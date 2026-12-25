# Restoring study routines

The web app reads the named database in firebase-applet-config.json. The root firebase.json is for local emulators. CI checks the production target but does not publish rules.

An authorized project administrator should compare the active rules with firestore.rules first. Preserve any unrelated production changes. For a reviewed matching deployment, run from the repository root with the installed Firebase CLI:

```sh
npx --no-install firebase deploy --config firebase.production.json --project turnkey-pipe-6n96h --only firestore:rules
```

For a managed AI Studio project use its authorized rules publishing workflow for the same database if CLI access is unavailable. Do not grant public access. Verify the database ID matches ai-studio-studyos-fa133adf-acce-4b15-87c3-7802069fd2f0.

Open Study Planner and retry Study routines. Verify the list loads, then use a disposable verified account to save a timed routine, reload it, export JSON and remove a linked test course. Confirm the routine is archived and the appointments are removed. A calendar-only file does not save tasks to Currio or reconcile existing appointments. A partial backup explicitly omits inaccessible routines. Course deletion stops before making changes if routine links cannot be inspected.
