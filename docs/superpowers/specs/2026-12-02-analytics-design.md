# Analytics — First-Party Event Pipeline Design

**Date:** 2026-12-02 (updated 2026-12-03 with builder-check fixes + failure-only logging)
**Status:** Final — proceeding on owner defaults (90-day retention, admin excluded); owner may still adjust constants
**Approach chosen:** A (first-party D1 pipeline) + Cloudflare Web Analytics as zero-code sanity check

## Intent and Why

Twinkle-Hearts admin stats today are 100% order-derived (`Order` / `OrderItem` / `Wishlist` in `adminService.getDashboardStats`). The owner is blind to everything before an order exists. This design adds one shared first-party event stream that answers all three questions the owner confirmed:

- (a) **Funnel drop-off** — where shoppers leak between landing and order, especially the login wall at `/checkout` and the WhatsApp handoff.
- (b) **Product interest vs. sales** — which cards get views / wishlist saves / cart adds but never convert.
- (c) **Traffic volume + sources** — visits, referrer, UTM campaign (e.g. Instagram vs. direct vs. Google).

One pipeline, read three ways — not three features.

## Goals

1. Capture an anonymous session funnel: `session_start → product_view → add_to_cart → checkout_start → order_placed (+ whatsapp_click)`.
2. Attribute product interest per `productId`: views, wishlist adds, cart adds, units sold.
3. Capture first-touch source per session: `referrer` host + `utm_source/medium/campaign` (query params on landing).
4. Join funnel to orders via `sessionId` stored on `Order` at creation.
5. Serve aggregates from `GET /api/admin/analytics` (date range `?from&to`, Colombo-day bucketing like existing stats) and render in `/admin` (extend `DashboardPage` + new Analytics section).
6. Work offline-first: queue events in `localStorage` when offline / failed, flush on reconnect; never break checkout if analytics fails.
7. CFWA enabled in Cloudflare dashboard as an independent visit counter (no code).

## Non-Goals

- No third-party analytics SDK (no PostHog / Plausible / GA4 script) in this phase.
- No per-user cross-device tracking, no fingerprinting, no IP storage.
- No real-time streaming dashboard (aggregates on request are enough).
- No payment-webhook or multi-currency work; no change to VAT / pricing logic.
- No automatic marketing actions (no abandoned-cart messages).

## Anti-Goals (what would make this a failure)

- Slowing down or breaking shop pages / checkout to record analytics.
- Shipping visitor behaviour to a third party without explicit consent.
- Storing PII (IP, full UA, exact URL with tokens) in the event table.
- Inflating numbers with admin traffic, bots, or double-counted retries.

## Constraints

- Hono on Workers: no Node built-ins, no filesystem; all DB via `getPrismaRepository()` (D1 adapter). New table needs **both** a Prisma migration (`backend/prisma/migrations/`) **and** a hand-written D1 mirror (`backend/migrations/`), same pattern as `0002_delivery-fields.sql`.
- CORS stays locked; analytics POST must accept the shop origin (and work without cookies — anonymous).
- Strict TS everywhere, no `any`; `npm run typecheck` + backend 365 / frontend 101 tests must stay green.
- Private-commercial repo: no data leaves our infra except aggregate CFWA counts.
- PWA offline-first: service worker + Dexie cart patterns already exist; analytics must follow the same queue-and-flush discipline.
- Rate limiting: order/auth endpoints are rate-limited; the anonymous events endpoint needs its own limiter + payload caps.

## Approaches Considered

### A. First-party event pipeline in D1 (CHOSEN)

New `AnalyticsEvent` table + `POST /api/analytics/events` (anonymous, rate-limited, zod-validated) + client batching helper + `GET /api/admin/analytics` aggregates + admin UI.

- Pros: data stays in-house; joins to orders per session; works offline; no third-party weight; lives in `/admin`.
- Cons: biggest build (schema ×2 mirrors, 2 endpoints, client helper, UI, tests); we own retention + bot filtering.

### B. First-party funnel + Cloudflare Web Analytics for traffic

CFWA (free, cookie-less toggle) for visits/pages/referrers; build only the commerce-event table for the funnel.

- Pros: less code; traffic reporting for free.
- Cons: traffic lives in Cloudflare dashboard, can't join per-session to funnel; still need most of A's funnel code anyway. Rejected as the *whole* solution, but CFWA is kept as a zero-code cross-check beside A.

### C. PostHog / Plausible / GA4

- Pros: fastest pretty funnel.
- Cons: third-party data sharing, script weight, ad-blocker loss, offline gaps, outside `/admin`. Rejected for a private-commercial LK store.

## Design (Approach A)

### Data model

New Prisma model `AnalyticsEvent`:

```prisma
model AnalyticsEvent {
  id        String   @id @default(uuid())
  sessionId String
  userId    String?
  event     String   // session_start | product_view | add_to_cart | wishlist_add | checkout_start | order_placed | whatsapp_click
  path      String?  // pathname only, max 200 chars, no query except utm-stripped key
  productId String?
  source    String?  // first-touch: direct | referrer-host | utm_source value, max 60
  campaign  String?  // utm_campaign, max 80
  createdAt DateTime @default(now())

  @@index([sessionId])
  @@index([event, createdAt])
  @@index([productId, event])
}
```

- No IP, no full UA, no raw referrer URL (host only). `userId` only when logged in.
- `Order` gains nullable `sessionId String?` so `order_placed` joins funnel → order.
- Retention: **90 days**, enforced by a daily Workers cron (`scheduled` handler) deleting `createdAt < 90d`. Keeps D1 small and matches the "no long-term visitor store" privacy stance. Single constant; owner may change to 30/180/indefinite with a one-line edit.
- Admin exclusion: **exclude ADMIN traffic at aggregation time** (extra `User`-role lookup for ADMIN ids; write path stays anonymous and fast). Client additionally skips `localhost` and `admin.*` hostnames and known bot UAs (heuristic v1, documented as such) so anonymous admin browsing and bots never reach the table.

### Client helper (`frontend/src/lib/analytics.ts`)

- Identity: long-lived `clientId` uuid in `localStorage` (`th_client`) + rotating `sessionId` (new uuid after 30 min inactivity). `source`/`campaign` first-touch captured per session: `document.referrer` host + `utm_source/medium/campaign` from landing URL. Documented limitation: `daily.sessions` = distinct `sessionId`s in range (approximation v1).
- `track(event, { productId?, path? })`: push to in-memory batch (cap 20 events, cap payload ~10KB); flush on batch-full, on `visibilitychange=hidden`, and on interval (~15s) via `fetch(..., { keepalive: true })`; on failure or offline, persist batch to `localStorage` queue and retry on `online` event.
- Fire-and-forget everywhere: wrapped in try/catch, never throws into UI code. No-ops when `fetch` unavailable (SSR/tests).
- Hook points: route-change listener for `session_start` (once per session) + `product_view` on `ProductDetailPage`; cart store for `add_to_cart` / `wishlist_add`; `CheckoutPage` mount for `checkout_start`; order success for `order_placed` + WhatsApp button click for `whatsapp_click`.

### Server

- `POST /api/analytics/events` — **anonymous** (no `authenticate`), but: dedicated per-IP rate-limit bucket (`ratelimit:analytics:<ip>`, higher threshold than the 5/15min order limiter since anonymous page-view traffic is bursty), zod schema (event enum, caps on lengths, max 20 events per request, overlong/invalid **rejects the whole batch with 400**). Writes via `createMany`-equivalent or D1-safe loop (builder's call). Returns `{ success: true, received: n }`. Idempotency not required (counts are approximate). Local-dev note: the limiter keys on `cf-connecting-ip`, which is `'unknown'` for all local traffic — tests must account for the shared bucket.
- `GET /api/admin/analytics?from&to` — behind `authenticate + requireAdmin`. Returns:
  ```ts
  {
    funnel: Array<{ event: string; sessions: number; prevStepSessions?: number }>,   // ORDERED drop-off: sessions at each step that also completed the previous step; falls back to independent counts past a row cap with UI disclosure
    sources: Array<{ source: string; sessions: number }>,
    products: Array<{ productId: string; productName: string; views: number; cartAdds: number; wishlistAdds: number; unitsSold: number }>,  // all four range-scoped; productName falls back to productId when the Product row is deleted
    daily: Array<{ date: string; sessions: number; orders: number }>  // Colombo-day buckets, zero-filled
  }
  ```
  Aggregation uses Prisma `groupBy` (`by: [event]`, `by: [source]`, `by: [productId, event]`, `_count`) with range-scoped `where: { createdAt: { gte, lte } }` — never the 10k-raw-fetch pattern (Workers CPU/memory). Reuse the Colombo `dayKey` bucketing from `getDashboardStats`. Exclude `CANCELLED` orders from `unitsSold`/`orders` (same rule as existing stats). Exclude ADMIN-user sessions.
- `Order` creation attaches `sessionId` (optional client-sent body field, validated uuid-or-null, never used for pricing, **excluded from `hashIdempotencyPayload`** so retries with/without a session don't 422). Thread through both the idempotent and non-idempotent branches of `orderRoutes.ts`.

### Logging (failure-only — never a second analytics store)

- Client flush failure (retries exhausted or offline queue full): one `console.warn('[analytics] flush failed', { queued, online })`. No event names, session id, or payload.
- Ingest rejection / write failure: malformed batch (400) and write failure (500) flow through the existing `errorHandler` with `requestId`, batch size, and error message. Rate-limit (429) keeps current limiter behaviour.
- Cron purge failure: `console.error` with cutoff date + error; silent on success.
- Admin aggregation failure: existing `errorHandler` path.
- Successful ingests, flushes, and purges log **nothing**. Success is judged from the table, not log lines.
- Known caveat: the worker's global `honoLogger()` prints an access line per request (path + status + duration, no body) including `/api/analytics/events`. Leave as-is, or filter that path if zero success lines are wanted. Logs live in Workers observability, never D1, and never carry name, phone, IP, or event payload.

### Admin UI

- Extend `DashboardPage`: new "Acquisition & Funnel" card section below "At a Glance" — funnel bar (same CSS-bar style as the existing order-funnel list), sources table, per-product interest table (views → cart → sold), daily sessions mini-chart reusing `RevenueChart` styling. Empty states mirror existing ones ("No visits in range").
- `shared/src/types/admin.ts`: extend `AdminStats` **or** add `AdminAnalytics` interface (builder's call; prefer separate interface to avoid bloating the existing stats query).

### Tests

- Backend: zod-schema tests (oversized batch, bad enum, overlong → whole-batch 400); route tests (anonymous 200, rate-limit 429, admin guard on GET); aggregation tests (ordered funnel conversion, CANCELLED excluded, ADMIN sessions excluded, Colombo bucketing, deleted-product name fallback).
- Frontend: helper tests (batching, offline queue, keepalive flush, first-touch parsing, 30-min session rotation, localhost/bot skip); hook-point tests minimal (track called on product view / checkout mount).

### Migration & deploy

1. Prisma migration `xxxx_analytics_events` + hand-written D1 mirror `backend/migrations/0003_analytics-events.sql` (+ `Order.sessionId` column in both).
2. Local `db:migrate`, seed dev, typecheck, both suites green.
3. Journal-align prod D1 if needed (same `0001_baseline` lesson), apply `0003` remotely, verify columns.
4. Deploy Worker, smoke-test `POST /api/analytics/events` + admin GET, then commit.

## What They Decided

- Approach A + CFWA sanity check (owner, 2026-12-02).
- Proceeding on recommended defaults: 90-day purge + ADMIN exclusion (owner said "Do", 2026-12-03). Both are single constants; owner may still adjust.
- Failure-only logging (owner, 2026-12-03): failures log via existing paths, successes log nothing.

## What's Left to the Builder

- Exact zod caps (lengths, batch size) within the limits above.
- `createMany` vs. loop for D1 writes (whichever the adapter supports cleanly).
- Whether analytics GET lives in `adminService.ts` or a new `analyticsService.ts` (prefer new file, my call).
- Cron wiring in `wrangler.toml` (`[triggers] crons`) + new `scheduled` export in `worker.ts` (none exists today) for the 90-day purge; test purge as a plain function since `wrangler dev` won't fire it.
- CFWA toggle is a dashboard click by the owner, not code.
