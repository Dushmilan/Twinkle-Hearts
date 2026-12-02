import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  track,
  getSessionId,
  flushAnalytics,
  __resetAnalyticsForTests,
} from '../analytics';

const mockFetch = vi.fn();
vi.stubGlobal('fetch', mockFetch);

const okResponse = () => ({
  ok: true,
  json: async () => ({ success: true, received: 1 }),
});

function lastBody() {
  const call = mockFetch.mock.calls[mockFetch.mock.calls.length - 1];
  return JSON.parse(call[1].body as string) as {
    events: Array<Record<string, unknown>>;
  };
}

beforeEach(() => {
  localStorage.clear();
  mockFetch.mockReset();
  mockFetch.mockResolvedValue(okResponse());
  window.history.replaceState({}, '', '/');
  __resetAnalyticsForTests({
    hostname: 'shop.example.com',
    userAgent:
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36',
    referrer: '',
  });
});

afterEach(() => {
  window.history.replaceState({}, '', '/');
  __resetAnalyticsForTests();
});

describe('analytics client helper', () => {
  it('batches 3 tracks into 1 fetch', async () => {
    track('session_start');
    track('product_view', { productId: 'prod-1' });
    track('add_to_cart', { productId: 'prod-1' });

    // Batched: nothing sent until flush.
    expect(mockFetch).not.toHaveBeenCalled();

    await flushAnalytics();

    expect(mockFetch).toHaveBeenCalledTimes(1);
    const [url, init] = mockFetch.mock.calls[0];
    expect(url).toBe('/api/analytics/events');
    expect(init.method).toBe('POST');
    expect(init.keepalive).toBe(true);
    const body = lastBody();
    expect(body.events).toHaveLength(3);
    expect(body.events.map((e) => e.event)).toEqual([
      'session_start',
      'product_view',
      'add_to_cart',
    ]);
    // Every event carries a valid session id.
    const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    for (const e of body.events) {
      expect(e.sessionId).toMatch(uuid);
    }
  });

  it('flushes on visibilitychange hidden', async () => {
    track('session_start');
    expect(mockFetch).not.toHaveBeenCalled();

    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      value: 'hidden',
    });
    document.dispatchEvent(new Event('visibilitychange'));

    await vi.waitFor(() => expect(mockFetch).toHaveBeenCalledTimes(1));
    expect(lastBody().events).toHaveLength(1);

    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      value: 'visible',
    });
  });

  it('offline: fetch rejects -> queue persists to localStorage, drains once on online', async () => {
    mockFetch.mockRejectedValueOnce(new Error('offline'));
    track('session_start');
    track('product_view', { productId: 'prod-1' });

    await flushAnalytics();

    expect(mockFetch).toHaveBeenCalledTimes(1);
    const queued = JSON.parse(
      localStorage.getItem('th_analytics_queue') ?? '[]',
    ) as Array<Record<string, unknown>>;
    expect(queued).toHaveLength(2);

    // Back online: the persisted queue drains with a single fetch.
    mockFetch.mockResolvedValue(okResponse());
    window.dispatchEvent(new Event('online'));

    await vi.waitFor(() => expect(mockFetch).toHaveBeenCalledTimes(2));
    expect(lastBody().events).toHaveLength(2);
    // Flush again sends nothing (queue drained, batch empty).
    await flushAnalytics();
    expect(mockFetch).toHaveBeenCalledTimes(2);
    expect(localStorage.getItem('th_analytics_queue')).toBeNull();
  });

  it('first-touch: parses utm_source + referrer host once per session', async () => {
    window.history.replaceState(
      {},
      '',
      '/?utm_source=instagram&utm_medium=social&utm_campaign=spring-sale',
    );
    __resetAnalyticsForTests({
      hostname: 'shop.example.com',
      userAgent: 'Mozilla/5.0 Chrome/120',
      referrer: 'https://google.com/search?q=cards',
    });

    track('session_start');
    await flushAnalytics();

    const first = lastBody().events[0];
    expect(first.source).toBe('instagram');
    expect(first.campaign).toBe('spring-sale');

    // Landing attribution is captured once: a later landing with different
    // params does not overwrite the session's first touch.
    window.history.replaceState({}, '', '/?utm_source=tiktok');
    track('product_view', { productId: 'prod-9' });
    await flushAnalytics();

    const second = lastBody().events;
    expect(second).toHaveLength(1);
    expect(second[0].source).toBe('instagram');
    expect(second[0].campaign).toBe('spring-sale');
  });

  it('first-touch falls back to referrer host, then direct', async () => {
    __resetAnalyticsForTests({
      hostname: 'shop.example.com',
      userAgent: 'Mozilla/5.0 Chrome/120',
      referrer: 'https://m.facebook.com/some/page',
    });
    track('session_start');
    await flushAnalytics();
    expect(lastBody().events[0].source).toBe('m.facebook.com');

    __resetAnalyticsForTests({
      hostname: 'shop.example.com',
      userAgent: 'Mozilla/5.0 Chrome/120',
      referrer: '',
    });
    localStorage.clear();
    track('session_start');
    await flushAnalytics();
    expect(lastBody().events[0].source).toBe('direct');
  });

  it('session rotates after 30min inactivity', () => {
    const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    const first = getSessionId();
    expect(first).toMatch(uuid);
    expect(getSessionId()).toBe(first);

    // Simulate 31 minutes of inactivity by backdating lastActive.
    const stored = JSON.parse(
      localStorage.getItem('th_session') ?? '{}',
    ) as { lastActive?: number };
    localStorage.setItem(
      'th_session',
      JSON.stringify({ ...stored, lastActive: Date.now() - 31 * 60 * 1000 }),
    );

    const second = getSessionId();
    expect(second).toMatch(uuid);
    expect(second).not.toBe(first);
    expect(getSessionId()).toBe(second);
  });

  it('localhost + bot UA -> track() no-ops (no fetch)', async () => {
    __resetAnalyticsForTests({ hostname: 'localhost' });
    track('session_start');
    track('product_view', { productId: 'prod-1' });
    await flushAnalytics();
    expect(mockFetch).not.toHaveBeenCalled();

    __resetAnalyticsForTests({
      hostname: 'shop.example.com',
      userAgent: 'Googlebot/2.1 (+http://www.google.com/bot.html)',
    });
    track('session_start');
    await flushAnalytics();
    expect(mockFetch).not.toHaveBeenCalled();

    __resetAnalyticsForTests({ hostname: 'admin.shop.example.com' });
    track('session_start');
    await flushAnalytics();
    expect(mockFetch).not.toHaveBeenCalled();
  });
});
