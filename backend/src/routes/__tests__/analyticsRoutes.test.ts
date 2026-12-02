import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Hono } from 'hono';

vi.mock('../../lib/prisma.js', () => ({
  getPrismaRepository: vi.fn(),
  getPrisma: vi.fn(),
}));

import analyticsRoutes from '../analyticsRoutes.js';
import { getPrismaRepository } from '../../lib/prisma.js';
import { errorHandler } from '../../middleware/errorHandler.js';
import type { Env } from '../../types.js';

const SESSION_ID = '123e4567-e89b-12d3-a456-426614174000';
const USER_ID = '123e4567-e89b-12d3-a456-426614174001';

type StoredEvent = Record<string, unknown>;

let rows: StoredEvent[];

function stubAnalyticsRepo(): void {
  rows = [];
  vi.mocked(getPrismaRepository).mockReturnValue({
    analyticsEvent: {
      create: vi.fn(async ({ data }: { data: StoredEvent }) => {
        rows.push(data);
        return { id: `evt-${rows.length}`, ...data };
      }),
      createMany: vi.fn(async ({ data }: { data: StoredEvent[] }) => {
        rows.push(...data);
        return { count: data.length };
      }),
    },
  } as unknown as ReturnType<typeof getPrismaRepository>);
}

// Fake KV counting per key, sharing one map across requests to simulate a
// persistent store (same pattern as security-ratelimit.test.ts).
function testEnv(counts: Map<string, number>): Env {
  const KV = {
    get: async (key: string, _type?: string): Promise<string | null> =>
      counts.has(key) ? String(counts.get(key)) : null,
    put: async (
      key: string,
      value: string,
      _options?: unknown,
    ): Promise<void> => {
      counts.set(key, parseInt(value, 10));
    },
  };
  return {
    DB: {},
    KV,
    TAX_RATE: '0.18',
    WHATSAPP_BUSINESS_NUMBER: '94771234567',
  } as unknown as Env;
}

function mountApp(): Hono<{ Bindings: Env }> {
  const app = new Hono<{ Bindings: Env }>();
  app.route('/api/analytics', analyticsRoutes);
  app.onError(errorHandler);
  return app;
}

function validEvent(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    event: 'product_view',
    sessionId: SESSION_ID,
    path: '/product/blooming-love',
    productId: 'prod-1',
    source: 'direct',
    ...overrides,
  };
}

async function postBatch(
  app: Hono<{ Bindings: Env }>,
  counts: Map<string, number>,
  body: unknown,
): Promise<Response> {
  return app.fetch(
    new Request('http://localhost/api/analytics/events', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),
    testEnv(counts),
  );
}

describe('POST /api/analytics/events (anonymous ingest)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    stubAnalyticsRepo();
  });

  it('returns 200 on a valid batch of 2 with no auth header', async () => {
    const app = mountApp();
    const counts = new Map<string, number>();

    const res = await postBatch(app, counts, {
      events: [validEvent(), validEvent({ event: 'add_to_cart', userId: USER_ID })],
    });

    expect(res.status).toBe(200);
    const body = (await res.json()) as { success: boolean; received: number };
    expect(body).toEqual({ success: true, received: 2 });
    expect(rows).toHaveLength(2);
  });

  it('rejects the whole batch on a bad enum member and writes nothing', async () => {
    const app = mountApp();
    const counts = new Map<string, number>();

    const res = await postBatch(app, counts, {
      events: [validEvent(), validEvent({ event: 'hacked_the_planet' })],
    });

    expect(res.status).toBe(400);
    expect(rows).toHaveLength(0);
  });

  it('rejects a 21-event batch and writes nothing', async () => {
    const app = mountApp();
    const counts = new Map<string, number>();

    const events = Array.from({ length: 21 }, () => validEvent());
    const res = await postBatch(app, counts, { events });

    expect(res.status).toBe(400);
    expect(rows).toHaveLength(0);
  });

  it('rejects a path longer than 200 chars and writes nothing', async () => {
    const app = mountApp();
    const counts = new Map<string, number>();

    const res = await postBatch(app, counts, {
      events: [validEvent({ path: `/${'p'.repeat(200)}` })],
    });

    expect(res.status).toBe(400);
    expect(rows).toHaveLength(0);
  });

  it('rejects a source longer than 60 chars and writes nothing', async () => {
    const app = mountApp();
    const counts = new Map<string, number>();

    const res = await postBatch(app, counts, {
      events: [validEvent({ source: 's'.repeat(61) })],
    });

    expect(res.status).toBe(400);
    expect(rows).toHaveLength(0);
  });

  it('returns 429 when the analytics bucket is exceeded', async () => {
    const app = mountApp();
    const counts = new Map<string, number>();
    counts.set('ratelimit:analytics:unknown', 60);

    const res = await postBatch(app, counts, { events: [validEvent()] });

    expect(res.status).toBe(429);
    expect(rows).toHaveLength(0);
  });
});
