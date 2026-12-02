import { Hono } from 'hono';
import { z } from 'zod';
import { analyticsRateLimit } from '../middleware/rateLimiter.js';
import { BadRequestError } from '../middleware/errorHandler.js';
import { getPrismaRepository } from '../lib/prisma.js';
import type { Env, Variables } from '../types.js';

type AnalyticsEnv = { Bindings: Env; Variables: Variables };

const ANALYTICS_EVENT_NAMES = [
  'session_start',
  'product_view',
  'add_to_cart',
  'wishlist_add',
  'checkout_start',
  'order_placed',
  'whatsapp_click',
] as const;

const analyticsEventSchema = z.object({
  event: z.enum(ANALYTICS_EVENT_NAMES),
  sessionId: z.string().uuid(),
  userId: z.string().uuid().nullish(),
  path: z.string().max(200).optional(),
  productId: z.string().max(100).optional(),
  source: z.string().max(60).optional(),
  campaign: z.string().max(80).optional(),
});

const analyticsBatchSchema = z.object({
  events: z.array(analyticsEventSchema).min(1).max(20),
});

type AnalyticsEventInput = z.infer<typeof analyticsEventSchema>;

const router = new Hono<AnalyticsEnv>();

// Anonymous ingest: NO authenticate. Per-IP burst protection comes from
// analyticsRateLimit (own ratelimit:analytics:<ip> bucket, 60/15min).
router.post('/events', analyticsRateLimit, async (c) => {
  let input: { events: AnalyticsEventInput[] };
  try {
    input = analyticsBatchSchema.parse(await c.req.json());
  } catch (error) {
    if (error instanceof z.ZodError) {
      const messages = error.errors.map((e) => e.message).join(', ');
      throw new BadRequestError(messages);
    }
    throw error;
  }

  const prisma = getPrismaRepository(c.env.DB);

  // D1-safe sequential loop (max 20): createMany support on the D1 adapter
  // is not guaranteed, and a short loop keeps the write path portable.
  for (const event of input.events) {
    await prisma.analyticsEvent.create({
      data: {
        event: event.event,
        sessionId: event.sessionId,
        userId: event.userId ?? null,
        path: event.path ?? null,
        productId: event.productId ?? null,
        source: event.source ?? null,
        campaign: event.campaign ?? null,
      },
    });
  }

  return c.json({ success: true, received: input.events.length });
});

export default router;
