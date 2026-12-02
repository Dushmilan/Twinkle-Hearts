import { describe, expect, it, vi, beforeEach } from 'vitest';
import { Hono } from 'hono';
import { randomUUID } from 'node:crypto';

// Real validateOrder + real order-intake pipeline; only the edges are mocked
// (auth, rate limiting, cache, DB). The prisma fake captures order.create data
// so tests can assert sessionId plumbing.
const { orderCreate } = vi.hoisted(() => ({ orderCreate: vi.fn() }));
vi.mock('../../lib/prisma.js', () => {
  interface CatalogEntry {
    id: string;
    name: string;
    price: number;
    isActive: boolean;
  }
  interface FindManyArgs {
    where?: { id?: { in?: string[] }; isActive?: boolean };
  }

  const catalog: CatalogEntry[] = [
    { id: 'prod-1', name: 'Real Card', price: 2500, isActive: true },
  ];

  const findMany = vi.fn(
    async (args?: FindManyArgs): Promise<CatalogEntry[]> => {
      const ids = args?.where?.id?.in ?? [];
      const onlyActive = args?.where?.isActive;
      return catalog.filter(
        (p) =>
          ids.includes(p.id) &&
          (onlyActive === undefined || p.isActive === onlyActive),
      );
    },
  );

  const repo = {
    product: { findMany },
    order: { create: orderCreate },
    $transaction: vi.fn(),
  };

  return {
    getPrismaRepository: vi.fn(() => repo),
    getPrisma: vi.fn(() => repo),
    default: vi.fn(() => repo),
  };
});
vi.mock('../../lib/cache/index.js', () => ({
  getCacheRepository: vi.fn(() => ({
    delete: vi.fn(async () => undefined),
    get: vi.fn(async () => null),
    set: vi.fn(async () => undefined),
  })),
  CacheKeys: { userOrders: (userId: string) => `user:orders:${userId}` },
}));
vi.mock('../../middleware/rateLimiter.js', () => ({
  orderRateLimit: vi.fn((_c: unknown, next: () => Promise<void>) => next()),
  apiLimiter: vi.fn((_c: unknown, next: () => Promise<void>) => next()),
}));
vi.mock('../../middleware/auth.js', () => ({
  authenticate: vi.fn((c: { set: (k: string, v: unknown) => void }, next: () => Promise<void>) => {
    c.set('user', { userId: 'user-1', email: 't@e.com', role: 'CUSTOMER', sessionId: 's1' });
    return next();
  }),
}));

import orderRoutes from '../orderRoutes.js';
import { errorHandler } from '../../middleware/errorHandler.js';
import type { Env } from '../../types.js';

const SESSION_ID = '123e4567-e89b-12d3-a456-426614174000';

function testEnv(store: Map<string, string>): Env {
  const KV = {
    get: async (key: string, _type?: string): Promise<string | null> =>
      store.has(key) ? (store.get(key) as string) : null,
    put: async (key: string, value: string, _options?: unknown): Promise<void> => {
      store.set(key, value);
    },
    delete: async (key: string): Promise<void> => {
      store.delete(key);
    },
  };
  return {
    DB: {},
    KV,
    TAX_RATE: '0.18',
    WHATSAPP_BUSINESS_NUMBER: '94771234567',
  } as unknown as Env;
}

function testApp(): Hono<{ Bindings: Env }> {
  const app = new Hono<{ Bindings: Env }>();
  app.route('/api/orders', orderRoutes);
  app.onError(errorHandler);
  return app;
}

const baseBody = {
  items: [{ productId: 'prod-1', quantity: 1 }],
  customerName: 'Test Buyer',
  customerPhone: '+94771234567',
};

async function postOrder(
  app: Hono<{ Bindings: Env }>,
  store: Map<string, string>,
  body: unknown,
  key?: string,
): Promise<Response> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (key !== undefined) headers['Idempotency-Key'] = key;
  return app.fetch(
    new Request('http://localhost/api/orders/create', {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
    }),
    testEnv(store),
  );
}

describe('order sessionId plumbing', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    orderCreate.mockImplementation(async (args: { data: Record<string, unknown> }) => {
      const d = args.data;
      return {
        id: `order-${randomUUID().slice(0, 8)}`,
        userId: d.userId,
        customerName: d.customerName,
        customerPhone: d.customerPhone,
        subtotal: d.subtotal,
        tax: d.tax,
        total: d.total,
        status: d.status,
        sessionId: (d.sessionId as string | null) ?? null,
        items: (d.items as { create: Array<Record<string, unknown>> }).create.map((item, index) => ({
          id: `item-${index}`,
          orderId: 'order-1',
          ...item,
        })),
        priceSnapshot: d.priceSnapshot,
        createdAt: new Date('2026-01-01T00:00:00Z'),
      };
    });
  });

  it('stores sessionId on the order when provided', async () => {
    const store = new Map<string, string>();
    const res = await postOrder(testApp(), store, { ...baseBody, sessionId: SESSION_ID });
    expect(res.status).toBe(200);
    expect(orderCreate).toHaveBeenCalledTimes(1);
    expect(orderCreate.mock.calls[0][0].data.sessionId).toBe(SESSION_ID);
  });

  it('stores null when sessionId is omitted', async () => {
    const store = new Map<string, string>();
    const res = await postOrder(testApp(), store, baseBody);
    expect(res.status).toBe(200);
    expect(orderCreate).toHaveBeenCalledTimes(1);
    expect(orderCreate.mock.calls[0][0].data.sessionId).toBeNull();
  });

  it('rejects an invalid sessionId with 400 and creates no order', async () => {
    const store = new Map<string, string>();
    const res = await postOrder(testApp(), store, { ...baseBody, sessionId: 'not-a-uuid' });
    expect(res.status).toBe(400);
    expect(orderCreate).not.toHaveBeenCalled();
  });

  it('replays under one Idempotency-Key when bodies differ only by sessionId', async () => {
    const store = new Map<string, string>();
    const app = testApp();
    const key = randomUUID();

    const first = await postOrder(app, store, { ...baseBody, sessionId: SESSION_ID }, key);
    expect(first.status).toBe(200);
    const firstJson = (await first.json()) as { orderId: string };

    const second = await postOrder(app, store, baseBody, key);
    expect(second.status).toBe(200);
    expect(second.headers.get('Idempotent-Replayed')).toBe('true');
    expect(((await second.json()) as { orderId: string }).orderId).toBe(firstJson.orderId);
    expect(orderCreate).toHaveBeenCalledTimes(1);
  });
});
