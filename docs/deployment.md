# Deployment Architecture

## Frontend → Backend Communication

### Local Development
- **Vite proxy** in `frontend/vite.config.ts` forwards `/*/api` requests from `localhost:5173` → `localhost:8787`
- No CORS issues (same-origin via proxy)
- No env vars needed — run `npm run dev` from root to start both

### Production (Cloudflare)
- **Pages** builds from `frontend/` directory
- `VITE_API_URL` env var (set in Pages dashboard) = `https://twinkle-hearts-api.dushmilan05.workers.dev`
- React app makes direct fetch calls to the Worker URL
- **Worker CORS** (`backend/wrangler.toml`): `CORS_ORIGIN = "https://twinkle-hearts.pages.dev"`

### Admin subdomain (single project, hostname-aware)
- Same Pages project serves shop and admin: hostnames starting with `admin.`
  (or listed in `VITE_ADMIN_HOSTNAMES`) render the admin-only shell — `/login`
  becomes admin sign-in (rejects non-ADMIN accounts), `/` goes to `/login`
  (authenticated admins continue to `/admin`).
- The shop host has no `/admin/*` routes; visits redirect out to `VITE_ADMIN_URL`.
- Setup: attach `admin.<domain>` as a custom domain on the same Pages project,
  set `VITE_ADMIN_URL` / `VITE_SHOP_URL` in the Pages dashboard, and add both
  origins to the Worker `CORS_ORIGIN` allowlist
  (`"https://shop.example.com, https://admin.example.com"`).
- Local testing: open `http://admin.localhost:5173` (add `127.0.0.1 admin.localhost`
  to hosts) or append `?admin=1` on localhost.

### Troubleshooting
- 405 on `/api/*` → Pages has no handler for the route (check build config)
- CORS error → Worker CORS_ORIGIN doesn't match the frontend origin
- 404 on Worker routes → Worker not deployed or route not matching
