import { describe, expect, it, vi, beforeEach } from 'vitest';
import { Hono } from 'hono';
import { randomUUID } from 'node:crypto';
import {
  hashIdempotencyPayload,
  stableStringify,
} from '../../lib/idempotency/idempotency-store.js';

vi.mock('../../middleware/rateLimiter.js', () => ({
  orderRateLimit: vi.fn((_c: unknown, next: () => Promise<void>) => next()),
  apiLimiter: vi.fn((_c: unknown, next: () => Promise<void>) => next()),
}));

vi.mock('../../middleware/auth.js', () => ({
  authenticate: vi.fn(
    (
      c: { set: (key: string, value: unknown) => void },
      next: () => Promise<void>,
    ) => {
      c.set('user', {
        userId: 'user-1',
        email: 't@e.com',
        role: 'CUSTOMER',
        sessionId: 's1',
      });
      return next();
    },
  ),
}));

vi.mock('../../middleware/validation.js', () => ({
  // Body-aware fake: derives the validated payload from the request body the
  // way real validateOrder + hydrateOrderItems would (server price 2999), so
  // genuinely different payloads hash differently under the canonical hash.
  validateOrder: vi.fn(
    async (
      c: {
        req: { json: () => Promise<Record<string, unknown>> };
        set: (key: string, value: unknown) => void;
      },
      next: () => Promise<void>,
    ) => {
      const body = await c.req.json();
      const rawItems = (body.items ?? []) as Array<{ productId: string; quantity: number }>;
      c.set(
        'validatedItems',
        rawItems.map((item) => ({
          productId: item.productId,
          quantity: item.quantity,
          currentPrice: 2999,
          productName: 'Test',
        })),
      );
      c.set('customerName', (body.customerName as string) ?? 'John Doe');
      c.set('customerPhone', (body.customerPhone as string) ?? '+94771234567');
      c.set('deliverySpeed', (body.deliverySpeed as string) ?? 'standard');
      c.set('deliveryAddress', (body.deliveryAddress as string | undefined) ?? null);
      return next();
    },
  ),
  validateCartSync: vi.fn((_c: unknown, next: () => Promise<void>) => next()),
}));

const created: string[] = [];
vi.mock('../../services/orderService.js', () => ({
  createOrder: vi.fn(async () => {
    const id = `o-${created.length + 1}`;
    created.push(id);
    return {
      id,
      userId: 'user-1',
      customerName: 'John Doe',
      customerPhone: '+94771234567',
      subtotal: 5998,
      tax: 1079.64,
      total: 7077.64,
      status: 'PENDING_WHATSAPP_CONFIRMATION',
      items: [
        { productId: 'prod-1', productName: 'Test', quantity: 2, price: 2999 },
      ],
      priceSnapshot: '[]',
      createdAt: new Date('2026-01-01'),
    };
  }),
  getUserOrders: vi.fn(),
  getOrderById: vi.fn(),
}));

import orderRoutes from '../orderRoutes.js';
import * as orderService from '../../services/orderService.js';
import { errorHandler } from '../../middleware/errorHandler.js';
import type { Env } from '../../types.js';

// Fake KV sharing one map across requests to simulate a persistent store.
// Accepts the extra `type` / `options` args the route passes to KV.get / KV.put.
function testEnv(store: Map<string, string>): Env {
  const KV = {
    get: async (key: string, _type?: string): Promise<string | null> =>
      store.has(key) ? (store.get(key) as string) : null,
    put: async (
      key: string,
      value: string,
      _options?: unknown,
    ): Promise<void> => {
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

const orderBody = (quantity: number): string =>
  JSON.stringify({
    items: [{ productId: 'prod-1', quantity }],
    customerName: 'John Doe',
    customerPhone: '+94771234567',
  });

// Canonical hash of the validated payload the body-aware validateOrder fake
// above derives from orderBody(quantity).
const canonicalHash = (quantity: number): string =>
  hashIdempotencyPayload({
    items: [
      {
        productId: 'prod-1',
        quantity,
        currentPrice: 2999,
        productName: 'Test',
      },
    ],
    customerName: 'John Doe',
    customerPhone: '+94771234567',
    deliverySpeed: 'standard',
    deliveryAddress: null,
  });

describe('order idempotency', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    created.length = 0;
  });

  function testApp(): Hono<{ Bindings: Env }> {
    const app = new Hono<{ Bindings: Env }>();
    app.route('/api/orders', orderRoutes);
    app.onError(errorHandler);
    return app;
  }

  async function postOrder(
    app: Hono<{ Bindings: Env }>,
    store: Map<string, string>,
    body: string,
    key?: string,
    env?: Env,
  ): Promise<Response> {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (key !== undefined) headers['Idempotency-Key'] = key;
    return app.fetch(
      new Request('http://localhost/api/orders/create', {
        method: 'POST',
        headers,
        body,
      }),
      env ?? testEnv(store),
    );
  }

  interface OrderResponseBody {
    orderId: string;
    items: Array<{ productId: string; productName: string; quantity: number; price: number }>;
    subtotal: number;
    tax: number;
    total: number;
    whatsappDeepLink: string;
    createdAt: string;
  }

  it('replays the same order for the same key + payload', async () => {
    const store = new Map<string, string>();
    const app = testApp();
    const key = randomUUID();
    const body = orderBody(1);

    const first = await postOrder(app, store, body, key);
    expect(first.status).toBe(200);
    const firstJson = (await first.json()) as OrderResponseBody;
    expect(firstJson.orderId).toBe('o-1');
    expect(firstJson.whatsappDeepLink).toContain('wa.me');
    expect(first.headers.get('Idempotent-Replayed')).toBeNull();

    const second = await postOrder(app, store, body, key);
    expect(second.status).toBe(200);
    const secondJson = (await second.json()) as OrderResponseBody;
    expect(secondJson).toEqual(firstJson);
    expect(second.headers.get('Idempotent-Replayed')).toBe('true');
    expect(vi.mocked(orderService.createOrder)).toHaveBeenCalledTimes(1);
  });

  it('dedupes when KV lags behind the first write', async () => {
    const store = new Map<string, string>();
    const base = testEnv(store);
    const app = testApp();
    const key = randomUUID();
    const kvKey = `idempotency:order:user-1:${key}`;
    const body = orderBody(1);

    const first = await postOrder(app, store, body, key, base);
    expect(first.status).toBe(200);

    // Simulate propagation lag: hide the stored record for the first 2 reads.
    let lagReads = 2;
    const laggyEnv = {
      ...base,
      KV: {
        ...base.KV,
        get: async (key: string, _type?: string): Promise<string | null> => {
          if (key === kvKey && lagReads > 0) {
            lagReads -= 1;
            return null;
          }
          return store.has(key) ? (store.get(key) as string) : null;
        },
      },
    } as unknown as Env;

    const second = await postOrder(app, store, body, key, laggyEnv);
    expect(second.status).toBe(200);
    const secondJson = (await second.json()) as OrderResponseBody;
    expect(secondJson.orderId).toBe('o-1');
    expect(second.headers.get('Idempotent-Replayed')).toBe('true');
    expect(vi.mocked(orderService.createOrder)).toHaveBeenCalledTimes(1);
  });

  it('rejects same key with different payload', async () => {
    const store = new Map<string, string>();
    const app = testApp();
    const key = randomUUID();

    const first = await postOrder(app, store, orderBody(1), key);
    expect(first.status).toBe(200);

    const second = await postOrder(app, store, orderBody(2), key);
    expect(second.status).toBe(422);
    expect(vi.mocked(orderService.createOrder)).toHaveBeenCalledTimes(1);
  });

  it('creates only one order under concurrent double-submit', async () => {
    const store = new Map<string, string>();
    const app = testApp();
    const key = randomUUID();
    const body = orderBody(1);

    const [a, b] = await Promise.all([
      postOrder(app, store, body, key),
      postOrder(app, store, body, key),
    ]);

    expect(a.status).toBe(200);
    expect(b.status).toBe(200);
    const aJson = (await a.json()) as { orderId: string };
    const bJson = (await b.json()) as { orderId: string };
    expect(aJson.orderId).toBe(bJson.orderId);
    expect(vi.mocked(orderService.createOrder)).toHaveBeenCalledTimes(1);
  });

  it('deletes the marker on failure so a same-key retry succeeds', async () => {
    const store = new Map<string, string>();
    const app = testApp();
    const key = randomUUID();
    const body = orderBody(1);

    vi.mocked(orderService.createOrder).mockRejectedValueOnce(new Error('db down'));
    const failed = await postOrder(app, store, body, key);
    expect(failed.status).toBe(500);

    const retry = await postOrder(app, store, body, key);
    expect(retry.status).toBe(200);
    const retryJson = (await retry.json()) as OrderResponseBody;
    expect(retryJson.orderId).toBe('o-1');
    expect(retryJson.whatsappDeepLink).toContain('wa.me');
    expect(retry.headers.get('Idempotent-Replayed')).toBeNull();
    expect(vi.mocked(orderService.createOrder)).toHaveBeenCalledTimes(2);
  });

  it('creates when the pending marker vanishes mid-wait', async () => {
    const backing = new Map<string, string>();
    const app = testApp();
    const key = randomUUID();
    const body = orderBody(1);
    const kvKey = `idempotency:order:user-1:${key}`;
    // Seed a pending marker as a crashed leader would have left it.
    backing.set(
      kvKey,
      JSON.stringify({ requestHash: canonicalHash(1), statusCode: 200, pending: true }),
    );
    // First read sees pending; the second read sees null (failed leader deleted
    // it); later reads behave normally against the backing map.
    let reads = 0;
    const KV = {
      get: async (k: string, _type?: string): Promise<string | null> => {
        if (k === kvKey) {
          reads += 1;
          if (reads === 2) return null;
        }
        return backing.has(k) ? (backing.get(k) as string) : null;
      },
      put: async (k: string, value: string, _options?: unknown): Promise<void> => {
        backing.set(k, value);
      },
      delete: async (k: string): Promise<void> => {
        backing.delete(k);
      },
    };
    const env = {
      DB: {},
      KV,
      TAX_RATE: '0.18',
      WHATSAPP_BUSINESS_NUMBER: '94771234567',
    } as unknown as Env;

    const res = await postOrder(app, backing, body, key, env);
    expect(res.status).toBe(200);
    const resJson = (await res.json()) as OrderResponseBody;
    expect(resJson.orderId).toBe('o-1');
    expect(resJson.whatsappDeepLink).toContain('wa.me');
    expect(res.headers.get('Idempotent-Replayed')).toBeNull();
    expect(vi.mocked(orderService.createOrder)).toHaveBeenCalledTimes(1);

    // The recovered attempt stored a completed result: same key replays it.
    const replay = await postOrder(app, backing, body, key, env);
    expect(replay.status).toBe(200);
    expect((await replay.json()) as OrderResponseBody).toEqual(resJson);
    expect(replay.headers.get('Idempotent-Replayed')).toBe('true');
    expect(vi.mocked(orderService.createOrder)).toHaveBeenCalledTimes(1);
  });

  it('ignores idempotency when no key is sent', async () => {
    const store = new Map<string, string>();
    const app = testApp();
    const body = orderBody(1);

    const first = await postOrder(app, store, body);
    const second = await postOrder(app, store, body);

    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    const firstJson = (await first.json()) as { orderId: string };
    const secondJson = (await second.json()) as { orderId: string };
    expect(firstJson.orderId).not.toBe(secondJson.orderId);
    expect(vi.mocked(orderService.createOrder)).toHaveBeenCalledTimes(2);
  });

  it('rejects a completed marker that stored no result', async () => {
    const store = new Map<string, string>();
    const app = testApp();
    const key = randomUUID();
    const body = orderBody(1);
    store.set(
      `idempotency:order:user-1:${key}`,
      JSON.stringify({ requestHash: canonicalHash(1), statusCode: 200, pending: false }),
    );

    const res = await postOrder(app, store, body, key);

    expect(res.status).toBe(409);
    expect(await res.text()).toContain('incomplete');
    expect(vi.mocked(orderService.createOrder)).not.toHaveBeenCalled();
  });

  it('replays a result that settles while waiting on a pending marker', async () => {
    const store = new Map<string, string>();
    const app = testApp();
    const key = randomUUID();
    const body = orderBody(1);
    const kvKey = `idempotency:order:user-1:${key}`;
    const settledResponse = {
      orderId: 'o-leader',
      items: [{ productId: 'prod-1', productName: 'Test', quantity: 1, price: 2999 }],
      subtotal: 2999,
      tax: 539.82,
      total: 3538.82,
      whatsappDeepLink: 'https://wa.me/94771234567?text=hi',
      createdAt: new Date('2026-01-01').toISOString(),
    };
    store.set(
      kvKey,
      JSON.stringify({ requestHash: canonicalHash(1), statusCode: 200, pending: true }),
    );
    // The cross-isolate leader finishes mid-wait: the next poll sees completed.
    setTimeout(() => {
      store.set(
        kvKey,
        JSON.stringify({
          requestHash: canonicalHash(1),
          orderId: 'o-leader',
          statusCode: 200,
          pending: false,
          response: settledResponse,
        }),
      );
    }, 150);

    const res = await postOrder(app, store, body, key);

    expect(res.status).toBe(200);
    expect(res.headers.get('Idempotent-Replayed')).toBe('true');
    expect(await res.json()).toEqual(settledResponse);
    expect(vi.mocked(orderService.createOrder)).not.toHaveBeenCalled();
  });

  it('409s when the pending marker never settles', async () => {
    const store = new Map<string, string>();
    const app = testApp();
    const key = randomUUID();
    const body = orderBody(1);
    store.set(
      `idempotency:order:user-1:${key}`,
      JSON.stringify({ requestHash: canonicalHash(1), statusCode: 200, pending: true }),
    );

    const res = await postOrder(app, store, body, key);

    expect(res.status).toBe(409);
    expect(await res.text()).toContain('still being processed');
    expect(vi.mocked(orderService.createOrder)).not.toHaveBeenCalled();
  });

  it('409s a same-isolate follower while the leader is still creating', async () => {
    const store = new Map<string, string>();
    const app = testApp();
    const key = randomUUID();
    const body = orderBody(1);
    const base = vi.mocked(orderService.createOrder).getMockImplementation();
    if (!base) throw new Error('base createOrder mock missing');
    vi.mocked(orderService.createOrder).mockImplementationOnce(async (env, input) => {
      await new Promise((resolve) => setTimeout(resolve, 2500));
      return base(env, input);
    });

    const leader = postOrder(app, store, body, key);
    await new Promise((resolve) => setTimeout(resolve, 150));
    const follower = await postOrder(app, store, body, key);

    expect(follower.status).toBe(409);
    expect(await follower.text()).toContain('still being processed');
    expect((await leader).status).toBe(200);
    expect(vi.mocked(orderService.createOrder)).toHaveBeenCalledTimes(1);
  });

  it('rejects overlong and garbage Idempotency-Key values with 400', async () => {
    const store = new Map<string, string>();
    const app = testApp();
    const body = orderBody(1);

    for (const badKey of ['x'.repeat(129), 'not a key!!', 'short']) {
      const res = await postOrder(app, store, body, badKey);
      expect(res.status).toBe(400);
      expect(await res.text()).toContain('Invalid Idempotency-Key');
    }
    expect(vi.mocked(orderService.createOrder)).not.toHaveBeenCalled();
  });

  it('accepts a valid uuid key (boundary: 8-char minimum)', async () => {
    const store = new Map<string, string>();
    const app = testApp();
    const body = orderBody(1);

    const first = await postOrder(app, store, body, 'abcd-123');
    expect(first.status).toBe(200);
    const replay = await postOrder(app, store, body, 'abcd-123');
    expect(replay.status).toBe(200);
    expect(replay.headers.get('Idempotent-Replayed')).toBe('true');
    expect(vi.mocked(orderService.createOrder)).toHaveBeenCalledTimes(1);
  });

  it('replays the same semantic payload re-serialized with different key order/whitespace', async () => {
    const store = new Map<string, string>();
    const app = testApp();
    const key = randomUUID();
    const body = orderBody(1);
    // Same semantic payload, different serialization: reordered keys + spaces.
    const reserialized = JSON.stringify({
      customerPhone: '+94771234567',
      customerName: 'John Doe',
      items: [{ quantity: 1, productId: 'prod-1' }],
    });
    expect(reserialized).not.toBe(body);

    const first = await postOrder(app, store, body, key);
    expect(first.status).toBe(200);
    const firstJson = (await first.json()) as OrderResponseBody;

    const second = await postOrder(app, store, reserialized, key);
    expect(second.status).toBe(200);
    expect((await second.json()) as OrderResponseBody).toEqual(firstJson);
    expect(second.headers.get('Idempotent-Replayed')).toBe('true');
    expect(vi.mocked(orderService.createOrder)).toHaveBeenCalledTimes(1);
  });

  it('stableStringify sorts object keys recursively', () => {
    expect(stableStringify({ b: 1, a: { d: 4, c: 3 } })).toBe('{"a":{"c":3,"d":4},"b":1}');
    expect(stableStringify({ b: 1, a: 2 })).toBe(stableStringify({ a: 2, b: 1 }));
  });
});
