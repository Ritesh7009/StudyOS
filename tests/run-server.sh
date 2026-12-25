#!/bin/sh
set -eu
export CURRIO_TEST=1 FIRESTORE_EMULATOR_HOST=127.0.0.1:8089 FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099 GCLOUD_PROJECT=demo-currio
export ACCOUNT_ERASURE=erase-all PORT=4192 NODE_ENV=production YOUTUBE_API_KEY=fixture
exec node --import ./tests/youtube.mjs server.ts
