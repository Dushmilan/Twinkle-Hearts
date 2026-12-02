import type { Context, Next } from 'hono';
import { HTTPException } from 'hono/http-exception';
import type { Env, Variables } from '../types.js';

type RLContext = { Bindings: Env; Variables: Variables };

/**
 * Cloudflare always sets `cf-connecting-ip` on requests that reach a Worker.
 * `x-forwarded-for` is client-controllable here and must not be trusted, or a
 * caller can rotate the value to escape its rate-limit bucket.
 */
function clientIp(c: Context<RLContext>): string {
  return c.req.header('cf-connecting-ip') || 'unknown';
}

function parseCount(value: string | null): number {
  if (!value) return 0;
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
}

async function increment(c: Context<RLContext>, key: string, max: number, message: string) {
  try {
    const current = await c.env.KV.get(key, 'text');
    const count = parseCount(current);

    if (count >= max) {
      throw new HTTPException(429, { message });
    }

    await c.env.KV.put(key, (count + 1).toString(), {
      expirationTtl: 900,
    });
  } catch (err) {
    if (err instanceof HTTPException) throw err;
    // Fail open so a KV outage does not take the API down, but leave a trace.
    console.error('Rate limit check failed:', err);
  }
}

export async function apiLimiter(c: Context<RLContext>, next: Next) {
  await increment(c, `ratelimit:api:${clientIp(c)}`, 100, 'Too many requests, please try again later');
  await next();
}

export async function orderRateLimit(c: Context<RLContext>, next: Next) {
  const identifier = c.get('user')?.userId || clientIp(c);
  await increment(c, `ratelimit:order:${identifier}`, 5, 'Too many order attempts, please try again later');
  await next();
}

export async function analyticsRateLimit(c: Context<RLContext>, next: Next) {
  // Anonymous page-view traffic is bursty: 60 writes per 15-minute window
  // per IP, well above the authenticated order limiter (5/15min).
  // Local-dev note: cf-connecting-ip is 'unknown' for all local traffic,
  // so every local caller shares one bucket.
  await increment(c, `ratelimit:analytics:${clientIp(c)}`, 60, 'Too many analytics requests, please try again later');
  await next();
}
