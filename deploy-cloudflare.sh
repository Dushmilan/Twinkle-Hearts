#!/usr/bin/env bash
# ============================================
# Twinkle-Hearts: Full Cloudflare Deploy Script
# Run from the repo root:  bash deploy-cloudflare.sh
#
# Honors the COMMITTED backend/wrangler.toml (pages.dev origins) — it never
# overwrites it. For a custom domain, edit wrangler.toml + CORS_ORIGIN first
# (see "Custom domains" at the bottom), then re-run the deploy steps.
# ============================================
set -euo pipefail

BACKEND="$PWD/backend"
FRONTEND="$PWD/frontend"

need() { command -v "$1" >/dev/null 2>&1 || { echo "Missing required tool: $1" >&2; exit 1; }; }
need npx
need openssl

echo "=== CHECK CLOUDFLARE AUTH ==="
if ! npx wrangler whoami >/dev/null 2>&1; then
  echo "Not logged in. Run 'npx wrangler login' (or export CLOUDFLARE_API_TOKEN)," >&2
  echo "then re-run this script." >&2
  exit 1
fi

echo
echo "=== VERIFY WRANGLER BINDINGS (no overwrite) ==="
grep -q 'database_id = "[^"]\+"' "$BACKEND/wrangler.toml" || { echo "D1 database_id missing in backend/wrangler.toml — create it: npx wrangler d1 create twinkle-hearts-db" >&2; exit 1; }
grep -A3 '\[\[kv_namespaces\]\]' "$BACKEND/wrangler.toml" | grep -q '^id = "[^"]\+"' || { echo "KV id missing in backend/wrangler.toml — create it: npx wrangler kv namespace create TWINKLE-HEARTS-CACHE" >&2; exit 1; }
grep -q 'bucket_name = "twinkle-hearts-images"' "$BACKEND/wrangler.toml" || { echo "R2 bucket missing — create it: npx wrangler r2 bucket create twinkle-hearts-images" >&2; exit 1; }
echo "Bindings present in backend/wrangler.toml"

echo
echo "=== APPLY D1 MIGRATIONS (fresh databases ONLY) ==="
# Live D1 predates the d1_migrations journal: running the from-empty baseline
# against it fails on CREATE TABLE and (set -e) would abort before deploying.
# So: auto-apply ONLY when the database has no tables yet. A populated D1 is
# aligned separately (see backend/prisma/live-align-0002.sql header) and must
# NEVER receive 0001_baseline.
if npx wrangler d1 execute twinkle-hearts-db --remote --json --command "SELECT name FROM sqlite_master WHERE type='table' AND name='Product';" | grep -q '"Product"'; then
  echo "D1 already has tables — skipping baseline migrate."
  echo "If this DB predates 0001_baseline, align it once with backend/prisma/live-align-0002.sql (read its header first)."
else
  (cd "$BACKEND" && npx wrangler d1 migrations apply twinkle-hearts-db --remote)
fi

echo
echo "=== GENERATE PRISMA CLIENT ==="
(cd "$BACKEND" && npx prisma generate)

echo
echo "=== JWT KEYS (local dev only; prod uses secrets) ==="
if [[ ! -f "$BACKEND/jwtRS256.key" ]]; then
  openssl genrsa -out "$BACKEND/jwtRS256.key" 2048
  openssl rsa -in "$BACKEND/jwtRS256.key" -pubout -out "$BACKEND/jwtRS256.key.pub"
  echo "JWT keys generated (gitignored, local dev only)"
else
  echo "JWT keys already exist, skipping"
fi

echo
echo "=== SECRETS (run once; skipped if already set) ==="
echo "Set each secret (paste value when prompted):"
echo "  npx wrangler secret put JWT_PRIVATE_KEY   # contents of backend/jwtRS256.key"
echo "  npx wrangler secret put JWT_PUBLIC_KEY    # contents of backend/jwtRS256.key.pub"
echo "  npx wrangler secret put GOOGLE_CLIENT_ID"
echo "  npx wrangler secret put WHATSAPP_BUSINESS_NUMBER"
echo "  npx wrangler secret put WHATSAPP_BUSINESS_ACCESS_TOKEN"
echo "  npx wrangler secret put WHATSAPP_PHONE_NUMBER_ID"
read -r -p "Secrets done? Press Enter to continue with deployment..."

echo
echo "=== DEPLOY BACKEND WORKER ==="
(cd "$BACKEND" && npx wrangler deploy)

echo
echo "=== BUILD + DEPLOY FRONTEND (Pages) ==="
(cd "$FRONTEND" && npm run build)
(cd "$FRONTEND" && npx wrangler pages deploy dist --project-name twinkle-hearts)

echo
echo "=== VERIFY ==="
npx wrangler d1 execute twinkle-hearts-db --remote --command "SELECT 'd1-ok';"
curl -sf "https://twinkle-hearts-api.dushmilan05.workers.dev/health" && echo

echo
echo "=== DEPLOYMENT COMPLETE ==="
echo "Custom domains (optional, later):"
echo "  1. Point app.twinklehearts.com at Pages, api.twinklehearts.com at the Worker."
echo "  2. Set CORS_ORIGIN in backend/wrangler.toml to https://app.twinklehearts.com"
echo "  3. Re-run the worker deploy step above."
