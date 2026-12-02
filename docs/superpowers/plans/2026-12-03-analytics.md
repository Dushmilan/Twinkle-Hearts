# Analytics Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship the first-party analytics pipeline (anonymous event ingest, ordered funnel + source + product aggregates, 90-day purge, admin UI) from the approved design.

**Architecture:** New `AnalyticsEvent` table + `Order.sessionId` join; anonymous batched `POST /api/analytics/events` with its own rate-limit bucket; new `analyticsService.ts` for `groupBy` aggregates + purge; `GET /api/admin/analytics` behind admin guard; fire-and-forget client helper with offline queue; new admin UI section reusing existing chart styles.

**Tech Stack:** Hono + Prisma (D1 adapter) + Workers cron, Zod, React 18 + Vite + TS strict, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-02-analytics-design.md`

## Global Constraints

- Workers runtime: no Node built-ins, no filesystem; all DB through `getPrismaRepository()`.
- Every schema change needs BOTH a Prisma migration (`backend/prisma/migrations/`) AND a hand-written D1 mirror (`backend/migrations/`).
- Strict TypeScript everywhere, no `any`; `npm run typecheck` clean per workspace.
- Never trust client data for pricing; `sessionId` is validated uuid-or-null and never enters pricing or the idempotency hash.
- No PII in events: no IP, no full UA, no raw referrer URL (host only, caps enforced).
- Analytics must never break shop/checkout: client helper is fire-and-forget (try/catch, no-throw); server failures flow through existing `errorHandler`.
- Failure-only logging: successes silent; failures via `errorHandler` / `console.warn` / `console.error` only, never with PII or payloads.
- Conventional commits; short hyphenated branches; do NOT push unless explicitly asked.

## Review Focus

- Bot flood with rotating sessionIds inflates `session_start` — expect bot-UA + `localhost`/`admin.*` events to never reach the table (client skip, pinned in Task 5 tests).
- Oversized batch (21 events or >10KB or 300-char path) — expect whole-batch 400, nothing written (pinned in Task 2 tests).
- Offline order then reconnect: queued events flush without duplicates breaking counts — expect queue drains once on `online` (pinned in Task 5 tests).
- Funnel steps arriving out of order (e.g. `checkout_start` without prior `add_to_cart` in range) — expect ordered conversion to count it at its step but not as converted from the missing prior step (pinned in Task 4 tests).
- Product deleted after views: interest row still renders with `productId` as name — expect fallback, no crash (pinned in Task 4 tests).

---

### Task 1: Schema + dual migrations

**Files:**
- Modify: `backend/prisma/schema.prisma`
- Create: `backend/prisma/migrations/20261203_analytics_events/migration.sql`
- Create: `backend/migrations/0003_analytics-events.sql`
- Test: `backend/src/lib/__tests__/analytics-schema.test.ts` (or extend nearest prisma smoke test if one exists)

**Interfaces:**
- Consumes: nothing (foundation).
- Produces: `AnalyticsEvent { id, sessionId, userId?, event, path?, productId?, source?, campaign?, createdAt }`, `Order.sessionId: string | null`; D1 mirror columns match Prisma exactly.

- [ ] **Step 1: Write the failing test** — assert `prisma.analyticsEvent` delegate exists and `Order` accepts `sessionId`; assert D1 mirror file contains `CREATE TABLE "AnalyticsEvent"` + `ALTER TABLE "Order" ADD COLUMN "sessionId"`.
- [ ] **Step 2: Run it to verify it fails** — Run: `npm run test --workspace=backend -- --run src/lib/__tests__/analytics-schema.test.ts` Expected: FAIL (delegate/columns missing).
- [ ] **Step 3: Implement** — add the Prisma model (indexes on `[sessionId]`, `[event, createdAt]`, `[productId, event]`) + `sessionId String?` on `Order`; generate Prisma migration; hand-write the D1 mirror (`REAL`→`TEXT` types per existing mirrors, `DATETIME` for dates).
- [ ] **Step 4: Run tests + typecheck** — Run: `npm run test --workspace=backend -- --run src/lib/__tests__/analytics-schema.test.ts` Expected: PASS; then `DATABASE_URL=file:./prisma/dev.db npm run db:migrate --workspace=backend` Expected: applies cleanly locally.
- [ ] **Step 5: Commit** — `git add backend/prisma backend/migrations backend/src/lib/__tests__/analytics-schema.test.ts && git commit -m 'feat(analytics): add AnalyticsEvent table and Order.sessionId'`

### Task 2: Anonymous ingest endpoint + rate limit

**Files:**
- Create: `backend/src/routes/analyticsRoutes.ts`
- Modify: `backend/src/middleware/rateLimiter.ts` (add `analyticsRateLimit`)
- Modify: `backend/src/worker.ts` (mount `/api/analytics`)
- Test: `backend/src/routes/__tests__/analyticsRoutes.test.ts`

**Interfaces:**
- Consumes: `AnalyticsEvent` delegate from Task 1.
- Produces: `POST /api/analytics/events` (anonymous, `{ events: [...] }` → `{ success: true, received: n }`); `analyticsRateLimit(c, next)` exported from `rateLimiter.ts`.

- [ ] **Step 1: Write the failing tests**
```ts
// 200 on valid batch of 2 (anonymous, no auth header)
// 400 whole batch on: bad enum member; 21 events; path > 200 chars; source > 60 chars
// 429 when bucket exceeded (mock KV counter)
// nothing written on 400 (count stays 0)
```
- [ ] **Step 2: Run to verify they fail** — Run: `npm run test --workspace=backend -- --run src/routes/__tests__/analyticsRoutes.test.ts` Expected: FAIL (route 404).
- [ ] **Step 3: Implement** — zod schema: `event` enum of the 7 events, `sessionId` uuid, `userId` uuid-or-null optional, `path` ≤200 optional, `productId` string ≤100 optional, `source` ≤60 optional, `campaign` ≤80 optional, array 1–20; `analyticsRateLimit` with own `ratelimit:analytics:<ip>` bucket (higher than order's 5/15min — 60/15min); handler validates whole batch, writes via `createMany`-or-loop (whichever the D1 adapter supports), returns `{ success: true, received }`; mount in `worker.ts` WITHOUT `authenticate`.
- [ ] **Step 4: Run tests + typecheck** — Run: same test file Expected: PASS; `npm run typecheck --workspace=backend` Expected: clean.
- [ ] **Step 5: Commit** — `git add backend/src/routes/analyticsRoutes.ts backend/src/middleware/rateLimiter.ts backend/src/worker.ts backend/src/routes/__tests__/analyticsRoutes.test.ts && git commit -m 'feat(analytics): add anonymous event ingest with rate limit'`

### Task 3: Order `sessionId` plumbing

**Files:**
- Modify: `backend/src/middleware/validation.ts` (`orderCreationSchema` + `validateOrder`)
- Modify: `backend/src/routes/orderRoutes.ts` (both idempotent + non-idempotent branches)
- Test: `backend/src/routes/__tests__/orderRoutes.test.ts` (extend) or `orders-idempotency.test.ts`

**Interfaces:**
- Consumes: `Order.sessionId` column (Task 1), `validateOrder` context keys.
- Produces: `c.get('sessionId'): string | null` available to both order branches; `hashIdempotencyPayload` input UNCHANGED (sessionId excluded).

- [ ] **Step 1: Write the failing tests**
```ts
// order created with sessionId '<uuid>' stores it; order without it stores null
// invalid sessionId ('not-a-uuid') → 400, no order created
// same body ± sessionId under one Idempotency-Key replays (no 422)
```
- [ ] **Step 2: Run to verify they fail** — Run: `npm run test --workspace=backend -- --run src/routes/__tests__/orderRoutes.test.ts` Expected: FAIL (unknown field / not stored).
- [ ] **Step 3: Implement** — add `sessionId: z.string().uuid().nullish()` to `orderCreationSchema`; `c.set('sessionId', input.sessionId ?? null)`; pass into `createOrder` data in both branches; do NOT add to `IdempotencyRequestPayload`.
- [ ] **Step 4: Run tests** — Run: order route + idempotency suites Expected: PASS.
- [ ] **Step 5: Commit** — `git add backend/src/middleware/validation.ts backend/src/routes/orderRoutes.ts backend/src/routes/__tests__/ && git commit -m 'feat(analytics): attach sessionId to orders outside idempotency hash'`

### Task 4: Aggregation service + admin GET + purge cron

**Files:**
- Create: `backend/src/services/analyticsService.ts`
- Modify: `backend/src/routes/adminRoutes.ts` (`GET /stats/analytics` or `/analytics`)
- Modify: `backend/src/worker.ts` (add `scheduled` export), `backend/wrangler.toml` (`[triggers] crons = ["0 3 * * *"]`)
- Test: `backend/src/services/__tests__/analyticsService.test.ts`, extend `backend/src/routes/__tests__/adminRoutes.test.ts`

**Interfaces:**
- Consumes: `AnalyticsEvent` rows, ADMIN user ids (via `prisma.user.findMany({ where: { role: 'ADMIN' }, select: { id: true } })`).
- Produces: `getAnalytics(env, { from, to })` (return shape later named `AdminAnalytics` in Task 6); `purgeAnalyticsOlderThan(env, cutoffDays: number): Promise<number>`; `GET /api/admin/analytics?from&to` (admin-guarded).

- [ ] **Step 1: Write the failing tests**
```ts
// funnel: 3 sessions session_start, 2 reach add_to_cart in order, 1 skips straight to checkout_start → funnel counts ordered conversion correctly
// CANCELLED order excluded from unitsSold/orders
// ADMIN-user sessions excluded; deleted-product row falls back to productId name
// Colombo bucketing: UTC-late event lands on correct Asia/Colombo date
// purge: deletes only rows older than 90d, returns count
// route: 401 without auth, 403 non-admin, 200 admin
```
- [ ] **Step 2: Run to verify they fail** — Run: `npm run test --workspace=backend -- --run src/services/__tests__/analyticsService.test.ts` Expected: FAIL (module missing).
- [ ] **Step 3: Implement `getAnalytics`** — range-scoped `groupBy` queries only (`by: [event]`, `by: [source]`, `by: [productId, event]`); ordered funnel via per-session event sets (cap: past 50k sessions in range fall back to independent counts + `approximate: true` flag); reuse Colombo `dayKey` bucketing; zero-fill days.
- [ ] **Step 4: Implement `purgeAnalyticsOlderThan` + wiring** — `deleteMany({ where: { createdAt: { lt: cutoff } } })`, returns count, `console.error` only on failure; `scheduled` export calls it with 90; `[triggers] crons` daily.
- [ ] **Step 5: Implement route** — `router.get('/analytics', ...)` after existing `/stats`, parses `from`/`to` (slice 30, same as `/stats`), returns `{ success: true, data }`.
- [ ] **Step 6: Run tests + typecheck** — Run: both test files Expected: PASS; typecheck clean.
- [ ] **Step 7: Commit** — `git add backend/src/services/analyticsService.ts backend/src/routes/adminRoutes.ts backend/src/worker.ts backend/wrangler.toml backend/src/services/__tests__/analyticsService.test.ts && git commit -m 'feat(analytics): add aggregates endpoint and retention purge'`

### Task 5: Client helper + hook points

**Files:**
- Create: `frontend/src/lib/analytics.ts`
- Modify: `frontend/src/App.tsx` (route listener), `frontend/src/pages/Product/ProductDetailPage.tsx`, `frontend/src/store/cartStore.ts`, `frontend/src/pages/Checkout/CheckoutPage.tsx`, `frontend/src/pages/OrderSuccess/OrderSuccessPage.tsx`, `frontend/src/api/index.ts` (send `sessionId` on order create)
- Test: `frontend/src/lib/__tests__/analytics.test.ts`

**Interfaces:**
- Consumes: `POST /api/analytics/events` (Task 2); exports `track(event, opts?)`, `getSessionId()`, `flushAnalytics()` for tests.
- Produces: batched keepalive events with per-session first-touch; `sessionId` included in order-create body.

- [ ] **Step 1: Write the failing tests**
```ts
// batches 3 tracks into 1 fetch; flushes on visibilitychange hidden
// offline: fetch rejects → queue persists to localStorage, drains once on online
// first-touch: parses utm_source + referrer host once per session
// session rotates after 30min inactivity
// localhost + bot UA → track() no-ops (no fetch)
```
- [ ] **Step 2: Run to verify they fail** — Run: `npm run test --workspace=frontend -- --run src/lib/__tests__/analytics.test.ts` Expected: FAIL (module missing).
- [ ] **Step 3: Implement helper** — `th_client` + rotating `th_session` in `localStorage`; batch cap 20 / ~10KB; flush on full + 15s interval + `visibilitychange`; `keepalive: true` fetch; failure → `localStorage` queue retry on `online`; `console.warn` only when queue full/dropped; try/catch no-throw everywhere.
- [ ] **Step 4: Wire hook points** — route listener `session_start` + `product_view`; cart `add_to_cart` / `wishlist_add`; checkout mount `checkout_start`; success `order_placed` + WhatsApp click `whatsapp_click`; order-create body gains `sessionId: getSessionId()`.
- [ ] **Step 5: Run tests + typecheck** — Run: helper suite Expected: PASS; `npm run typecheck --workspace=frontend` clean.
- [ ] **Step 6: Commit** — `git add frontend/src/lib/analytics.ts frontend/src/lib/__tests__/analytics.test.ts frontend/src/App.tsx frontend/src/pages frontend/src/store frontend/src/api && git commit -m 'feat(analytics): add client event helper and hook points'`

### Task 6: Shared types + admin UI

**Files:**
- Modify: `shared/src/types/admin.ts` (add `AdminAnalytics`), re-export if needed
- Modify: `frontend/src/api/index.ts` (`admin.analytics(params)`), `frontend/src/pages/Admin/DashboardPage.tsx`
- Test: `frontend/src/pages/Admin/__tests__/DashboardAnalytics.test.tsx` (or extend existing dashboard test)

**Interfaces:**
- Consumes: `GET /api/admin/analytics` (Task 4), `AdminAnalytics` type.
- Produces: "Acquisition & Funnel" section in dashboard (funnel bars, sources table, product interest table, daily sessions mini-chart, empty states).

- [ ] **Step 1: Write the failing tests** — renders funnel bars from mocked `admin.analytics` response; empty state "No visits in range" when all arrays empty; `approximate` fallback shows disclosure text.
- [ ] **Step 2: Run to verify they fail** — Run: `npm run test --workspace=frontend -- --run src/pages/Admin/__tests__/DashboardAnalytics.test.tsx` Expected: FAIL.
- [ ] **Step 3: Implement** — `AdminAnalytics` interface matching Task 4 return; `api.admin.analytics({from,to})`; UI section below "At a Glance" reusing `RevenueChart` styling + existing funnel-bar CSS; `?from&to` range shared with existing stats fetch.
- [ ] **Step 4: Run tests + lint** — Run: dashboard suite Expected: PASS; `npx eslint src/pages/Admin/DashboardPage.tsx src/api/index.ts` Expected: 0 errors.
- [ ] **Step 5: Commit** — `git add shared/src/types/admin.ts frontend/src/api/index.ts frontend/src/pages/Admin/ && git commit -m 'feat(analytics): show funnel and sources in admin dashboard'`

### Task 7: Deploy verification (NOT a code task — run in order, stop on red)

**Files:** none (live D1 + Worker only).

- [ ] **Step 1: Local migrate + full suites** — Run: `DATABASE_URL=file:./prisma/dev.db npm run db:migrate --workspace=backend`, `npm run typecheck`, `npm run test --workspace=backend -- --run`, `npm run test --workspace=frontend -- --run` Expected: all green.
- [ ] **Step 2: Apply `0003` remotely** — journal-align if prod journal lacks baseline (same `0001_baseline` lesson), `npx wrangler d1 migrations apply twinkle-hearts-db --remote`, verify `AnalyticsEvent` + `Order.sessionId` via `PRAGMA table_info`.
- [ ] **Step 3: Deploy + smoke test** — `npm run deploy --workspace=backend`; `curl /health`; anonymous `POST /api/analytics/events` (expect 200); authenticated `GET /api/admin/analytics` (expect funnel JSON); confirm no success logs beyond `honoLogger` access lines.
- [ ] **Step 4: Commit nothing; report** — no code commit; report Worker version + smoke results. Do NOT push `production` unless explicitly asked.
