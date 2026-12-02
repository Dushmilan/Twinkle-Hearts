---
name: twinkle-prisma
description: Manage the Prisma schema, run/migrate the D1 and local SQLite databases, seed data, and generate the client for Twinkle-Hearts
license: MIT
compatibility: opencode
---

# Twinkle-Hearts Prisma & Database

Manage schema, migrations, seeding, and the Prisma client.

## When to use
- Changing the data model (add/alter models or fields).
- Creating or applying migrations.
- Seeding products or the admin user.
- Debugging DB access (D1 adapter, `getPrisma()`).

## Schema location
- `backend/prisma/schema.prisma` — single source of truth.
- Models: User, Session, Address, Wishlist, Product, Order, OrderItem, AdminLog.
- Monetary values are `Float` (LKR). Order IDs are UUIDs. Soft deletes via `isActive`.

## Local dev (SQLite)
```bash
npm run db:migrate --workspace=backend     # prisma migrate dev → backend/prisma/dev.db
npm run db:seed --workspace=backend        # 16 products (12 cards + 4 rangoli)
npm run db:seed:admin --workspace=backend  # admin user
npm run db:studio --workspace=backend      # prisma studio
```

## Production (Cloudflare D1)
```bash
npm run db:generate --workspace=backend    # regenerate client (D1 adapter)
# Fresh D1 only:
npx wrangler d1 migrations apply twinkle-hearts-db --remote   # applies backend/migrations/
# Pre-baseline live D1: NEVER run the above (CREATE TABLE fails — no journal).
# Align it once with backend/prisma/live-align-0002.sql (read its header first).
```
- D1 SQL mirror lives in `backend/migrations/` — keep in sync with Prisma migrations.
  Fresh envs start from `0001_baseline` (matches current `schema.prisma`).
- Pre-baseline live D1 drift is aligned with the manual one-off
  `backend/prisma/live-align-0002.sql` — read its header (snapshot first),
  never auto-apply.

## Prisma client access
- **Always** go through `getPrisma()` in `backend/src/lib/prisma.ts` (D1 adapter).
- Never instantiate `@prisma/client` directly; never use a raw Postgres client
  (Workers runtime has no Postgres driver).

## After schema changes
1. `npm run db:migrate --workspace=backend` (creates migration + updates client).
2. If prod FRESH D1: `npx wrangler d1 migrations apply twinkle-hearts-db --remote`.
   If prod live pre-baseline D1: manual `backend/prisma/live-align-0002.sql` (never auto-apply).
3. Re-run `graphify update .` to refresh the knowledge graph.

## Seeding
- `backend/prisma/seed.ts` — 16 products: 12 cards + 4 rangoli services (LKR prices).
- `backend/prisma/seed-admin.ts` — admin credentials (reads env).
- Do not hard-code secrets in seed files; use `.env` / `wrangler secret`.
