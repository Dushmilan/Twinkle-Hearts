import { describe, it, expect } from 'vitest';
import { isAdminHost } from '../hostMode';

describe('hostMode', () => {
  it('treats admin.* hostnames as admin', () => {
    expect(isAdminHost('admin.twinkle-hearts.pages.dev')).toBe(true);
  });

  it('treats shop hostnames as shop', () => {
    expect(isAdminHost('twinkle-hearts.pages.dev')).toBe(false);
  });

  it('normalizes case and trailing dot', () => {
    expect(isAdminHost('ADMIN.Example.COM.')).toBe(true);
  });

  it('ignores ?admin=1 on production hosts', () => {
    expect(isAdminHost('twinkle-hearts.pages.dev', '?admin=1')).toBe(false);
  });

  it('honors ?admin=1 on localhost', () => {
    expect(isAdminHost('localhost:5173', '?admin=1')).toBe(true);
  });
});
