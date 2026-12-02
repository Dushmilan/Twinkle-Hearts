import type { PricingResult } from './types.js';

export const RUSH_DELIVERY_FEE = 500; // LKR flat fee, must match frontend + shared constant

export function deliveryFeeFor(speed: string | undefined): number {
  return speed === 'rush' ? RUSH_DELIVERY_FEE : 0;
}

export function computePricing(
  items: Array<{ currentPrice: number; quantity: number }>,
  taxRate: number,
  deliverySpeed?: string
): PricingResult {
  const subtotal = items.reduce((sum, item) => sum + item.currentPrice * item.quantity, 0);
  const tax = Math.round(subtotal * taxRate * 100) / 100;
  // Delivery is a flat fee on top, not part of the VAT base (matches checkout).
  const deliveryFee = deliveryFeeFor(deliverySpeed);
  return { subtotal, taxRate, tax, deliveryFee, total: subtotal + tax + deliveryFee };
}
