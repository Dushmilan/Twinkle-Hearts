# Admin subdomain — short design (Option B, single Pages project)

Date: 2026-12-02. Approach picked by human partner: B (one project, hostname-aware).

## Intent / why
Give admins their own `admin.*` entry point with login there, separate from the
shop, without running a second Pages project. For now it must work on
Pages-provided hostnames; once the real domain is confirmed, `admin.<domain>`
attaches to the same project with no code change.

## Goals
- On admin host (`admin.*`): admin-only shell. `/` redirects to `/admin`,
  `/login` is an admin sign-in that rejects non-ADMIN accounts, `/admin/*`
  routes work, shop routes do not exist.
- On shop host: current storefront unchanged; any `/admin*` visit redirects
  to the admin host (URL from env).
- Same API Worker serves both hosts (CORS allowlist, credentials kept).
- Light mode only, no dark mode; keep `productType` model, no
  occasion-category browsing.

## Non-goals / anti-goals
- No second Pages project, no shop/admin code split into packages.
- No changes to order pricing, WhatsApp checkout, or auth token format.
- Failure = admin reachable or usable from the shop host after the change,
  or shoppers able to sign in on the admin host as admins.

## Constraints found
- `backend/src/worker.ts` CORS uses a single `CORS_ORIGIN` string; must become
  a comma-separated allowlist with an origin callback.
- Single Pages project has a single `<project>.pages.dev` hostname, so two
  distinct pages.dev URLs don't exist until the custom domain lands. Until
  then admin-host behavior is verified via local override (`admin.localhost`
  / `?admin=1`) and optionally a Pages branch subdomain.
- Admin guard today is `AdminRoute` (role check) with `/login` redirecting
  ADMIN to `/admin`; hostname layer sits above this, it doesn't replace it.

## Approaches considered
- A. Two Pages projects (`shop` + `admin`), `VITE_APP_MODE` flag. True
  isolation, works on pages.dev today. Rejected: two projects to manage,
  against the explicit pick of B.
- B. One project, hostname-aware (picked). One deploy, dashboard-only step
  to add `admin.<domain>` later. Cost: shop+admin ship in one bundle
  (admin routes already lazy-loaded) and pre-domain testing needs an override.

## What the builder gets to do
- `frontend/src/utils/hostMode.ts`: `isAdminHost()` = hostname starts with
  `admin.` OR hostname in `VITE_ADMIN_HOSTNAMES` allowlist OR `?admin=1`
  override (local/dev only); `getAdminUrl()` from `VITE_ADMIN_URL`.
- `App.tsx`: split into `<ShopApp>` (current routes minus `/admin/*`, which
  redirect outward to admin host) and `<AdminApp>` (login + `/admin/*` only,
  shop chrome removed).
- Admin login: reuse `/login` UI copy adjusted ("Admin sign-in"), reject
  non-ADMIN after login with a clear error and logout.
- `backend/src/worker.ts` + `src/types.ts`: `CORS_ORIGIN` accepts
  comma-separated origins; origin callback echoes the request origin only if
  listed.
- `docs/deployment.md`: document Pages setup (same project, add
  `admin.<domain>` later), required env vars, local override.
- Tests: host-mode unit tests, admin-host redirect tests, CORS allowlist tests.
