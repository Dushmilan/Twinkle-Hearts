-- Analytics events pipeline (D1 mirror of prisma/migrations/20261203_analytics_events).
-- Plain CREATE + ALTERs (D1-safe), matching Prisma output exactly; REAL->TEXT
-- types and DATETIME dates per existing mirrors.
-- Fresh DBs get this via `wrangler d1 migrations apply`; live D1 (0 analytics
-- rows, sessionId nullable) runs the same statements with zero data risk.
CREATE TABLE "AnalyticsEvent" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "sessionId" TEXT NOT NULL,
    "userId" TEXT,
    "event" TEXT NOT NULL,
    "path" TEXT,
    "productId" TEXT,
    "source" TEXT,
    "campaign" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "AnalyticsEvent_sessionId_idx" ON "AnalyticsEvent"("sessionId");
CREATE INDEX "AnalyticsEvent_event_createdAt_idx" ON "AnalyticsEvent"("event", "createdAt");
CREATE INDEX "AnalyticsEvent_productId_event_idx" ON "AnalyticsEvent"("productId", "event");
ALTER TABLE "Order" ADD COLUMN "sessionId" TEXT;
