export const STATUS_LABEL: Record<string, string> = {
  PENDING_WHATSAPP_CONFIRMATION: 'Pending',
  CONFIRMED: 'Confirmed',
  SHIPPED: 'Shipped',
  DELIVERED: 'Delivered',
  CANCELLED: 'Cancelled',
};

const STATUS_BADGE_CLASS: Record<string, string> = {
  PENDING_WHATSAPP_CONFIRMATION: 'badge-bronze',
  CONFIRMED: 'badge-teal',
  SHIPPED: 'badge-plum',
  DELIVERED: 'badge-plum',
  CANCELLED: 'badge-gray',
};

export function statusLabel(status: string): string {
  return (
    STATUS_LABEL[status] ??
    status
      .toLowerCase()
      .split('_')
      .map((w) => w[0].toUpperCase() + w.slice(1))
      .join(' ')
  );
}

export function statusBadgeClass(status: string): string {
  return STATUS_BADGE_CLASS[status] ?? 'badge-gray';
}

/** Human labels for analytics funnel steps (never show raw snake_case to the admin). */
export const FUNNEL_LABELS: Record<string, string> = {
  session_start: 'Sessions',
  product_view: 'Viewed a card',
  add_to_cart: 'Added to cart',
  wishlist_add: 'Wishlisted',
  checkout_start: 'Started checkout',
  order_placed: 'Placed order',
  whatsapp_click: 'Opened WhatsApp',
};

export function funnelLabel(event: string): string {
  return FUNNEL_LABELS[event] ?? statusLabel(event);
}

export function formatAdminDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return `${d.toLocaleDateString('en-LK', { year: 'numeric', month: 'short', day: 'numeric' })}, ${d.toLocaleTimeString('en-LK', { hour: '2-digit', minute: '2-digit' })}`;
}

/**
 * Normalize an LK customer phone to a wa.me click-to-chat link.
 * Drops a trunk-prefix 0 after +94, adds +94 when missing.
 */
export function customerWhatsAppLink(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  const normalized = digits.startsWith('0')
    ? `94${digits.slice(1)}`
    : digits.startsWith('94')
      ? digits
      : `94${digits}`;
  return `https://wa.me/${normalized}`;
}
