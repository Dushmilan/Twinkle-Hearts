import { describe, it, expect, vi } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const stubs = vi.hoisted(() => {
  const client = {
    user: { tag: 'user' },
    analyticsEvent: { tag: 'analyticsEvent' },
  };
  return {
    client,
    PrismaClient: vi.fn(() => client),
    PrismaD1: vi.fn((db: unknown) => ({ db })),
  };
});

vi.mock('@prisma/client', () => ({ PrismaClient: stubs.PrismaClient }));
vi.mock('@prisma/adapter-d1', () => ({ PrismaD1: stubs.PrismaD1 }));

import { getPrismaRepository } from '../prisma.js';

const here = dirname(fileURLToPath(import.meta.url));
// backend/src/lib/__tests__ -> backend/
const backendRoot = join(here, '..', '..', '..');

function readRepoFile(relativePath: string): string {
  const fullPath = join(backendRoot, relativePath);
  if (!existsSync(fullPath)) throw new Error(`missing required file: ${relativePath}`);
  return readFileSync(fullPath, 'utf8');
}

describe('analytics schema (Task 1)', () => {
  it('exposes the prisma.analyticsEvent delegate via getPrismaRepository', () => {
    const repo = getPrismaRepository({} as unknown as D1Database);

    expect(repo.analyticsEvent).toBe(stubs.client.analyticsEvent);
  });

  it('defines the AnalyticsEvent model with required fields and indexes', () => {
    const schema = readRepoFile(join('prisma', 'schema.prisma'));

    expect(schema).toContain('model AnalyticsEvent');
    expect(schema).toContain('sessionId String');
    expect(schema).toContain('@@index([sessionId])');
    expect(schema).toContain('@@index([event, createdAt])');
    expect(schema).toContain('@@index([productId, event])');
  });

  it('adds nullable sessionId to Order', () => {
    const schema = readRepoFile(join('prisma', 'schema.prisma'));
    const orderBlock = schema.slice(schema.indexOf('model Order {'));

    expect(schema).toContain('model Order {');
    expect(orderBlock).toMatch(/sessionId\s+String\?/);
  });

  it('ships a D1 mirror with AnalyticsEvent table + Order.sessionId column', () => {
    const mirror = readRepoFile(join('migrations', '0003_analytics-events.sql'));

    expect(mirror).toContain('CREATE TABLE "AnalyticsEvent"');
    expect(mirror).toContain('ALTER TABLE "Order" ADD COLUMN "sessionId"');
  });

  it('ships a Prisma migration creating AnalyticsEvent', () => {
    const migration = readRepoFile(
      join('prisma', 'migrations', '20261203_analytics_events', 'migration.sql'),
    );

    expect(migration).toContain('CREATE TABLE "AnalyticsEvent"');
  });
});
