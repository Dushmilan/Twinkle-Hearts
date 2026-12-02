import { getPrismaRepository } from '../lib/prisma.js';
import type { Env } from '../types.js';

/** Ordered funnel steps: a session counts at step N only with all steps 0..N. */
export const ANALYTICS_FUNNEL_STEPS = [
  'session_start',
  'product_view',
  'add_to_cart',
  'checkout_start',
  'order_placed',
  'whatsapp_click',
] as const;

/**
 * Past this many distinct in-range sessions, per-session ordered conversion
 * falls back to independent per-step counts with `approximate: true`.
 */
export const ANALYTICS_SESSION_CAP = 50000;

const RANGE_DAYS = 29;

export interface AnalyticsFunnelStep {
  event: string;
  sessions: number;
  prevStepSessions?: number;
}

export interface AnalyticsSourceRow {
  source: string;
  sessions: number;
}

export interface AnalyticsProductRow {
  productId: string;
  productName: string;
  views: number;
  cartAdds: number;
  wishlistAdds: number;
  unitsSold: number;
}

export interface AnalyticsDailyRow {
  date: string;
  sessions: number;
  orders: number;
}

/** GET /api/admin/analytics response shape (Task 6 consumes this exact name). */
export interface AdminAnalytics {
  funnel: AnalyticsFunnelStep[];
  sources: AnalyticsSourceRow[];
  products: AnalyticsProductRow[];
  daily: AnalyticsDailyRow[];
  approximate: boolean;
}

const FUNNEL_STEPS: string[] = [...ANALYTICS_FUNNEL_STEPS];

function dayKey(d: Date): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Colombo', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(d);
}

function buildSeries(from: Date, to: Date): string[] {
  const seriesDays: string[] = [];
  const cursor = new Date(from);
  const endKey = dayKey(to);
  while (dayKey(cursor) !== endKey && seriesDays.length < 366) {
    seriesDays.push(dayKey(cursor));
    cursor.setDate(cursor.getDate() + 1);
  }
  seriesDays.push(endKey);
  return seriesDays;
}

export async function getAnalytics(
  env: Env,
  opts: { from?: string; to?: string } = {},
): Promise<AdminAnalytics> {
  const prisma = getPrismaRepository(env.DB);

  const to = opts.to ? new Date(opts.to) : new Date();
  const from = opts.from
    ? new Date(opts.from)
    : new Date(to.getTime() - RANGE_DAYS * 24 * 60 * 60 * 1000);
  const rangeWhere = { createdAt: { gte: from, lte: to } };

  // ADMIN traffic is excluded at aggregation time (write path stays anonymous).
  // Any session touched by an ADMIN userId is dropped wholesale.
  const admins = await prisma.user.findMany({
    where: { role: 'ADMIN' },
    select: { id: true },
  });
  const adminIds = admins.map((a) => a.id);
  let adminSessionIds: string[] = [];
  if (adminIds.length > 0) {
    const adminSessions = await prisma.analyticsEvent.groupBy({
      by: ['sessionId'],
      where: { ...rangeWhere, userId: { in: adminIds } },
      _count: { sessionId: true },
    });
    adminSessionIds = adminSessions.map((g) => g.sessionId);
  }
  const eventWhere = adminSessionIds.length > 0
    ? { ...rangeWhere, sessionId: { notIn: adminSessionIds } }
    : rangeWhere;

  // groupBy only — never a raw event fetch (Workers CPU/memory).
  const [eventGroups, sessionEventGroups, sourceGroups, productGroups, activeOrders] = await Promise.all([
    prisma.analyticsEvent.groupBy({
      by: ['event'],
      where: eventWhere,
      _count: { event: true },
    }),
    prisma.analyticsEvent.groupBy({
      by: ['sessionId', 'event'],
      where: eventWhere,
      _count: { sessionId: true },
      _min: { createdAt: true },
    }),
    prisma.analyticsEvent.groupBy({
      by: ['source', 'sessionId'],
      where: eventWhere,
      _count: { source: true },
    }),
    prisma.analyticsEvent.groupBy({
      by: ['productId', 'event'],
      where: { ...eventWhere, NOT: { productId: null } },
      _count: { productId: true },
    }),
    prisma.order.findMany({
      where: { ...rangeWhere, status: { not: 'CANCELLED' } },
      select: { id: true, createdAt: true },
    }),
  ]);

  const sessionEvents = new Map<string, { events: Set<string>; firstSeen: Date | null }>();
  for (const g of sessionEventGroups) {
    let entry = sessionEvents.get(g.sessionId);
    if (!entry) {
      entry = { events: new Set<string>(), firstSeen: null };
      sessionEvents.set(g.sessionId, entry);
    }
    entry.events.add(g.event);
    const seen = g._min.createdAt;
    if (seen && (!entry.firstSeen || seen < entry.firstSeen)) entry.firstSeen = seen;
  }

  let approximate = false;
  let funnel: AnalyticsFunnelStep[];
  if (sessionEvents.size > ANALYTICS_SESSION_CAP) {
    approximate = true;
    const independent = new Map(eventGroups.map((g) => [g.event, g._count.event]));
    funnel = FUNNEL_STEPS.map((event, i) => ({
      event,
      sessions: independent.get(event) ?? 0,
      ...(i > 0 ? { prevStepSessions: independent.get(FUNNEL_STEPS[i - 1]) ?? 0 } : {}),
    }));
  } else {
    const ordered = FUNNEL_STEPS.map((_, i) => {
      const needed = FUNNEL_STEPS.slice(0, i + 1);
      let n = 0;
      for (const { events } of sessionEvents.values()) {
        if (needed.every((step) => events.has(step))) n += 1;
      }
      return n;
    });
    funnel = FUNNEL_STEPS.map((event, i) => ({
      event,
      sessions: ordered[i] as number,
      ...(i > 0 ? { prevStepSessions: ordered[i - 1] as number } : {}),
    }));
  }

  const sourceSessions = new Map<string, Set<string>>();
  for (const g of sourceGroups) {
    const source = g.source ?? 'direct';
    let set = sourceSessions.get(source);
    if (!set) {
      set = new Set<string>();
      sourceSessions.set(source, set);
    }
    set.add(g.sessionId);
  }
  const sources: AnalyticsSourceRow[] = [...sourceSessions.entries()]
    .map(([source, set]) => ({ source, sessions: set.size }))
    .sort((a, b) => b.sessions - a.sessions);

  const views = new Map<string, number>();
  const cartAdds = new Map<string, number>();
  const wishlistAdds = new Map<string, number>();
  for (const g of productGroups) {
    if (g.productId == null) continue;
    const target = g.event === 'product_view'
      ? views
      : g.event === 'add_to_cart'
        ? cartAdds
        : g.event === 'wishlist_add'
          ? wishlistAdds
          : null;
    if (!target) continue;
    target.set(g.productId, (target.get(g.productId) ?? 0) + g._count.productId);
  }

  const orderIds = activeOrders.map((o) => o.id);
  const itemGroups = orderIds.length > 0
    ? await prisma.orderItem.groupBy({
      by: ['productId'],
      where: { orderId: { in: orderIds } },
      _sum: { quantity: true },
    })
    : [];
  const units = new Map<string, number>(
    itemGroups.map((g) => [g.productId, Number(g._sum.quantity ?? 0)]),
  );

  const productIds = new Set<string>([
    ...views.keys(), ...cartAdds.keys(), ...wishlistAdds.keys(), ...units.keys(),
  ]);
  const catalog = productIds.size > 0
    ? await prisma.product.findMany({
      where: { id: { in: [...productIds] } },
      select: { id: true, name: true },
    })
    : [];
  const names = new Map(catalog.map((p) => [p.id, p.name]));
  const products: AnalyticsProductRow[] = [...productIds]
    .map((productId) => ({
      productId,
      // Deleted products lose their catalog row; the id keeps the row readable.
      productName: names.get(productId) ?? productId,
      views: views.get(productId) ?? 0,
      cartAdds: cartAdds.get(productId) ?? 0,
      wishlistAdds: wishlistAdds.get(productId) ?? 0,
      unitsSold: units.get(productId) ?? 0,
    }))
    .sort((a, b) => b.views - a.views);

  const seriesDays = buildSeries(from, to);
  const sessionsByDay = new Map(seriesDays.map((d) => [d, 0]));
  for (const { firstSeen } of sessionEvents.values()) {
    if (!firstSeen) continue;
    const key = dayKey(firstSeen);
    if (sessionsByDay.has(key)) sessionsByDay.set(key, (sessionsByDay.get(key) ?? 0) + 1);
  }
  const ordersByDay = new Map(seriesDays.map((d) => [d, 0]));
  for (const o of activeOrders) {
    const key = dayKey(new Date(o.createdAt));
    if (ordersByDay.has(key)) ordersByDay.set(key, (ordersByDay.get(key) ?? 0) + 1);
  }
  const daily: AnalyticsDailyRow[] = seriesDays.map((date) => ({
    date,
    sessions: sessionsByDay.get(date) ?? 0,
    orders: ordersByDay.get(date) ?? 0,
  }));

  return { funnel, sources, products, daily, approximate };
}

export async function purgeAnalyticsOlderThan(env: Env, cutoffDays: number): Promise<number> {
  const prisma = getPrismaRepository(env.DB);
  const cutoff = new Date(Date.now() - cutoffDays * 24 * 60 * 60 * 1000);
  try {
    const result = await prisma.analyticsEvent.deleteMany({
      where: { createdAt: { lt: cutoff } },
    });
    return result.count;
  } catch (error) {
    console.error('[analytics] purge failed', {
      cutoff: cutoff.toISOString(),
      error: error instanceof Error ? error.message : 'unknown',
    });
    throw error;
  }
}
