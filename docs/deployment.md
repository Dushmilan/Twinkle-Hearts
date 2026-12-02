# Deployment Architecture

## Frontend → Backend Communication

### Local Development
- **Vite proxy** in `frontend/vite.config.ts` forwards `/api` requests from `localhost:5173` → `localhost:8787`
- No CORS issues (same-origin via proxy)
- No env vars needed — run `npm run dev` from root to start both

### Production (Cloudflare)

- **Pages** builds from `frontend/` directory.
- **Same-origin API (default):** `VITE_API_URL` empty → `/api/*` and `/images/*`
  are proxied to the Worker via the service binding in
  `frontend/public/_worker.js`. No CORS involved.
- **Direct Worker URL (opt-in):** set `VITE_API_URL` (Pages dashboard) =
  `https://twinkle-hearts-api.dushmilan05.workers.dev` → React calls the Worker
  directly; then **Worker CORS** (`backend/wrangler.toml`):
  `CORS_ORIGIN` must match the Pages origin.
- Full flow: `./deploy-cloudflare.sh` (auth, D1 migrations, secrets, Worker +
  Pages deploy, `/health` check).

### Troubleshooting
- 405 on `/api/*` → Pages has no handler for the route (check build config)
- CORS error → Worker CORS_ORIGIN doesn't match the frontend origin
- 404 on Worker routes → Worker not deployed or route not matching

## Database migrations

- Source of truth: `backend/prisma/schema.prisma`.
- Fresh D1 only: `backend/migrations/0001_baseline.sql`
  via `npx wrangler d1 migrations apply twinkle-hearts-db --remote`
  (locally: `prisma migrate deploy` applies `backend/prisma/migrations/`).
  `deploy-cloudflare.sh` auto-applies the baseline ONLY when the remote DB
  has no tables yet — a populated D1 is skipped, never force-migrated.
- Pre-baseline live D1 carries `Product.stock` + `UNIQUE(sku)`; align with the
  manual one-off `backend/prisma/live-align-0002.sql` (snapshot live first —
  see its header). Never put it in a tracked migrations dir.
