/**
 * First-party analytics client helper.
 *
 * Fire-and-forget by design: every public function is wrapped in try/catch
 * and never throws into UI code. Events are batched (cap 20 events / ~10KB),
 * flushed on batch-full, every ~15s, and on `visibilitychange=hidden` via
 * `fetch(..., { keepalive: true })`. Failed flushes persist to a
 * `localStorage` queue retried on `online`.
 *
 * Failure-only logging: the only log this module emits is one `console.warn`
 * when queued events must be dropped because the offline queue is full. No
 * event names, session ids, or payloads are ever logged.
 *
 * Skipped (track() no-ops, nothing is sent): localhost hostnames, admin
 * subdomains, and known bot user agents (heuristic v1).
 */

export type AnalyticsEventName =
  | 'session_start'
  | 'product_view'
  | 'add_to_cart'
  | 'wishlist_add'
  | 'checkout_start'
  | 'order_placed'
  | 'whatsapp_click';

export interface TrackOptions {
  productId?: string;
  path?: string;
}

interface AnalyticsPayload {
  event: AnalyticsEventName;
  sessionId: string;
  path?: string;
  productId?: string;
  source?: string;
  campaign?: string;
}

interface SessionRecord {
  id: string;
  lastActive: number;
  source?: string;
  campaign?: string;
}

const CLIENT_KEY = 'th_client';
const SESSION_KEY = 'th_session';
const QUEUE_KEY = 'th_analytics_queue';

const SESSION_TIMEOUT_MS = 30 * 60 * 1000;
const BATCH_MAX_EVENTS = 20;
const BATCH_MAX_BYTES = 10 * 1024;
const FLUSH_INTERVAL_MS = 15 * 1000;
const MAX_QUEUE_EVENTS = 100;

const BOT_UA_PATTERN =
  /bot|crawl|spider|slurp|mediapartners|baidu|yandex|sogou|exabot|facebot|ia_archiver|facebookexternalhit|twitterbot|linkedinbot|embedly|quora|pinterest|slackbot|discordbot|telegrambot|whatsapp/i;

const LOCAL_HOSTNAMES = new Set(['localhost', '127.0.0.1', '[::1]', '']);

let batch: AnalyticsPayload[] = [];
let flushTimer: ReturnType<typeof setInterval> | null = null;
let listenersInstalled = false;
let flushInFlight = false;

/** Test-only overrides (set via `__resetAnalyticsForTests`). Never set in prod. */
let testOverrides: {
  hostname?: string;
  userAgent?: string;
  referrer?: string;
} | null = null;

function newUuid(): string {
  try {
    const c = globalThis.crypto;
    if (c && typeof c.randomUUID === 'function') return c.randomUUID();
  } catch {
    // fall through to the Math.random fallback below
  }
  // RFC 4122 v4 fallback (valid uuid shape for the server's uuid check).
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (ch) => {
    const r = Math.floor(Math.random() * 16);
    const v = ch === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

function readStorage(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStorage(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Storage full/blocked: analytics must never break the shop.
  }
}

function removeStorage(key: string): void {
  try {
    localStorage.removeItem(key);
  } catch {
    // ignore
  }
}

function getHostname(): string {
  if (testOverrides?.hostname !== undefined) return testOverrides.hostname;
  try {
    return window.location.hostname.toLowerCase();
  } catch {
    return '';
  }
}

function getUserAgent(): string {
  if (testOverrides?.userAgent !== undefined) return testOverrides.userAgent;
  try {
    return navigator.userAgent ?? '';
  } catch {
    return '';
  }
}

function getReferrer(): string {
  if (testOverrides?.referrer !== undefined) return testOverrides.referrer;
  try {
    return document.referrer ?? '';
  } catch {
    return '';
  }
}

function getSearchParams(): URLSearchParams {
  try {
    return new URLSearchParams(window.location.search);
  } catch {
    return new URLSearchParams();
  }
}

export function shouldSkipAnalytics(): boolean {
  try {
    if (typeof window === 'undefined') return true;
    const hostname = getHostname();
    if (LOCAL_HOSTNAMES.has(hostname)) return true;
    if (hostname === 'admin' || hostname.startsWith('admin.')) return true;
    if (BOT_UA_PATTERN.test(getUserAgent())) return true;
    return false;
  } catch {
    return true;
  }
}

function referrerHost(referrer: string): string | null {
  try {
    if (!referrer) return null;
    const host = new URL(referrer).hostname.toLowerCase();
    return host || null;
  } catch {
    return null;
  }
}

function captureFirstTouch(): { source: string; campaign?: string } {
  const params = getSearchParams();
  const utmSource = (params.get('utm_source') || '').trim().slice(0, 60);
  const utmCampaign = (params.get('utm_campaign') || '').trim().slice(0, 80);
  if (utmSource) {
    return utmCampaign
      ? { source: utmSource, campaign: utmCampaign }
      : { source: utmSource };
  }
  const host = referrerHost(getReferrer());
  if (host) return { source: host.slice(0, 60) };
  return { source: 'direct' };
}

function loadSession(): SessionRecord | null {
  try {
    const raw = readStorage(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SessionRecord>;
    if (typeof parsed.id !== 'string' || typeof parsed.lastActive !== 'number') {
      return null;
    }
    return {
      id: parsed.id,
      lastActive: parsed.lastActive,
      source: typeof parsed.source === 'string' ? parsed.source : undefined,
      campaign:
        typeof parsed.campaign === 'string' ? parsed.campaign : undefined,
    };
  } catch {
    return null;
  }
}

function saveSession(session: SessionRecord): void {
  writeStorage(SESSION_KEY, JSON.stringify(session));
}

function getOrCreateSession(now: number = Date.now()): SessionRecord {
  const existing = loadSession();
  if (
    existing &&
    Number.isFinite(existing.lastActive) &&
    now - existing.lastActive <= SESSION_TIMEOUT_MS
  ) {
    const refreshed: SessionRecord = { ...existing, lastActive: now };
    saveSession(refreshed);
    return refreshed;
  }
  const touch = captureFirstTouch();
  const fresh: SessionRecord = {
    id: newUuid(),
    lastActive: now,
    source: touch.source,
    campaign: touch.campaign,
  };
  saveSession(fresh);
  return fresh;
}

/** Rotating anonymous session id (new uuid after 30 min of inactivity). */
export function getSessionId(): string {
  try {
    return getOrCreateSession().id;
  } catch {
    return newUuid();
  }
}

function getClientId(): string {
  try {
    const existing = readStorage(CLIENT_KEY);
    if (existing) return existing;
    const id = newUuid();
    writeStorage(CLIENT_KEY, id);
    return id;
  } catch {
    return newUuid();
  }
}

function currentPath(): string {
  try {
    return window.location.pathname.slice(0, 200);
  } catch {
    return '';
  }
}

function batchBytes(events: AnalyticsPayload[]): number {
  try {
    return JSON.stringify({ events }).length;
  } catch {
    return 0;
  }
}

function readQueue(): AnalyticsPayload[] {
  try {
    const raw = readStorage(QUEUE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (e): e is AnalyticsPayload =>
        typeof e === 'object' &&
        e !== null &&
        typeof (e as AnalyticsPayload).event === 'string' &&
        typeof (e as AnalyticsPayload).sessionId === 'string',
    );
  } catch {
    return [];
  }
}

function isOnline(): boolean {
  try {
    return navigator.onLine !== false;
  } catch {
    return true;
  }
}

async function postBatch(events: AnalyticsPayload[]): Promise<boolean> {
  try {
    if (typeof fetch === 'undefined') return false;
    const response = await fetch('/api/analytics/events', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ events }),
      keepalive: true,
    });
    return response.ok;
  } catch {
    return false;
  }
}

function ensureListeners(): void {
  if (listenersInstalled) return;
  try {
    if (typeof window === 'undefined' || typeof document === 'undefined') {
      return;
    }
    document.addEventListener('visibilitychange', () => {
      try {
        if (document.visibilityState === 'hidden') {
          void flushAnalytics();
        }
      } catch {
        // never throw
      }
    });
    window.addEventListener('online', () => {
      try {
        void flushAnalytics();
      } catch {
        // never throw
      }
    });
    if (flushTimer === null) {
      flushTimer = setInterval(() => {
        try {
          if (batch.length > 0) void flushAnalytics();
        } catch {
          // never throw
        }
      }, FLUSH_INTERVAL_MS);
      // Don't keep Node/vitest workers alive past their tests.
      const t = flushTimer as unknown as { unref?: () => void };
      if (typeof t.unref === 'function') t.unref();
    }
    listenersInstalled = true;
  } catch {
    // never throw
  }
}

/**
 * Queue an analytics event. Fire-and-forget: no-ops on localhost /
 * admin hosts / bot UAs, and never throws.
 */
export function track(event: AnalyticsEventName, opts?: TrackOptions): void {
  try {
    if (shouldSkipAnalytics()) return;
    getClientId();
    const session = getOrCreateSession();
    const payload: AnalyticsPayload = {
      event,
      sessionId: session.id,
    };
    const path = (opts?.path ?? currentPath()).slice(0, 200);
    if (path) payload.path = path;
    if (opts?.productId) payload.productId = opts.productId.slice(0, 100);
    if (session.source) payload.source = session.source.slice(0, 60);
    if (session.campaign) payload.campaign = session.campaign.slice(0, 80);
    batch.push(payload);
    ensureListeners();
    if (
      batch.length >= BATCH_MAX_EVENTS ||
      batchBytes(batch) >= BATCH_MAX_BYTES
    ) {
      void flushAnalytics();
    }
  } catch {
    // never throw into UI code
  }
}

/**
 * Flush the in-memory batch plus any persisted offline queue, in
 * server-accepted chunks of 20. Never throws; failures are re-queued
 * silently, with one `console.warn` only when events must be dropped
 * because the offline queue is full.
 */
export async function flushAnalytics(): Promise<void> {
  try {
    if (flushInFlight) return;
    const pending: AnalyticsPayload[] = [...readQueue(), ...batch];
    if (pending.length === 0) return;
    batch = [];
    // Hold everything in memory from here: re-queue from `pending` only,
    // otherwise queue items would be duplicated on a partial failure.
    removeStorage(QUEUE_KEY);
    flushInFlight = true;
    try {
      let sent = 0;
      for (let i = 0; i < pending.length; i += BATCH_MAX_EVENTS) {
        const chunk = pending.slice(i, i + BATCH_MAX_EVENTS);
        const ok = await postBatch(chunk);
        if (!ok) break;
        sent += chunk.length;
      }
      const remaining = pending.slice(sent);
      if (remaining.length === 0) {
        return;
      }
      const combined = remaining.slice(-MAX_QUEUE_EVENTS);
      writeStorage(QUEUE_KEY, JSON.stringify(combined));
      if (remaining.length > MAX_QUEUE_EVENTS) {
        console.warn('[analytics] flush failed', {
          queued: combined.length,
          online: isOnline(),
        });
      }
    } finally {
      flushInFlight = false;
    }
  } catch {
    // never throw into UI code
  }
}

/**
 * Test-only reset: clears the in-memory batch, stops the flush timer, and
 * optionally overrides the detected hostname / user agent / referrer so
 * tests can deterministically exercise skip logic. Never call in prod code.
 */
export function __resetAnalyticsForTests(overrides?: {
  hostname?: string;
  userAgent?: string;
  referrer?: string;
}): void {
  batch = [];
  flushInFlight = false;
  if (flushTimer !== null) {
    clearInterval(flushTimer);
    flushTimer = null;
  }
  testOverrides = overrides ?? null;
}
