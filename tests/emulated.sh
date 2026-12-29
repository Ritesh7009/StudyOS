#!/bin/sh
set -eu
export CURRIO_TEST=1 FIRESTORE_EMULATOR_HOST=127.0.0.1:8089 FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099 GCLOUD_PROJECT=demo-currio
node --import tsx --test firestore.rules.test.ts
sh tests/run-server.sh &
pid=$!
trap 'kill "$pid" 2>/dev/null || true; wait "$pid" 2>/dev/null || true' EXIT
i=0
until node -e "fetch('http://127.0.0.1:4192/health/live',{signal:AbortSignal.timeout(1000)}).then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))" 2>/dev/null; do
  if ! kill -0 "$pid" 2>/dev/null; then
    echo "Emulator test server exited before becoming ready." >&2
    exit 1
  fi
  i=$((i + 1))
  if [ "$i" -ge 120 ]; then
    echo "Timed out waiting for http://127.0.0.1:4192/health/live." >&2
    exit 1
  fi
  sleep 0.5
done
node --import tsx --test tests/integration.test.ts
kill "$pid"
wait "$pid" || true
trap - EXIT
node_modules/.bin/playwright test --reporter=list
