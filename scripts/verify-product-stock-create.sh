#!/usr/bin/env bash
# SPDX-License-Identifier: MIT
# Verification for track product-stock-create_20261209 (gluon ADM-17,
# ADR 0032): product creation creates its stock record.
#
# Offline: build, lint, format, tests. Live: the real gshop clients
# (scripts/live/product-stock-create.live.ts) against the Scala
# catalog-service (sbt run on fresh compose Postgres/Redis, operator token
# gate) and gluon-local's inventory-service (port-forward). Stock records it
# creates in gluon-local are deleted afterwards.
#
# Requires: sbt, Docker, kubectl (gluon-local running), GITHUB_TOKEN/
# GITHUB_ACTOR (purerestlib). Run from the repo root.
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
CATALOG_DIR="$(cd "$ROOT_DIR/../../services/catalog-service" && pwd)"
cd "$ROOT_DIR"

# Node 26 ships a global localStorage that shadows jsdom's in the tests.
export NODE_OPTIONS="${NODE_OPTIONS:---no-experimental-webstorage}"

echo "== gshop verification: product creation creates its stock record =="
echo "-- npm run build / lint / format:check / test --"
npm run build
npm run lint
npm run format:check
npm test

WORK="$(mktemp -d)"
SBT_PID=""
PF_PID=""
INVENTORY_PORT="${VERIFY_INVENTORY_PORT:-58082}"
INVENTORY_URL="http://localhost:${INVENTORY_PORT}"
CATALOG_URL="http://localhost:8080"
cat >"$WORK/override.yml" <<YAML
services:
  postgres:
    ports: !override
      - "55432:5432"
  redis:
    ports: !override
      - "56379:6379"
YAML
COMPOSE=(docker compose -f "$CATALOG_DIR/docker-compose.yml" -f "$WORK/override.yml")

cleanup() {
  echo
  echo "Cleaning up..."
  if [ -f "$WORK/live.out" ] && [ -n "$PF_PID" ]; then
    grep '^CREATED_STOCK ' "$WORK/live.out" | while read -r _ id; do
      curl -s -o /dev/null -X DELETE "$INVENTORY_URL/inventorys/$id" || true
    done
  fi
  [ -n "$PF_PID" ] && kill "$PF_PID" >/dev/null 2>&1 || true
  if [ -n "$SBT_PID" ]; then
    pkill -9 -P "$SBT_PID" >/dev/null 2>&1 || true
    kill -9 "$SBT_PID" >/dev/null 2>&1 || true
  fi
  "${COMPOSE[@]}" down -v >/dev/null 2>&1 || true
  rm -rf "$WORK"
}
trap cleanup EXIT

wait_http() {
  for _ in $(seq 1 120); do
    [ "$(curl -s -o /dev/null -w '%{http_code}' "$1" || true)" = "200" ] && return 0
    sleep 1
  done
  echo "   FAIL: $1 not ready" >&2
  exit 1
}

echo
echo "1. catalog-service (Scala, sbt run, fresh Postgres/Redis)..."
"${COMPOSE[@]}" down -v >/dev/null 2>&1 || true
"${COMPOSE[@]}" up -d --wait --wait-timeout 90
(cd "$CATALOG_DIR" && POSTGRES_PORT=55432 REDIS_URI=redis://localhost:56379 \
  sbt run </dev/null >"$WORK/sbt.log" 2>&1) &
SBT_PID=$!
wait_http "$CATALOG_URL/health"
echo "   OK: ready on :8080"

echo
echo "2. inventory-service (gluon-local port-forward on :${INVENTORY_PORT})..."
kubectl -n gluon-local port-forward svc/inventory-service "${INVENTORY_PORT}:8080" \
  </dev/null >"$WORK/pf.log" 2>&1 &
PF_PID=$!
wait_http "$INVENTORY_URL/health"
echo "   OK: reachable"

echo
CATALOG_URL="$CATALOG_URL" INVENTORY_URL="$INVENTORY_URL" \
  npx vite-node scripts/live/product-stock-create.live.ts </dev/null | tee "$WORK/live.out"
[ "${PIPESTATUS[0]}" -eq 0 ] || exit 1

echo
echo "All checks passed."
