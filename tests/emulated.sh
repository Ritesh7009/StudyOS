#!/bin/sh
set -eu
export CURRIO_TEST=1 FIRESTORE_EMULATOR_HOST=127.0.0.1:8089 FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099 GCLOUD_PROJECT=demo-currio
node --import tsx --test firestore.rules.test.ts
sh tests/run-server.sh &
pid=$!
trap 'kill "$pid" 2>/dev/null || true' EXIT
node --import tsx --test tests/integration.test.ts
kill "$pid"
wait "$pid" || true
trap - EXIT
node_modules/.bin/playwright test --reporter=list
