// Shared validators for Twinkle-Hearts

import { z } from 'zod';

// Phone number validator (Indian format)
export const phoneSchema = z
  .string()
  .min(10, 'Phone number must be at least 10 digits')
  .max(15, 'Phone number must be at most 15 digits')
  .regex(/^[\d\s+\-()]+$/, 'Invalid phone number format');

// Email validator
export const emailSchema = z.string().email('Invalid email address');

// Name validator
export const nameSchema = z
  .string()
  .min(2, 'Name must be at least 2 characters')
  .max(100, 'Name must be at most 100 characters');

// Price validator
export const priceSchema = z
  .number()
  .positive('Price must be positive')
  .max(999999.99, 'Price is too high');

// Quantity validator
export const quantitySchema = z
  .number()
  .int('Quantity must be a whole number')
  .positive('Quantity must be positive')
  .max(999, 'Quantity is too high');

// UUID validator
export const uuidSchema = z.string().uuid('Invalid ID format');

// Cart item validator
export const cartItemSchema = z.object({
  productId: uuidSchema,
  quantity: quantitySchema,
  price: priceSchema.optional(),
});

// Order creation validator
export const deliverySpeedSchema = z.enum(['standard', 'rush']);

export const orderCreationSchema = z.object({
  items: z.array(cartItemSchema).min(1, 'Cart cannot be empty').max(50, 'Maximum 50 items per order'),
  customerName: nameSchema,
  customerPhone: phoneSchema,
  deliverySpeed: deliverySpeedSchema.optional().default('standard'),
  deliveryAddress: z.string().max(500, 'Delivery address is too long').optional(),
});

// Utility functions
export function validatePhoneNumber(phone: string): boolean {
  return phoneSchema.safeParse(phone).success;
}

export function validateEmail(email: string): boolean {
  return emailSchema.safeParse(email).success;
}

export function validatePrice(price: number): boolean {
  return priceSchema.safeParse(price).success;
}

export function formatPhoneNumber(phone: string): string {
  // Remove all non-digit characters except +
  return phone.replace(/[^\d+]/g, '');
}

// Normalize a phone number for wa.me links: strip whitespace/separators, then
// drop a trunk-prefix 0 that follows the country code (e.g. +94 077… → +9477…).
// A leading 0 after the country code is a domestic trunk prefix and makes the
// wa.me target wrong; the regex length check still applies upstream.
export function normalizePhoneForWhatsApp(phone: string): string {
  const cleaned = formatPhoneNumber(phone);
  const match = /^(\+\d{1,4})0(\d{6,14})$/.exec(cleaned);
  if (match) return `${match[1]}${match[2]}`;
  return cleaned;
}

export function formatCurrency(amount: number): string {
  return `₹${amount.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}
