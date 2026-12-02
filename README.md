# Twinkle-Hearts

Proprietary greeting-card e-commerce PWA for the Sri Lankan market.
No payment gateway — checkout creates an order server-side and hands the
customer a pre-filled **WhatsApp** message to the store owner.

## Stack

| Layer | Tech |
|---|---|
| Frontend | React 18 + Vite 5 + TS, Tailwind, Zustand + Dexie (IndexedDB), `vite-plugin-pwa` (offline-first) |
| Backend | Hono on Cloudflare Workers, JWT (RS256, `jose`), Zod validation |
| Database | Prisma + SQLite locally (`backend/prisma/dev.db`); Cloudflare D1 in prod |
| Cache/sessions | Cloudflare KV (`getCacheRepository`); Redis (docker) for local dev |
| Images | Cloudflare R2, magic-byte validated uploads |
| Shared | `shared/` workspace — types, Zod validators, constants (single source of truth) |

Currency is **LKR only**; **18% VAT** is applied server-side at order creation.
Order IDs are UUIDs. There is no payment state machine beyond
`PENDING_WHATSAPP_CONFIRMATION` (owner confirms manually on WhatsApp).

## Monorepo layout

```
twinkle-hearts/
├── shared/        # @twinkle-hearts/shared — types, constants, zod validators
├── backend/       # @twinkle-hearts/backend — Hono API (Workers + D1)
│   ├── prisma/    # schema.prisma, migrations/, seeds, live-align-0002.sql
│   └── migrations/ # D1 mirror for `wrangler d1 migrations apply`
├── frontend/      # @twinkle-hearts/frontend — React PWA (Vite + Tailwind + Zustand)
├── docs/          # deployment.md (local vs Cloudflare prod)
└── .opencode/    # agents, skills (twinkle-deploy, twinkle-prisma, twinkle-testing)
```

## Commands (repo root, npm workspaces)

```bash
npm install                       # install all workspaces
npm run dev                       # concurrently: backend (wrangler dev) + frontend (vite)
npm run build                     # frontend (tsc + vite) + backend (prisma generate + tsc)
npm run test --workspace=backend -- --run    # backend vitest (234 tests)
npm run test --workspace=frontend -- --run   # frontend vitest (87 tests)
npm run lint                      # eslint, both workspaces
npm run typecheck                 # tsc --noEmit, both workspaces
```

> Never run bare `npm run test --workspace=X` — vitest starts in watch mode and
> hangs. Always append `-- --run`. Never run raw `tsc`; use `typecheck`.

### Backend DB

```bash
npm run db:migrate --workspace=backend      # prisma migrate dev (local sqlite)
npm run db:migrate:prod --workspace=backend # prisma migrate deploy (D1)
npm run db:seed --workspace=backend         # 16 products (12 cards + 4 rangoli services)
npm run db:seed:admin --workspace=backend   # admin user (reads env)
npm run db:studio --workspace=backend       # prisma studio
```

Fresh environments start from `backend/prisma/migrations/0001_baseline/`.
Live-D1 drift (pre-baseline `stock` column / `UNIQUE(sku)`) is aligned with the
manual one-off `backend/prisma/live-align-0002.sql` — see its header. Keep
`backend/migrations/` in sync with Prisma migrations for
`wrangler d1 migrations apply`.

## Deploy (Cloudflare)

```bash
./deploy-cloudflare.sh        # full reference flow (Linux/macOS)
```

Backend Worker + D1 + KV + R2; frontend on Pages (same-origin `/api` via
`frontend/public/_worker.js` service binding, so `VITE_API_URL` stays empty).
Details: `docs/deployment.md`. Prod health:
`https://twinkle-hearts-api.dushmilan05.workers.dev/health`.

## Key files

| Concern | File |
|---|---|
| Backend entry | `backend/src/worker.ts` |
| Frontend entry | `frontend/src/main.tsx`, `frontend/src/App.tsx` |
| Checkout flow | `backend/src/lib/order-intake/` (pricing, WhatsApp formatter) |
| Cart store | `frontend/src/store/cartStore.ts` (+ `cart-db.ts`, `cart-sync.ts`) |
| API client | `frontend/src/api/http-client.ts` |
| Auth middleware | `backend/src/middleware/auth.ts` (role from session cache, never JWT) |

## Conventions

- Conventional commits (`feat/fix/docs/style/refactor/test/chore/perf/ci/build/revert`);
  short hyphenated branch names.
- Strict TS everywhere, no `any` in committed code. Functional components + hooks.
- Hono middleware order: `requestId` → `rateLimiter` → `auth` → `validation` → handler.
- **Security must-nots:** never trust client prices/totals (recompute from `Product`
  rows); never commit `.env`/keys; CORS locked to prod origin; rate-limit auth + orders.
- Session workflow: read `PROGRESS.md` at session start, update it at session end.

## License and confidentiality

Private commercial project. All code and business logic confidential — no public
repos, no portfolios, no disclosure without written permission.
See `AGENTS.md` (agent instructions) and `CONTEXT.md` (domain context).

---

**© 2026 Twinkle-Hearts. All Rights Reserved.**
