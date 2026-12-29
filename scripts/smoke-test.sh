#!/usr/bin/env bash
# Checks a running copy of the app from the outside: scripts/smoke-test.sh [api] [web]
set -euo pipefail

api=${1:-http://localhost:3001}
web=${2:-http://localhost:5173}

expect() {
  local wanted=$1 name=$2 actual
  shift 2
  actual=$(curl --silent --output /dev/null --max-time 20 --write-out '%{http_code}' "$@" || true)
  if [ "$actual" != "$wanted" ]; then
    echo "FAIL $name: expected $wanted, got $actual"
    exit 1
  fi
  echo "ok   $name"
}

expect 200 "website opens" "$web/"
expect 200 "API is up" "$api/health"
expect 401 "receipts need a login" "$api/api/receipts"
expect 401 "a fake Google login is refused" "$api/api/auth/google" \
  -H 'Content-Type: application/json' -d '{"credential":"fake"}'
head -c 300000 /dev/zero | tr '\0' ' ' |
  expect 413 "an oversized request is refused" "$api/api/auth/google" \
    -H 'Content-Type: application/json' --data-binary @-
