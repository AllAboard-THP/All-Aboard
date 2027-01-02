#!/usr/bin/env bash
# Démarre API puis Web pour Playwright (séquentiel, migrations incluses).
#
# Web: `next dev` by default. With E2E_WEB=production (CI), serves the build the way the
# Docker image does, so no page is compiled during the tests. Build it first:
#   pnpm exec turbo run build --filter=web
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

export PORT="${PORT:-4000}"
export HOST="${HOST:-127.0.0.1}"
export API_URL="${API_URL:-http://127.0.0.1:4000}"
export NEXT_PUBLIC_API_URL="${NEXT_PUBLIC_API_URL:-$API_URL}"
export JWT_SECRET="${JWT_SECRET:-dev-only-jwt-secret-min-32-characters!!}"
export MVP_LOGIN_PASSWORD="${MVP_LOGIN_PASSWORD:-ci-test-login-password}"

if [[ -z "${DATABASE_URL:-}" ]]; then
  echo "e2e-serve: DATABASE_URL is required" >&2
  exit 1
fi

STANDALONE="$ROOT/apps/web/.next/standalone/apps/web"
if [[ "${E2E_WEB:-dev}" == "production" && ! -f "$STANDALONE/server.js" ]]; then
  echo "e2e-serve: E2E_WEB=production needs a web build: pnpm exec turbo run build --filter=web" >&2
  exit 1
fi

pnpm --filter api run db:migrate

# The API runs from source (tsx), but imports workspace packages from their
# dist (e.g. @allaboard/blockchain at runtime), so build its dependencies first.
pnpm turbo run build --filter='api^...'

pnpm --filter api exec tsx src/index.ts &
API_PID=$!

cleanup() {
  kill "$API_PID" 2>/dev/null || true
}
trap cleanup EXIT INT TERM

for _ in $(seq 1 60); do
  if curl -sf "${API_URL}/health" >/dev/null 2>&1; then
    break
  fi
  sleep 1
done

if ! curl -sf "${API_URL}/health" >/dev/null 2>&1; then
  echo "e2e-serve: API failed to start at ${API_URL}/health" >&2
  exit 1
fi

export API_URL

if [[ "${E2E_WEB:-dev}" == "production" ]]; then
  # Next leaves these two folders out of the standalone output (see Dockerfile.web).
  mkdir -p "$STANDALONE/.next/static" "$STANDALONE/public"
  cp -R apps/web/.next/static/. "$STANDALONE/.next/static/"
  cp -R apps/web/public/. "$STANDALONE/public/"
  # NODE_ENV is set for the web only: the API would then ask for HTTPS cookies.
  NODE_ENV=production PORT=3000 HOSTNAME=0.0.0.0 exec node "$STANDALONE/server.js"
fi

exec pnpm --filter web exec next dev -p 3000
