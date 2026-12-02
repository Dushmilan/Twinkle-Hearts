import { describe, it, expect } from 'vitest';
import worker from '../../worker.js';

function mockEnv(corsOrigin: string): any {
  return {
    DB: { prepare: () => ({ run: async () => ({}) }) },
    KV: { get: async () => null },
    CORS_ORIGIN: corsOrigin,
  };
}

const LIST = 'https://shop.example.com, https://admin.example.com/';

describe('CORS origins (shop + admin hosts)', () => {
  it('allows the admin host alongside the shop host', async () => {
    const res = await worker.fetch(
      new Request('http://localhost/health', {
        headers: { Origin: 'https://admin.example.com' },
      }),
      mockEnv(LIST),
    );
    expect(res.headers.get('access-control-allow-origin')).toBe(
      'https://admin.example.com',
    );
  });

  it('still allows the shop host', async () => {
    const res = await worker.fetch(
      new Request('http://localhost/health', {
        headers: { Origin: 'https://shop.example.com' },
      }),
      mockEnv(LIST),
    );
    expect(res.headers.get('access-control-allow-origin')).toBe(
      'https://shop.example.com',
    );
  });

  it('rejects unlisted origins and tolerates spaces/trailing slash in config', async () => {
    const res = await worker.fetch(
      new Request('http://localhost/health', {
        headers: { Origin: 'https://evil.example.com' },
      }),
      mockEnv(LIST),
    );
    expect(res.headers.get('access-control-allow-origin')).toBeNull();
  });

  it('keeps working with a single-origin value', async () => {
    const res = await worker.fetch(
      new Request('http://localhost/health', {
        headers: { Origin: 'https://shop.example.com' },
      }),
      mockEnv('https://shop.example.com'),
    );
    expect(res.headers.get('access-control-allow-origin')).toBe(
      'https://shop.example.com',
    );
  });

  it('does not break requests without an Origin header', async () => {
    const res = await worker.fetch(
      new Request('http://localhost/health'),
      mockEnv(LIST),
    );
    expect(res.status).toBe(200);
  });
});
