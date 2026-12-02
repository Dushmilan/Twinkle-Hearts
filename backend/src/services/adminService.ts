import { getPrismaRepository } from '../lib/prisma.js';
import { CacheKeys, getCacheRepository } from '../lib/cache/index.js';
import { logoutAllSessions } from './authService.js';
import { NotFoundError, BadRequestError } from '../middleware/errorHandler.js';
import { uploadToR2, deleteMultipleFromR2, extractR2Key, isR2Url } from '../lib/images.js';
import type { Env } from '../types.js';

export async function getDashboardStats(env: Env, opts: { from?: string; to?: string } = {}) {
  const prisma = getPrismaRepository(env.DB);

  // Cancelled orders are demand that never converted — they stay visible in
  // ordersByStatus but must not inflate revenue or order counts.
  const activeWhere = { status: { not: 'CANCELLED' } };

  const to = opts.to ? new Date(opts.to) : new Date();
  const from = opts.from
    ? new Date(opts.from)
    : new Date(to.getTime() - 29 * 24 * 60 * 60 * 1000);
  const rangeWhere = { createdAt: { gte: from, lte: to } };

  const [
    totalOrders, revenueAgg, totalUsers, totalProducts, recentOrders,
    statusGroups, rangeOrders, rangeUsers, itemRows, wishGroups, buyerGroups,
  ] = await Promise.all([
    prisma.order.count({ where: activeWhere }),
    prisma.order.aggregate({ _sum: { total: true }, where: activeWhere }),
    prisma.user.count(),
    prisma.product.count(),
    prisma.order.findMany({
      take: 10,
      orderBy: { createdAt: 'desc' },
      include: { user: { select: { name: true, email: true } } },
    }),
    prisma.order.groupBy({ by: ['status'], _count: { status: true } }),
    prisma.order.findMany({
      where: { ...rangeWhere, ...activeWhere },
      select: { createdAt: true, total: true },
      orderBy: { createdAt: 'asc' },
      take: 10000,
    }),
    prisma.user.findMany({
      where: rangeWhere,
      select: { createdAt: true },
      take: 10000,
    }),
    prisma.orderItem.findMany({
      select: { productId: true, productName: true, quantity: true, price: true },
      take: 10000,
    }),
    prisma.wishlist.groupBy({
      by: ['productId'],
      _count: { productId: true },
      orderBy: { _count: { productId: 'desc' } },
      take: 10,
    }),
    prisma.order.groupBy({
      by: ['userId'],
      _count: { userId: true },
      where: activeWhere,
    }),
  ]);

  const totalRevenue = revenueAgg._sum.total || 0;
  const avgOrderValue = totalOrders > 0 ? Math.round((totalRevenue / totalOrders) * 100) / 100 : 0;

  const ordersByStatus: Record<string, number> = {};
  for (const g of statusGroups) ordersByStatus[g.status] = g._count.status;

  // Bucket range data by Asia/Colombo calendar day; pre-fill every day so
  // charts render gaps as zeros instead of missing points.
  const dayKey = (d: Date) =>
    new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Colombo', year: 'numeric', month: '2-digit', day: '2-digit',
    }).format(d);
  const seriesDays: string[] = [];
  {
    const cursor = new Date(from);
    const endKey = dayKey(to);
    while (dayKey(cursor) !== endKey && seriesDays.length < 366) {
      seriesDays.push(dayKey(cursor));
      cursor.setDate(cursor.getDate() + 1);
    }
    seriesDays.push(endKey);
  }
  const revenueByDay = new Map(seriesDays.map((d) => [d, { revenue: 0, orders: 0 }]));
  for (const o of rangeOrders) {
    const key = dayKey(new Date(o.createdAt));
    const bucket = revenueByDay.get(key);
    if (bucket) {
      bucket.revenue = Math.round((bucket.revenue + Number(o.total)) * 100) / 100;
      bucket.orders += 1;
    }
  }
  const newUsersByDay = new Map(seriesDays.map((d) => [d, 0]));
  for (const u of rangeUsers) {
    const key = dayKey(new Date(u.createdAt));
    if (newUsersByDay.has(key)) newUsersByDay.set(key, (newUsersByDay.get(key) ?? 0) + 1);
  }
  const revenueSeries = seriesDays.map((date) => ({
    date,
    revenue: revenueByDay.get(date)?.revenue ?? 0,
    orders: revenueByDay.get(date)?.orders ?? 0,
    newUsers: newUsersByDay.get(date) ?? 0,
  }));

  // Top products by revenue (productName is denormalized on OrderItem).
  const productStats = new Map<string, { productId: string; productName: string; units: number; revenue: number }>();
  for (const item of itemRows) {
    const existing = productStats.get(item.productId) ?? {
      productId: item.productId, productName: item.productName, units: 0, revenue: 0,
    };
    existing.units += item.quantity;
    existing.revenue = Math.round((existing.revenue + Number(item.price) * item.quantity) * 100) / 100;
    existing.productName = item.productName;
    productStats.set(item.productId, existing);
  }
  const topProducts = [...productStats.values()]
    .sort((a, b) => b.revenue - a.revenue)
    .slice(0, 10);

  // Wishlist interest for products with no orders yet.
  let wishlistTop: Array<{ productId: string; productName: string; saves: number }> = [];
  if (wishGroups.length > 0) {
    const products = await prisma.product.findMany({
      where: { id: { in: wishGroups.map((w) => w.productId) } },
      select: { id: true, name: true },
    });
    const names = new Map(products.map((p) => [p.id, p.name]));
    wishlistTop = wishGroups.map((w) => ({
      productId: w.productId,
      productName: names.get(w.productId) ?? w.productId,
      saves: w._count.productId,
    }));
  }

  const repeatCustomers = buyerGroups.filter((g) => g._count.userId > 1).length;
  const repeatCustomerRate = buyerGroups.length > 0
    ? Math.round((repeatCustomers / buyerGroups.length) * 1000) / 1000
    : 0;

  return {
    totalOrders,
    totalRevenue,
    totalUsers,
    totalProducts,
    avgOrderValue,
    ordersByStatus,
    repeatCustomerRate,
    revenueSeries,
    topProducts,
    wishlistTop,
    recentOrders,
  };
}

export async function createProduct(env: Env, input: any) {
  const prisma = getPrismaRepository(env.DB);
  const { name, description, price, productType = 'card', images, isActive = true } = input;

  const product = await prisma.product.create({
    data: { name, description, price, productType, images, isActive, sku: '' },
  });

  const cache = getCacheRepository(env.KV);
  await cache.deleteByPrefix(CacheKeys.productsCatalogPrefix());
  await cache.delete(CacheKeys.productsFeatured());

  return product;
}

export async function updateProduct(env: Env, id: string, input: any) {
  const prisma = getPrismaRepository(env.DB);
  const product = await prisma.product.findUnique({ where: { id } });

  if (!product) throw new NotFoundError('Product not found');

  const updatedProduct = await prisma.product.update({ where: { id }, data: input });

  const cache = getCacheRepository(env.KV);
  await cache.deleteByPrefix(CacheKeys.productsCatalogPrefix());
  await cache.delete(CacheKeys.productsFeatured());
  await cache.delete( CacheKeys.product(id));

  return updatedProduct;
}

export async function deleteProduct(env: Env, id: string) {
  const prisma = getPrismaRepository(env.DB);
  const product = await prisma.product.findUnique({ where: { id } });

  if (!product) throw new NotFoundError('Product not found');

  const hasOrders = await prisma.orderItem.findFirst({ where: { productId: id } });

  if (hasOrders) {
    throw new BadRequestError('Cannot delete product that has orders. Please deactivate instead.');
  }

  const images: string[] = JSON.parse(product.images || '[]');
  if (images.length > 0) {
    const r2Keys = images
      .filter((url: string) => isR2Url(url))
      .map((url: string) => extractR2Key(url))
      .filter((k: string | null): k is string => k !== null);

    if (r2Keys.length > 0) {
      await deleteMultipleFromR2(env.R2, r2Keys);
    }
  }

  const cache = getCacheRepository(env.KV);
  await cache.deleteByPrefix(CacheKeys.productsCatalogPrefix());
  await cache.delete(CacheKeys.productsFeatured());
  await cache.delete( CacheKeys.product(id));

  await prisma.product.delete({ where: { id } });
  return { id };
}

export async function uploadProductImages(env: Env, files: Array<{ name: string; type: string; size: number; arrayBuffer(): Promise<ArrayBuffer> }>) {
  const urls: string[] = [];
  for (const file of files) {
    const key = await uploadToR2(env.R2, file);
    urls.push(key);
  }

  return { urls, count: urls.length };
}

export async function updateUserRole(env: Env, id: string, role: string, requestingUserId: string) {
  if (!['CUSTOMER', 'ADMIN', 'VENDOR'].includes(role)) {
    throw new BadRequestError('Invalid role');
  }

  if (requestingUserId === id) {
    throw new BadRequestError('Cannot modify your own role');
  }

  const prisma = getPrismaRepository(env.DB);
  const user = await prisma.user.findUnique({ where: { id } });

  if (!user) throw new NotFoundError('User not found');

  if (user.role === 'ADMIN' && role !== 'ADMIN') {
    const adminCount = await prisma.user.count({ where: { role: 'ADMIN' } });
    if (adminCount <= 1) {
      throw new BadRequestError('Cannot demote the last admin. At least one admin must remain.');
    }
  }

  const updatedUser = await prisma.user.update({
    where: { id },
    data: { role },
    select: { id: true, name: true, email: true, role: true },
  });

  // Role is cached in the session, so every existing session must be revoked
  // for the change (especially a demotion) to take effect immediately.
  await logoutAllSessions(env, id);
  await getCacheRepository(env.KV).delete( CacheKeys.user(id));
  return updatedUser;
}

export async function getAllUsers(env: Env, page: number, limit: number, search: string) {
  const prisma = getPrismaRepository(env.DB);
  const where: any = {};

  if (search) {
    where.OR = [
      { name: { contains: search } },
      { email: { contains: search } },
    ];
  }

  const [users, total] = await Promise.all([
    prisma.user.findMany({
      where,
      skip: (page - 1) * limit,
      take: limit,
      orderBy: { createdAt: 'desc' },
      select: {
        id: true, name: true, email: true, phone: true, role: true, createdAt: true, updatedAt: true,
        _count: { select: { orders: true, addresses: true, wishlist: true } },
      },
    }),
    prisma.user.count({ where }),
  ]);

  return {
    users,
    pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
  };
}
