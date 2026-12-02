# Admin Subdomain (hostname-aware) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** One Pages deploy serves shop and admin by hostname, with admin login living on the `admin.*` host.

**Architecture:** Add a `hostMode` util (hostname + env allowlist + `?admin=1` dev override); split `App.tsx` into Shop/Admin shells with outward redirects; make admin login reject non-ADMIN roles; widen Worker CORS to a comma-separated allowlist.

**Tech Stack:** React 18 + Vite + TS (strict, no `any`), react-router-dom, Hono `cors`, Vitest + Testing Library.

**Spec:** `docs/superpowers/specs/2026-12-02-admin-subdomain-design.md`

## Global Constraints

- Light mode only; no dark mode added.
- Keep `productType` (`card`/`service`) model; no occasion-category browsing.
- Single Cloudflare Pages project; later attach `admin.<domain>` with no code change.
- Worker CORS keeps `credentials: true`; echo back request origin only if allowlisted.
- Strict TypeScript everywhere; `npm run typecheck` clean per workspace.
- Conventional commits (`feat/fix/docs/...`); short hyphenated branches.

## Review Focus

- Uppercase or trailing-dot hostname (`ADMIN.Example.COM.`) still resolves to the same mode a reasonable person expects — pinned in Task 1 tests.
- `CORS_ORIGIN` entries with surrounding spaces or trailing slash still match the bare origin — pinned in Task 2 tests.
- Requests with no `Origin` header (curl, health checks) are not broken by the allowlist — pinned in Task 2 tests.
- `?admin=1` override never activates on a production shop hostname — pinned in Task 1 tests.
- An authenticated non-ADMIN user landing on the admin host sees a clear rejection, not an infinite login redirect — pinned in Task 4 tests.

---

### Task 1: Host-mode detection util

**Files:**
- Create: `frontend/src/utils/hostMode.ts`
- Test: `frontend/src/utils/__tests__/hostMode.test.ts`

**Interfaces:**
- Consumes: `import.meta.env.VITE_ADMIN_URL`, `VITE_SHOP_URL`, `VITE_ADMIN_HOSTNAMES` (comma-separated, optional), `window.location`.
- Produces: `isAdminHost(hostname?: string, search?: string) => boolean`, `getAdminUrl() => string`, `getShopUrl() => string` — used by Tasks 3 and 4.

- [ ] **Step 1: Write the failing test**

```ts
describe('hostMode', () => {
  it('treats admin.* hostnames as admin', () => {
    expect(isAdminHost('admin.twinkle-hearts.pages.dev')).toBe(true);
  });
  it('treats shop hostnames as shop', () => {
    expect(isAdminHost('twinkle-hearts.pages.dev')).toBe(false);
  });
  it('normalizes case and trailing dot', () => {
    expect(isAdminHost('ADMIN.Example.COM.')).toBe(true);
  });
  it('ignores ?admin=1 on production hosts', () => {
    expect(isAdminHost('twinkle-hearts.pages.dev', '?admin=1')).toBe(false);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm run test --workspace=frontend -- --run src/utils/__tests__/hostMode.test.ts`
Expected: FAIL with "isAdminHost not defined / no such file".

- [ ] **Step 3: Implement `isAdminHost`, `getAdminUrl`, `getShopUrl` in `frontend/src/utils/hostMode.ts`**

Rule: lowercase + strip trailing dot + port; true if first label is `admin`, or hostname is in `VITE_ADMIN_HOSTNAMES`; `?admin=1` override only when hostname is `localhost`/loopback. `getAdminUrl()` returns `VITE_ADMIN_URL` or falls back to same-origin.

- [ ] **Step 4: Run test to verify it passes**

Run: `npm run test --workspace=frontend -- --run src/utils/__tests__/hostMode.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add frontend/src/utils/hostMode.ts frontend/src/utils/__tests__/hostMode.test.ts
git commit -m "feat(admin): add hostname-aware host mode detection"
```

### Task 2: Worker CORS allowlist

**Files:**
- Modify: `backend/src/worker.ts:17-20`
- Modify: `backend/src/types.ts:9` (document comma-separated)
- Test: `backend/src/routes/__tests__/cors-origins.test.ts`

**Interfaces:**
- Consumes: `c.env.CORS_ORIGIN` as comma-separated string (existing single value keeps working).
- Produces: CORS `origin` callback that echoes listed origins, used by all `/api/*` and `/images` callers.

- [ ] **Step 1: Write the failing test**

```ts
it('allows the admin host alongside the shop host', async () => {
  const res = await app.request('/health', { headers: { Origin: 'https://admin.example.com' } });
  expect(res.headers.get('access-control-allow-origin')).toBe('https://admin.example.com');
});
it('rejects unlisted origins and tolerates spaces/trailing slash in config', ...)
it('does not break requests without an Origin header', ...)
```

(Configure test env `CORS_ORIGIN` to `'https://shop.example.com, https://admin.example.com/'`.)

- [ ] **Step 2: Run test to verify it fails**

Run: `npm run test --workspace=backend -- --run src/routes/__tests__/cors-origins.test.ts`
Expected: FAIL — admin origin not echoed.

- [ ] **Step 3: Implement allowlist parsing in `backend/src/worker.ts`**

Split `CORS_ORIGIN` on `,`, trim, strip trailing `/`; origin callback returns the request origin only if in the set, else `null`. Keep `credentials: true`.

- [ ] **Step 4: Run test to verify it passes**

Run: `npm run test --workspace=backend -- --run src/routes/__tests__/cors-origins.test.ts`
Expected: PASS, plus existing backend suite still green.

- [ ] **Step 5: Commit**

```bash
git add backend/src/worker.ts backend/src/types.ts backend/src/routes/__tests__/cors-origins.test.ts
git commit -m "feat(api): allowlist CORS origins for shop and admin hosts"
```

### Task 3: Split App shells by hostname

**Files:**
- Modify: `frontend/src/App.tsx:29-151`
- Test: `frontend/src/__tests__/hostRouting.test.tsx`

**Interfaces:**
- Consumes: `isAdminHost`, `getAdminUrl`, `getShopUrl` from Task 1; existing `AdminRoute`, page components unchanged.
- Produces: `<ShopApp>` (shop routes; `/admin*` renders outward redirect to admin host) and `<AdminApp>` ( `/login` + `/admin/*` only; `/` redirects to `/admin`).

- [ ] **Step 1: Write the failing test**

```tsx
it('redirects /admin on the shop host to the admin host', ...);
it('redirects / to /admin on the admin host', ...);
it('does not register shop routes on the admin host', ...);
```

(Mock `hostMode` hostname per case; assert on rendered redirect anchor/location.)

- [ ] **Step 2: Run test to verify it fails**

Run: `npm run test --workspace=frontend -- --run src/__tests__/hostRouting.test.tsx`
Expected: FAIL — single-shell App serves `/admin` on shop host.

- [ ] **Step 3: Implement `ShopApp`/`AdminApp` split in `frontend/src/App.tsx`**

Top-level `AppRoutes` branches once on `isAdminHost()`. Shop shell keeps all current routes except `/admin/*` becomes `<Navigate to={adminUrl + path} />` via full-page redirect. Admin shell contains only `/login` and `/admin/*` plus `NotFound`.

- [ ] **Step 4: Run test to verify it passes**

Run: `npm run test --workspace=frontend -- --run src/__tests__/hostRouting.test.tsx`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add frontend/src/App.tsx frontend/src/__tests__/hostRouting.test.tsx
git commit -m "feat(admin): split shop and admin shells by hostname"
```

### Task 4: Admin-only login on the admin host

**Files:**
- Modify: `frontend/src/pages/Auth/LoginPage.tsx:18-65,117-122`
- Test: extend `frontend/src/pages/Auth/__tests__/LoginPage.test.tsx`

**Interfaces:**
- Consumes: `isAdminHost` from Task 1, `useAuthStore` user role.
- Produces: admin-host login that signs out + shows "This sign-in is for admins" for non-ADMIN roles; shop-host behavior unchanged.

- [ ] **Step 1: Write the failing test**

```tsx
it('rejects non-admin accounts on the admin host', async () => {
  mockHostname('admin.example.com');
  mockLoginResolves({ user: { role: 'CUSTOMER' } });
  // submit form -> expect "This sign-in is for admins" and no navigation to /admin
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm run test --workspace=frontend -- --run src/pages/Auth/__tests__/LoginPage.test.tsx`
Expected: FAIL — customer login navigates to `/` instead of rejecting.

- [ ] **Step 3: Implement admin guard in `LoginPage.tsx`**

After `login()`, read role from store: on admin host, if role !== `ADMIN`, call logout/clear, show error, stay on page. Copy: heading stays "Welcome Back", subcopy becomes "Admin sign-in" on admin host only.

- [ ] **Step 4: Run test to verify it passes**

Run: `npm run test --workspace=frontend -- --run src/pages/Auth/__tests__/LoginPage.test.tsx`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add frontend/src/pages/Auth/LoginPage.tsx frontend/src/pages/Auth/__tests__/LoginPage.test.tsx
git commit -m "feat(admin): reject non-admin logins on admin host"
```

### Task 5: Env wiring, docs, verification

**Files:**
- Modify: `frontend/.env.example`, `backend/wrangler.toml:25`, `docs/deployment.md:1-19`

**Interfaces:**
- Consumes: `VITE_ADMIN_URL`, `VITE_SHOP_URL`, `VITE_ADMIN_HOSTNAMES`, `CORS_ORIGIN` names from Tasks 1–2.
- Produces: documented Pages + local setup any engineer can follow.

- [ ] **Step 1: Update `.env.example` files and `docs/deployment.md`**

Frontend example gains `VITE_ADMIN_URL`, `VITE_SHOP_URL`, `VITE_ADMIN_HOSTNAMES`; wrangler comment shows comma-separated `CORS_ORIGIN`; deployment doc gains "Admin subdomain (single project)" section: attach `admin.<domain>` to same Pages project, set both origins in Worker env, local override via `admin.localhost:5173` or `?admin=1`.

- [ ] **Step 2: Run full verification**

Run: `npm run typecheck --workspace=frontend`, `npm run typecheck --workspace=backend`, `npm run test --workspace=frontend -- --run`, `npm run test --workspace=backend -- --run`
Expected: typechecks clean; frontend + backend suites green.

- [ ] **Step 3: Commit**

```bash
git add frontend/.env.example backend/wrangler.toml docs/deployment.md
git commit -m "docs(admin): document admin subdomain setup"
```
