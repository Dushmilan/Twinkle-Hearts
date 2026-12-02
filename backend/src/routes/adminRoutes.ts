import { Hono, type Context } from 'hono';
import { authenticate, requireAdmin } from '../middleware/auth.js';
import { z } from 'zod';
import {
  getDashboardStats, createProduct, updateProduct, deleteProduct,
  uploadProductImages, updateUserRole, getAllUsers,
} from '../services/adminService.js';
import { getAnalytics } from '../services/analyticsService.js';
import { BadRequestError } from '../middleware/errorHandler.js';
import { getPrismaRepository } from '../lib/prisma.js';
import { normalizeImages } from '../services/productService.js';
import type { Env, Variables } from '../types.js';

type AdminEnv = { Bindings: Env; Variables: Variables };
const router = new Hono<AdminEnv>();

router.use('*', authenticate, requireAdmin);

function readPagination(c: Context<AdminEnv>) {
  const rawPage = parseInt(c.req.query('page') || '1', 10);
  const rawLimit = parseInt(c.req.query('limit') || '20', 10);
  return {
    page: Number.isFinite(rawPage) ? Math.max(1, rawPage) : 1,
    limit: Number.isFinite(rawLimit) ? Math.min(100, Math.max(1, rawLimit)) : 20,
  };
}

const productSchema = z.object({
  name: z.string().min(2, 'Name must be at least 2 characters'),
  description: z.string().min(10, 'Description must be at least 10 characters'),
  price: z.number().positive('Price must be positive'),
  productType: z.enum(['card', 'service']).default('card'),
  images: z.preprocess(
    (val) => {
      if (typeof val === 'string') {
        try { return JSON.parse(val); } catch { return [val]; }
      }
      return val;
    },
    z.array(z.string()).min(1, 'At least one product image is required')
  ),
  isActive: z.boolean().optional().default(true),
});

const updateProductSchema = productSchema.partial();

router.post('/products/upload', async (c) => {
  const formData = await c.req.parseBody();
  const files = formData['images'];

  if (!files) {
    throw new BadRequestError('No files uploaded');
  }

  const fileArray = Array.isArray(files) ? files : [files];
  const result = await uploadProductImages(c.env, fileArray as any);

  return c.json({ success: true, data: result });
});

router.get('/stats', async (c) => {
  const from = c.req.query('from')?.slice(0, 30);
  const to = c.req.query('to')?.slice(0, 30);
  const stats = await getDashboardStats(c.env, { from, to });
  return c.json({ success: true, data: stats });
});

router.get('/analytics', async (c) => {
  const from = c.req.query('from')?.slice(0, 30);
  const to = c.req.query('to')?.slice(0, 30);
  const data = await getAnalytics(c.env, { from, to });
  return c.json({ success: true, data });
});

router.get('/orders/:id', async (c) => {
  const id = c.req.param('id');
  const prisma = getPrismaRepository(c.env.DB);

  const order = await prisma.order.findUnique({
    where: { id },
    include: {
      items: true,
      user: { select: { id: true, name: true, email: true, phone: true } },
    },
  });

  if (!order) {
    return c.json({ success: false, error: 'Order not found' }, 404);
  }

  return c.json({ success: true, data: order });
});

router.put('/orders/:id/status', async (c) => {
  const id = c.req.param('id');
  const { status } = await c.req.json() as { status: string };
  const validStatuses = ['PENDING_WHATSAPP_CONFIRMATION', 'CONFIRMED', 'SHIPPED', 'DELIVERED', 'CANCELLED'];

  if (!validStatuses.includes(status)) {
    return c.json({ success: false, error: `Invalid status. Must be one of: ${validStatuses.join(', ')}` }, 400);
  }

  const prisma = getPrismaRepository(c.env.DB);

  const existing = await prisma.order.findUnique({ where: { id } });
  if (!existing) {
    return c.json({ success: false, error: 'Order not found' }, 404);
  }

  const order = await prisma.order.update({
    where: { id },
    data: { status },
    include: { items: true, user: { select: { name: true, email: true } } },
  });

  return c.json({ success: true, data: order });
});

router.get('/orders', async (c) => {
  const { page, limit } = readPagination(c);
  const status = c.req.query('status')?.slice(0, 50);
  const prisma = getPrismaRepository(c.env.DB);

  const where = status ? { status } : {};

  const [orders, total] = await Promise.all([
    prisma.order.findMany({
      where,
      skip: (page - 1) * limit,
      take: limit,
      orderBy: { createdAt: 'desc' },
      include: { items: true, user: { select: { name: true, email: true } } },
    }),
    prisma.order.count({ where }),
  ]);

  return c.json({
    success: true,
    data: { orders, pagination: { page, limit, total, totalPages: Math.ceil(total / limit) } },
  });
});

router.get('/products', async (c) => {
  const rawPage = parseInt(c.req.query('page') || '1', 10);
  const rawLimit = parseInt(c.req.query('limit') || '20', 10);
  const page = Number.isFinite(rawPage) ? Math.max(1, rawPage) : 1;
  const limit = Number.isFinite(rawLimit) ? Math.min(100, Math.max(1, rawLimit)) : 20;
  const productType = c.req.query('productType');
  const search = c.req.query('search')?.slice(0, 100);
  const prisma = getPrismaRepository(c.env.DB);

  const where: any = {};
  if (productType) where.productType = productType;
  if (search) {
    where.OR = [
      { name: { contains: search } },
      { description: { contains: search } },
    ];
  }

  const [products, total] = await Promise.all([
    prisma.product.findMany({ where, skip: (page - 1) * limit, take: limit, orderBy: { createdAt: 'desc' } }),
    prisma.product.count({ where }),
  ]);

  const normalized = products.map((p) => ({
    ...p,
    images: normalizeImages(p.images),
  }));

  return c.json({
    success: true,
    data: { products: normalized, pagination: { page, limit, total, totalPages: Math.ceil(total / limit) } },
  });
});

router.post('/products', async (c) => {
  const body: any = await c.req.json();
  const input = productSchema.parse(body);
  const product = await createProduct(c.env, { ...input, images: JSON.stringify(input.images) });
  return c.json({ success: true, data: product }, 201);
});

router.put('/products/:id', async (c) => {
  const body: any = await c.req.json();
  const input = updateProductSchema.parse(body);
  const data = input.images !== undefined ? { ...input, images: JSON.stringify(input.images) } : input;
  const product = await updateProduct(c.env, c.req.param('id'), data);
  return c.json({ success: true, data: product });
});

router.delete('/products/:id', async (c) => {
  const result = await deleteProduct(c.env, c.req.param('id'));
  return c.json({ success: true, message: 'Product deleted successfully', data: result });
});

router.get('/users', async (c) => {
  const { page, limit } = readPagination(c);
  const search = c.req.query('search')?.slice(0, 100) || '';
  const result = await getAllUsers(c.env, page, limit, search);
  return c.json({ success: true, data: result });
});

router.put('/users/:id/role', async (c) => {
  const user = c.get('user');
  const { role } = await c.req.json() as { role: string };
  const updatedUser = await updateUserRole(c.env, c.req.param('id'), role, user.userId);
  return c.json({ success: true, data: updatedUser });
});

export default router;
