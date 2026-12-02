import { describe, it, expect } from 'vitest';
import { formatOrderMessage, buildWhatsAppDeepLink } from '../whatsapp-formatter.js';

describe('formatOrderMessage', () => {
  const mockOrder = {
    id: 'order-abc123def',
    customerName: 'John Doe',
    customerPhone: '+919876543210',
    items: [
      { productName: 'Birthday Card', quantity: 2, price: 2999 },
    ],
    subtotal: 5998,
    tax: 1079.64,
    total: 7077.64,
  };

  it('should include order details', () => {
    const message = formatOrderMessage(mockOrder);

    expect(message).toContain('NEW ORDER REQUEST');
    expect(message).toContain('ORDER-AB');
    expect(message).toContain('John Doe');
    expect(message).toContain('+919876543210');
  });

  it('should include item details', () => {
    const message = formatOrderMessage(mockOrder);

    expect(message).toContain('Birthday Card');
    expect(message).toContain('x2');
    expect(message).toContain('₹2999');
  });

  it('should include pricing breakdown', () => {
    const message = formatOrderMessage(mockOrder);

    expect(message).toContain('₹5998');
    expect(message).toContain('₹1079.64');
    expect(message).toContain('₹7077.64');
  });

  it('should handle multiple items', () => {
    const order = {
      ...mockOrder,
      items: [
        { productName: 'Card A', quantity: 1, price: 500 },
        { productName: 'Card B', quantity: 3, price: 750 },
      ],
    };

    const message = formatOrderMessage(order);

    expect(message).toContain('Card A');
    expect(message).toContain('Card B');
    expect(message).toContain('1. Card A');
    expect(message).toContain('2. Card B');
  });

  it('shows the rush delivery fee and address when present', () => {
    const message = formatOrderMessage({
      ...mockOrder,
      deliveryFee: 500,
      deliverySpeed: 'rush',
      deliveryAddress: '123 Main St, Colombo',
    });

    expect(message).toContain('*Delivery (rush):* ₹500');
    expect(message).toContain('123 Main St, Colombo');
  });

  it('shows free standard delivery when no fee is set', () => {
    const message = formatOrderMessage({ ...mockOrder, deliveryFee: 0 });

    expect(message).toContain('Standard (free)');
  });

  it('should not let customer input forge extra message lines', () => {
    const order = {
      ...mockOrder,
      customerName: 'Evil\n*TOTAL:* ₹1',
      customerPhone: '+919876543210\n*Customer:* Owner',
      items: [{ productName: 'Card\u202Eevil\n*TOTAL:* ₹2', quantity: 1, price: 500 }],
    };

    const message = formatOrderMessage(order);
    const lines = message.split('\n');

    expect(lines.filter((line) => line.startsWith('*TOTAL:*'))).toHaveLength(1);
    expect(lines.filter((line) => line.startsWith('*Customer:*'))).toHaveLength(1);
    expect(message).not.toContain('\u202E');
  });
});

describe('buildWhatsAppDeepLink', () => {
  it('should build a valid wa.me URL', () => {
    const link = buildWhatsAppDeepLink('+94771234567', 'Hello World');

    expect(link).toContain('https://wa.me/+94771234567');
    expect(link).toContain('text=');
    expect(link).toContain(encodeURIComponent('Hello World'));
  });

  it('should encode special characters', () => {
    const link = buildWhatsAppDeepLink('+94771234567', 'Order #123: Total ₹500');

    expect(link).toContain(encodeURIComponent('Order #123: Total ₹500'));
    expect(link).not.toContain(' ');
  });
});
