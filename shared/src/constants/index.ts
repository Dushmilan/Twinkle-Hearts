// Shared constants for Twinkle-Hearts

// NOTE: `process` does not exist in browsers or on Workers — read it defensively
// so importing this module can never throw at module-evaluation time (that
// whitescreens the whole app in dev, where Vite evaluates every barrel
// re-export instead of tree-shaking unused ones away like the prod build).
const ENV_WHATSAPP_NUMBER = (
  globalThis as { process?: { env?: Record<string, string | undefined> } }
).process?.env?.WHATSAPP_BUSINESS_NUMBER;

export const WHATSAPP_NUMBER = ENV_WHATSAPP_NUMBER || '947XXXXXXXX';

export const TAX_RATE = 0.18; // 18% VAT

export const RUSH_DELIVERY_FEE = 500; // LKR, charged when deliverySpeed is 'rush'

export const DELIVERY_SPEEDS = ['standard', 'rush'] as const;
export type DeliverySpeed = (typeof DELIVERY_SPEEDS)[number];

export const CURRENCY = {
  code: 'LKR',
  symbol: 'Rs.',
  locale: 'en-LK',
} as const;

export const API_ENDPOINTS = {
  PRODUCTS: '/api/products',
  CART_SYNC: '/api/cart/sync',
  ORDERS_CREATE: '/api/orders/create',
  ORDERS_GET: (orderId: string) => `/api/orders/${orderId}`,
} as const;

export const WHATSAPP_MESSAGE_TEMPLATES = {
  ORDER_REQUEST: (order: {
    id: string;
    customerName: string;
    customerPhone: string;
    items: Array<{ name: string; quantity: number; price: number }>;
    subtotal: number;
    tax: number;
    total: number;
  }) => `
🛒 *NEW ORDER REQUEST*
━━━━━━━━━━━━━━━━━━━━
*Order ID:* ${order.id.slice(0, 8).toUpperCase()}
*Customer:* ${order.customerName}
*Phone:* ${order.customerPhone}
━━━━━━━━━━━━━━━━━━━━
*Items:*
${order.items.map((item, idx) => `${idx + 1}. ${item.name} x${item.quantity} - Rs. ${item.price}`).join('\n')}
━━━━━━━━━━━━━━━━━━━━
*Subtotal:* Rs. ${order.subtotal}
*Tax (18%):* Rs. ${order.tax}
*TOTAL:* Rs. ${order.total}
━━━━━━━━━━━━━━━━━━━━
  `.trim(),
};

export const PWA_CONFIG = {
  name: 'Twinkle-Hearts — Greeting Cards',
  short_name: 'TwinkleHearts',
  description: 'Beautiful greeting cards delivered with love via WhatsApp',
  theme_color: '#9E2B25',
  background_color: '#F9F0E3',
  display: 'standalone',
  start_url: '/',
} as const;
