import type { PrismaRepository } from '../prisma.js';
import { computePricing } from './pricing-engine.js';
import { formatOrderMessage, buildWhatsAppDeepLink } from './whatsapp-formatter.js';
import type { OrderIntakeInput, OrderIntakeResult } from './types.js';

export async function processOrder(
  prisma: PrismaRepository,
  env: { TAX_RATE?: string; WHATSAPP_BUSINESS_NUMBER: string },
  input: OrderIntakeInput
): Promise<OrderIntakeResult> {
  const { userId, customerName, customerPhone, deliverySpeed, deliveryAddress, items, sessionId } = input;

  const taxRate = parseFloat(env.TAX_RATE || '0.18');
  const pricing = computePricing(items, taxRate, deliverySpeed);

  // Single nested write: Prisma executes order + items atomically in one
  // statement. No interactive $transaction wrapper — Cloudflare D1 rejects it.
  const order = await prisma.order.create({
      data: {
        userId,
        customerName,
        customerPhone,
        subtotal: pricing.subtotal,
        tax: pricing.tax,
        deliveryFee: pricing.deliveryFee,
        total: pricing.total,
        deliverySpeed: deliverySpeed ?? 'standard',
        deliveryAddress: deliveryAddress ?? null,
        sessionId: sessionId ?? null,
        status: 'PENDING_WHATSAPP_CONFIRMATION',
        items: {
          create: items.map((item) => ({
            productId: item.productId,
            productName: item.productName,
            quantity: item.quantity,
            price: item.currentPrice,
          })),
        },
        priceSnapshot: JSON.stringify(
          items.map((item) => ({
            productId: item.productId,
            priceAtOrder: item.currentPrice,
          }))
        ),
      },
      include: { items: true },
  });

  const whatsappMessage = formatOrderMessage(order);
  const whatsappDeepLink = buildWhatsAppDeepLink(env.WHATSAPP_BUSINESS_NUMBER, whatsappMessage);

  return { order, whatsappDeepLink };
}
