import { describe, expect, it, vi, beforeEach } from 'vitest';

interface TestEventRow {
  id: string;
  sessionId: string;
  userId: string | null;
  event: string;
  path: string | null;
  productId: string | null;
  source: string | null;
  campaign: string | null;
  createdAt: Date;
}

interface TestStore {
  users: Array<{ id: string; role: string }>;
  events: TestEventRow[];
  orders: Array<{ id: string; status: string; createdAt: Date }>;
  items: Array<{ orderId: string; productId: string; quantity: number }>;
  products: Array<{ id: string; name: string }>;
}

const { testStore } = vi.hoisted((): { testStore: TestStore } => {
  const testStore: TestStore = { users: [], events: [], orders: [], items: [], products: [] };
  return { testStore };
});

type Cond = Record<string, unknown> | string | null | Date;

function matchesWhere(row: Record<string, unknown>, where: Record<string, Cond> | undefined): boolean {
    if (!where) return true;
    for (const [field, cond] of Object.entries(where)) {
      if (field === 'NOT') {
        if (matchesWhere(row, cond as Record<string, Cond>)) return false;
        continue;
      }
      const value = row[field] as unknown;
      if (cond !== null && typeof cond === 'object' && !(cond instanceof Date) && !Array.isArray(cond)) {
        for (const [op, operand] of Object.entries(cond as Record<string, unknown>)) {
          if (op === 'gte' && !((value as Date) >= (operand as Date))) return false;
          if (op === 'lte' && !((value as Date) <= (operand as Date))) return false;
          if (op === 'gt' && !((value as Date) > (operand as Date))) return false;
          if (op === 'lt' && !((value as Date) < (operand as Date))) return false;
          if (op === 'in' && !(operand as unknown[]).includes(value)) return false;
          if (op === 'notIn' && (operand as unknown[]).includes(value)) return false;
          if (op === 'not') {
            if (operand === null) {
              if (value === null) return false;
            } else if (value === operand) return false;
          }
        }
      } else if (value !== cond) {
        return false;
      }
    }
    return true;
  }

  function groupBy(rows: Record<string, unknown>[], args: {
    by: string[];
    where?: Record<string, Cond>;
    _count?: Record<string, boolean>;
    _sum?: Record<string, boolean>;
    _min?: Record<string, boolean>;
  }): Record<string, unknown>[] {
    const groups = new Map<string, Record<string, unknown>[]>();
    for (const row of rows) {
      if (!matchesWhere(row, args.where)) continue;
      const key = JSON.stringify(args.by.map((f) => (row[f] instanceof Date ? (row[f] as Date).toISOString() : row[f])));
      const list = groups.get(key);
      if (list) list.push(row);
      else groups.set(key, [row]);
    }
    return [...groups.values()].map((list) => {
      const first = list[0] as Record<string, unknown>;
      const out: Record<string, unknown> = {};
      for (const f of args.by) out[f] = first[f];
      if (args._count) {
        const counts: Record<string, number> = {};
        for (const f of Object.keys(args._count)) counts[f] = list.length;
        out._count = counts;
      }
      if (args._sum) {
        const sums: Record<string, number> = {};
        for (const f of Object.keys(args._sum)) {
          sums[f] = list.reduce((acc, r) => acc + Number(r[f] ?? 0), 0);
        }
        out._sum = sums;
      }
      if (args._min) {
        const mins: Record<string, unknown> = {};
        for (const f of Object.keys(args._min)) {
          mins[f] = list.reduce<unknown>((acc, r) => {
            const v = r[f] as unknown;
            if (acc === undefined || (v !== null && v !== undefined && (v as Date) < (acc as Date))) return v;
            return acc;
          }, undefined);
        }
        out._min = mins;
      }
      return out;
    });
  }

vi.mock('../../lib/prisma.js', () => {
  const repo = {
    user: {
      findMany: vi.fn(async (args?: { where?: { role?: string } }) =>
        testStore.users.filter((u) => !args?.where?.role || u.role === args.where.role)
          .map((u) => ({ id: u.id }))),
    },
    analyticsEvent: {
      groupBy: vi.fn(async (args: {
        by: string[];
        where?: Record<string, Cond>;
        _count?: Record<string, boolean>;
        _sum?: Record<string, boolean>;
        _min?: Record<string, boolean>;
      }) => groupBy(testStore.events as unknown as Record<string, unknown>[], args)),
      deleteMany: vi.fn(async (args?: { where?: Record<string, Cond> }) => {
        const before = testStore.events.length;
        testStore.events = testStore.events.filter(
          (e) => !matchesWhere(e as unknown as Record<string, unknown>, args?.where),
        );
        return { count: before - testStore.events.length };
      }),
    },
    order: {
      findMany: vi.fn(async (args?: { where?: Record<string, Cond>; select?: Record<string, boolean> }) => {
        const rows = testStore.orders.filter((o) =>
          matchesWhere(o as unknown as Record<string, unknown>, args?.where));
        if (!args?.select) return rows;
        return rows.map((o) => {
          const out: Record<string, unknown> = {};
          for (const [k, v] of Object.entries(args.select as Record<string, boolean>)) {
            if (v) out[k] = (o as unknown as Record<string, unknown>)[k];
          }
          return out;
        });
      }),
    },
    orderItem: {
      groupBy: vi.fn(async (args: {
        by: string[];
        where?: Record<string, Cond>;
        _count?: Record<string, boolean>;
        _sum?: Record<string, boolean>;
      }) => groupBy(testStore.items as unknown as Record<string, unknown>[], args)),
    },
    product: {
      findMany: vi.fn(async (args?: { where?: { id?: { in?: string[] } } }) => {
        const ids = args?.where?.id?.in;
        return testStore.products
          .filter((p) => !ids || ids.includes(p.id))
          .map((p) => ({ id: p.id, name: p.name }));
      }),
    },
  };

  return {
    getPrismaRepository: vi.fn(() => repo),
    getPrisma: vi.fn(() => repo),
    default: vi.fn(() => repo),
  };
});

import { getAnalytics, purgeAnalyticsOlderThan } from '../analyticsService.js';
import type { Env } from '../../types.js';

const mockEnv = { DB: {} } as unknown as Env;

const FROM = '2026-11-28T00:00:00.000Z';
const TO = '2026-12-02T23:59:59.999Z';

let seq = 0;
function seedEvent(overrides: Record<string, unknown>): void {
  seq += 1;
  testStore.events.push({
    id: `evt-${seq}`,
    sessionId: 'session-default',
    userId: null,
    event: 'session_start',
    path: null,
    productId: null,
    source: 'direct',
    campaign: null,
    createdAt: new Date('2026-11-29T10:00:00.000Z'),
    ...overrides,
  } as TestEventRow);
}

describe('analyticsService.getAnalytics', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    testStore.users.length = 0;
    testStore.events.length = 0;
    testStore.orders.length = 0;
    testStore.items.length = 0;
    testStore.products.length = 0;
    seq = 0;
  });

  it('counts an ordered funnel: out-of-order checkout_start does not convert', async () => {
    seedEvent({ sessionId: 's1', event: 'session_start' });
    seedEvent({ sessionId: 's1', event: 'product_view' });
    seedEvent({ sessionId: 's1', event: 'add_to_cart' });
    seedEvent({ sessionId: 's2', event: 'session_start' });
    seedEvent({ sessionId: 's2', event: 'product_view' });
    seedEvent({ sessionId: 's2', event: 'add_to_cart' });
    // s3 skips straight to checkout without the prior funnel steps
    seedEvent({ sessionId: 's3', event: 'session_start' });
    seedEvent({ sessionId: 's3', event: 'checkout_start' });

    const data = await getAnalytics(mockEnv, { from: FROM, to: TO });
    const byEvent = new Map(data.funnel.map((s) => [s.event, s]));

    expect(byEvent.get('session_start')?.sessions).toBe(3);
    expect(byEvent.get('product_view')?.sessions).toBe(2);
    expect(byEvent.get('add_to_cart')?.sessions).toBe(2);
    // s3 never completed product_view/add_to_cart, so ordered checkout = 0
    expect(byEvent.get('checkout_start')?.sessions).toBe(0);
    expect(byEvent.get('checkout_start')?.prevStepSessions).toBe(2);
    expect(data.approximate).toBe(false);
  });

  it('excludes CANCELLED orders from unitsSold and daily orders', async () => {
    testStore.products.push({ id: 'prod-1', name: 'Real Card' });
    seedEvent({ sessionId: 's1', event: 'product_view', productId: 'prod-1' });
    testStore.orders.push(
      { id: 'o1', status: 'PENDING_WHATSAPP_CONFIRMATION', createdAt: new Date('2026-11-29T12:00:00.000Z') },
      { id: 'o2', status: 'CANCELLED', createdAt: new Date('2026-11-29T13:00:00.000Z') },
    );
    testStore.items.push(
      { orderId: 'o1', productId: 'prod-1', quantity: 2 },
      { orderId: 'o2', productId: 'prod-1', quantity: 5 },
    );

    const data = await getAnalytics(mockEnv, { from: FROM, to: TO });
    const prod = data.products.find((p) => p.productId === 'prod-1');
    expect(prod?.unitsSold).toBe(2);

    const day = data.daily.find((d) => d.date === '2026-11-29');
    expect(day?.orders).toBe(1);
  });

  it('excludes ADMIN-user sessions and falls back to productId for deleted products', async () => {
    testStore.users.push({ id: 'admin-1', role: 'ADMIN' });
    testStore.products.push({ id: 'prod-1', name: 'Real Card' });
    seedEvent({ sessionId: 's1', event: 'session_start' });
    seedEvent({ sessionId: 's-admin', event: 'session_start', userId: 'admin-1' });
    seedEvent({ sessionId: 's-admin', event: 'product_view', userId: 'admin-1', productId: 'prod-1' });
    seedEvent({ sessionId: 's1', event: 'product_view', productId: 'gone-9' });

    const data = await getAnalytics(mockEnv, { from: FROM, to: TO });
    const byEvent = new Map(data.funnel.map((s) => [s.event, s]));
    expect(byEvent.get('session_start')?.sessions).toBe(1);

    const deleted = data.products.find((p) => p.productId === 'gone-9');
    expect(deleted).toBeDefined();
    expect(deleted?.productName).toBe('gone-9');
    expect(deleted?.views).toBe(1);
    expect(data.products.find((p) => p.productId === 'prod-1')).toBeUndefined();
  });

  it('buckets a UTC-late event on the correct Asia/Colombo date', async () => {
    // 2026-11-30T19:00Z == 2026-12-01 00:30 in Asia/Colombo (+5:30)
    seedEvent({ sessionId: 's-col', event: 'session_start', createdAt: new Date('2026-11-30T19:00:00.000Z') });

    const data = await getAnalytics(mockEnv, { from: FROM, to: TO });
    const nov30 = data.daily.find((d) => d.date === '2026-11-30');
    const dec01 = data.daily.find((d) => d.date === '2026-12-01');
    expect(nov30?.sessions).toBe(0);
    expect(dec01?.sessions).toBe(1);
  });

  it('zero-fills days with no activity across the range', async () => {
    const data = await getAnalytics(mockEnv, { from: FROM, to: TO });
    expect(data.daily.length).toBeGreaterThan(0);
    expect(data.daily.every((d) => d.sessions === 0 && d.orders === 0)).toBe(true);
    expect(data.funnel.map((s) => s.event)).toEqual([
      'session_start', 'product_view', 'add_to_cart',
      'checkout_start', 'order_placed', 'whatsapp_click',
    ]);
  });
});

describe('analyticsService.purgeAnalyticsOlderThan', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    testStore.users.length = 0;
    testStore.events.length = 0;
    testStore.orders.length = 0;
    testStore.items.length = 0;
    testStore.products.length = 0;
    seq = 0;
  });

  it('deletes only rows older than 90 days and returns the count', async () => {
    const now = Date.now();
    const old = new Date(now - 100 * 24 * 60 * 60 * 1000);
    const recent = new Date(now - 10 * 24 * 60 * 60 * 1000);
    seedEvent({ sessionId: 's-old-1', createdAt: old });
    seedEvent({ sessionId: 's-old-2', createdAt: old });
    seedEvent({ sessionId: 's-new', createdAt: recent });

    const deleted = await purgeAnalyticsOlderThan(mockEnv, 90);
    expect(deleted).toBe(2);
    expect(testStore.events).toHaveLength(1);
    expect(testStore.events[0]?.sessionId).toBe('s-new');
  });
});
