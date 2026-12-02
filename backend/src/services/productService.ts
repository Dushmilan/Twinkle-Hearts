import { getPrismaRepository } from '../lib/prisma.js';
import { CacheKeys, getCacheRepository } from '../lib/cache/index.js';
import { getPublicUrl } from '../lib/images.js';
import { NotFoundError } from '../middleware/errorHandler.js';
import type { Env } from '../types.js';

function isAbsoluteUrl(url: string): boolean {
  return url.startsWith('http://') || url.startsWith('https://') || url.startsWith('/images/');
}

export function normalizeImages(images: unknown): string[] {
  let arr: string[];
  if (Array.isArray(images)) arr = images.filter((i): i is string => typeof i === 'string');
  else if (typeof images !== 'string') return [];
  else {
    const trimmed = images.trim();
    if (!trimmed || trimmed === '[]') return [];
    if (trimmed.startsWith('[')) {
      try {
        const parsed = JSON.parse(trimmed);
        if (Array.isArray(parsed)) arr = parsed.filter((i): i is string => typeof i === 'string');
        /* istanbul ignore else: valid JSON starting with '[' always parses to an array */
        else arr = [];
      } catch {
        arr = trimmed.split(',').map((s) => s.trim()).filter(Boolean);
      }
    } else {
      arr = trimmed.split(',').map((s) => s.trim()).filter(Boolean);
    }
  }
  return arr.map((url) => isAbsoluteUrl(url) ? url : getPublicUrl(url));
}

function normalizeProduct<T extends { images: unknown }>(product: T): T {
  return { ...product, images: normalizeImages(product.images) as T['images'] };
}

export const productService = {
  async listProducts(env: Env, params: { page: number; limit: number; search?: string; productType?: string; activeOnly?: boolean }) {
    const page = Number.isFinite(params.page) ? Math.max(1, Math.trunc(params.page)) : 1;
    const limit = Number.isFinite(params.limit) ? Math.min(100, Math.max(1, Math.trunc(params.limit))) : 20;
    const search = params.search?.slice(0, 100);
    const productType = params.productType;
    const { activeOnly } = params;
    const skip = (page - 1) * limit;

    // Only unfiltered listings are cacheable. Caching arbitrary search strings
    // and filters lets an anonymous caller mint unlimited KV keys (and
    // previously let distinct filters collide on the same cache entry).
    const cacheable = !search && !productType;
    const cacheKey = CacheKeys.productsCatalog(page, limit);
    const cache = getCacheRepository(env.KV);

    if (cacheable) {
      const cached = await cache.get(cacheKey) as { products: any[]; pagination: any } | null;
      if (cached) {
        return {
          ...cached,
          products: cached.products.map((p: any) => normalizeProduct(p)),
        };
      }
    }

    const prisma = getPrismaRepository(env.DB);
    const where: any = {};

    if (search) {
      where.OR = [
        { name: { contains: search } },
        { description: { contains: search } },
      ];
    }
    if (productType) where.productType = productType;
    if (activeOnly !== undefined) where.isActive = activeOnly;

    const [products, total] = await Promise.all([
      prisma.product.findMany({ where, skip, take: limit, orderBy: { createdAt: 'desc' } }),
      prisma.product.count({ where }),
    ]);

    const result = {
      products: products.map((p) => normalizeProduct(p)),
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };

    if (cacheable) {
      await cache.set(cacheKey, result);
    }
    return result;
  },

  async searchProducts(env: Env, query: string, limit: number = 20) {
    const prisma = getPrismaRepository(env.DB);
    const products = await prisma.product.findMany({
      where: {
        isActive: true,
        OR: [
          { name: { contains: query } },
          { description: { contains: query } },
        ],
      },
      take: Math.min(100, Math.max(1, Math.trunc(limit) || 20)),
      orderBy: { createdAt: 'desc' },
    });
    return products.map((p) => normalizeProduct(p));
  },

  async getProductById(env: Env, id: string, activeOnly?: boolean) {
    const cacheKey = CacheKeys.product(id);
    const cache = getCacheRepository(env.KV);
    const cached = (await cache.get(cacheKey)) as any;
    if (cached) {
      const normalized = normalizeProduct(cached);
      if (activeOnly !== undefined && normalized.isActive !== activeOnly) {
        throw new NotFoundError(`Product with id ${id} not found`);
      }
      return normalized;
    }

    const prisma = getPrismaRepository(env.DB);
    const product = await prisma.product.findUnique({ where: { id } });

    if (!product) throw new NotFoundError(`Product with id ${id} not found`);
    if (activeOnly !== undefined && product.isActive !== activeOnly) {
      throw new NotFoundError(`Product with id ${id} not found`);
    }

    const normalized = normalizeProduct(product);
    await cache.set(cacheKey, normalized);
    return normalized;
  },
};