# PROGRESS.md

Session log. Read at session start, update at session end (or after major changes).

## Status (2026-12-02)

- Branch `prod-readiness-p1` — production-readiness remediation, plan:
  `.opencode/plan/2026-12-02-production-readiness-remediation.md`.
- Done: P0 push (`origin/main` = `134d599`, includes security-audit fixes);
  P1.1 lint green; P1.2 DB migration baseline; P1.3 PWA icons; P1.4/1.5 dead-code
  removal + offline API cache fix; P1.6 CI workflow; P1.7 `deploy-cloudflare.sh`.
- Remaining: P1.8 docs truth pass (this file included), P1.9 push + redeploy.
- Blocked on owner: `wrangler login` (or `CLOUDFLARE_API_TOKEN` env) for deploy + 4 deferred runtime checks
  (see security-audit run-1 `findings.json`, `needs_validation` items).
- Owner's storefront design line lives on `storefront-deslop` — do not touch.

## Test baseline

- Backend: 234 tests pass (`npm run test --workspace=backend -- --run`).
- Frontend: 87 tests pass (`npm run test --workspace=frontend -- --run`).
- `npm run typecheck` clean; `npm run lint` exit 0.
- Never run bare `npm run test --workspace=X` (vitest watch mode hangs).

## Decisions

| Date | Decision | Why | Alternatives considered |
|---|---|---|---|
| 2026-12-02 | Authorize from session-cache role, never JWT claim | JWT claims can't be revoked on role change | Short-lived tokens only — rejected (7d access TTL too long) |
| 2026-12-02 | Refresh tokens carry rotating `jti` in KV; replay revokes session | Detect token theft without DB lookup | DB-backed rotation — rejected (Workers hot path, KV is faster) |
| 2026-12-02 | Filtered catalog queries skip KV cache entirely | Kills `search`/`category` key-collision + cardinality abuse | Namespaced cache keys — rejected (unbounded attacker cardinality) |
| 2026-12-02 | `backend/migrations/` mirrors Prisma baseline for wrangler | `wrangler d1 migrations apply` needs its own dir | Prisma-only — rejected (no D1 runner for Prisma migrations) |
| 2026-12-02 | Live-D1 `sku` stays `TEXT NOT NULL` (only UNIQUE dropped) | SQLite can't relax nullability without rebuild; code always sends `''` | Full table rebuild — deferred, no live break |
| 2026-12-02 | PWA icons generated (PIL) + hand-written SVGs, no new dep | One-off asset, committed output | `pwa-asset-generator` — rejected (extra dep for 4 files) |
| 2026-12-02 | Deleted `deploy-cloudflare.ps1`, ported to bash | Script overwrote `wrangler.toml` + broken migrations step; PowerShell on a Linux box | Fix in place — rejected (script's config model was wrong) |

## Blockers

1. Wrangler auth missing — deploy + `/health` verify + runtime checks need owner login.
2. `.env.test` credential in git history (`c76ce4f..2a149ea`) — rotate + purge history.
3. CI has never had a green run (needs push/PR — ask owner before shared-branch push).
4. Live D1 alignment (`live-align-0002.sql`) unverified against prod (needs auth).
