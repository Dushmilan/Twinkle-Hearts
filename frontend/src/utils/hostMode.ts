function normalizeHostname(hostname: string): string {
  return hostname.toLowerCase().replace(/:\d+$/, '').replace(/\.+$/, '');
}

function adminHostAllowlist(): string[] {
  const raw = import.meta.env.VITE_ADMIN_HOSTNAMES as string | undefined;
  if (!raw) return [];
  return raw
    .split(',')
    .map((h) => normalizeHostname(h.trim()))
    .filter(Boolean);
}

function isLocalHostname(normalized: string): boolean {
  return (
    normalized === 'localhost' ||
    normalized === '127.0.0.1' ||
    normalized === '[::1]'
  );
}

export function isAdminHost(hostname?: string, search?: string): boolean {
  const rawHost =
    hostname ?? (typeof window !== 'undefined' ? window.location.hostname : '');
  const normalized = normalizeHostname(rawHost);
  if (!normalized) return false;

  if (
    normalized.split('.')[0] === 'admin' ||
    adminHostAllowlist().includes(normalized)
  ) {
    return true;
  }

  const rawSearch =
    search ?? (typeof window !== 'undefined' ? window.location.search : '');
  if (rawSearch) {
    const params = new URLSearchParams(
      rawSearch.startsWith('?') ? rawSearch : `?${rawSearch}`,
    );
    if (params.get('admin') === '1' && isLocalHostname(normalized)) {
      return true;
    }
  }

  return false;
}

export function getAdminUrl(): string {
  const configured = import.meta.env.VITE_ADMIN_URL as string | undefined;
  if (configured) return configured.replace(/\/+$/, '');
  if (typeof window !== 'undefined') return window.location.origin;
  return '';
}

export function getShopUrl(): string {
  const configured = import.meta.env.VITE_SHOP_URL as string | undefined;
  if (configured) return configured.replace(/\/+$/, '');
  if (typeof window !== 'undefined') return window.location.origin;
  return '';
}
