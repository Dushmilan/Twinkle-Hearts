interface OrderForMessage {
  id: string;
  customerName: string;
  customerPhone: string;
  deliverySpeed?: string | null;
  deliveryAddress?: string | null;
  items: Array<{
    productName: string;
    quantity: number;
    price: number;
  }>;
  subtotal: number;
  tax: number;
  deliveryFee?: number;
  total: number;
}

// WhatsApp messages are trusted by the store owner and rendered with
// line/format semantics. Strip control characters, line separators and bidi
// overrides so customer-supplied values cannot forge or reorder message lines.
// Zero-width joiners/non-joiners are preserved for Indic scripts.
// The control-character ranges below are intentional (this is a sanitizer),
// not accidental — hence the no-control-regex exemption.
// eslint-disable-next-line no-control-regex
const UNSAFE_MESSAGE_CHARACTERS = /[\u0000-\u001F\u007F-\u009F\u2028\u2029\u202A-\u202E\u2066-\u2069]/g;

function sanitizeLine(value: string, maxLength: number): string {
  return value
    .replace(UNSAFE_MESSAGE_CHARACTERS, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLength);
}

export function formatOrderMessage(order: OrderForMessage): string {
  const itemsList = order.items
    .map((item, idx) => `${idx + 1}. ${sanitizeLine(item.productName, 120)} x${item.quantity} - ₹${item.price}`)
    .join('\n');

  const deliveryLine =
    (order.deliveryFee ?? 0) > 0
      ? `*Delivery (rush):* ₹${order.deliveryFee}`
      : '*Delivery:* Standard (free)';
  const addressLine = order.deliveryAddress
    ? `*Address:* ${sanitizeLine(order.deliveryAddress, 200)}\n`
    : '';

  return [
    '🛒 *NEW ORDER REQUEST*',
    '━━━━━━━━━━━━━━━━━━━━',
    `*Order ID:* ${order.id.slice(0, 8).toUpperCase()}`,
    `*Customer:* ${sanitizeLine(order.customerName, 80)}`,
    `*Phone:* ${sanitizeLine(order.customerPhone, 20)}`,
    addressLine ? addressLine.trimEnd() : null,
    '━━━━━━━━━━━━━━━━━━━━',
    '*Items:*',
    itemsList,
    '━━━━━━━━━━━━━━━━━━━━',
    `*Subtotal:* ₹${order.subtotal}`,
    `*Tax (18%):* ₹${order.tax}`,
    deliveryLine,
    `*TOTAL:* ₹${order.total}`,
    '━━━━━━━━━━━━━━━━━━━━',
  ].filter((line): line is string => line !== null).join('\n');
}

export function buildWhatsAppDeepLink(businessNumber: string, message: string): string {
  return `https://wa.me/${businessNumber}?text=${encodeURIComponent(message)}`;
}
