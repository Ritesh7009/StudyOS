#!/bin/sh
set -eu
export DATABASE_URL="${TEST_DATABASE_URL:-postgresql+asyncpg:///studyos_test?host=/tmp/studyos-pg&port=55439}"
.venv/bin/alembic upgrade head
.venv/bin/alembic check
.venv/bin/pytest -q --tb=short "$@"
