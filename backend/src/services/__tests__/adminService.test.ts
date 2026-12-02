import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../lib/prisma.js');
vi.mock('../../lib/cache/index.js');
vi.mock('../../lib/images.js');

import { getPrisma, getPrismaRepository } from '../../lib/prisma.js';
import { getCacheRepository } from '../../lib/cache/index.js';
import * as imageLib from '../../lib/images.js';
import {
  getDashboardStats, createProduct, updateProduct, deleteProduct,
  uploadProductImages, updateUserRole, getAllUsers,
} from '../adminService.js';
import { NotFoundError, BadRequestError } from '../../middleware/errorHandler.js';

describe('adminService', () => {
  let mockPrisma: any;
  let mockEnv: any;
  let mockCache: any;

  beforeEach(() => {
    vi.clearAllMocks();

    mockCache = {
      delete: vi.fn().mockResolvedValue(undefined),
      deleteByPrefix: vi.fn().mockResolvedValue(undefined),
      get: vi.fn(),
      set: vi.fn(),
      invalidateSession: vi.fn().mockResolvedValue(undefined),
    };
    vi.mocked(getCacheRepository).mockReturnValue(mockCache as any);

    mockPrisma = {
      order: { count: vi.fn(), aggregate: vi.fn(), findMany: vi.fn(), groupBy: vi.fn() },
      user: { count: vi.fn(), findUnique: vi.fn(), findMany: vi.fn(), update: vi.fn() },
      product: { count: vi.fn(), create: vi.fn(), findUnique: vi.fn(), findMany: vi.fn(), update: vi.fn(), delete: vi.fn() },
      orderItem: { findFirst: vi.fn(), findMany: vi.fn().mockResolvedValue([]) },
      wishlist: { groupBy: vi.fn().mockResolvedValue([]) },
      session: { findMany: vi.fn().mockResolvedValue([]), deleteMany: vi.fn() },
    };

    vi.mocked(getPrismaRepository).mockReturnValue(mockPrisma as any);

    mockEnv = {
      DB: {} as any,
      KV: { get: vi.fn(), put: vi.fn(), delete: vi.fn() } as any,
      R2: {} as any,
    } as any;
  });

  describe('getDashboardStats', () => {
    it('should return aggregated dashboard stats', async () => {
      mockPrisma.order.count.mockResolvedValue(42);
      mockPrisma.order.aggregate.mockResolvedValue({ _sum: { total: 50000 } });
      mockPrisma.user.count.mockResolvedValue(10);
      mockPrisma.product.count.mockResolvedValue(100);
      mockPrisma.order.findMany.mockResolvedValue([{ id: 'order-1', total: 1000, user: { name: 'Test', email: 'test@example.com' }, createdAt: new Date() }]);
      mockPrisma.order.groupBy.mockResolvedValue([]);
      mockPrisma.user.findMany.mockResolvedValue([]);
      mockPrisma.orderItem.findMany.mockResolvedValue([]);

      const stats = await getDashboardStats(mockEnv);

      expect(stats.totalOrders).toBe(42);
      expect(stats.totalRevenue).toBe(50000);
      expect(stats.totalUsers).toBe(10);
      expect(stats.totalProducts).toBe(100);
      expect(stats.recentOrders).toHaveLength(1);
    });

    it('should exclude cancelled orders from revenue and counts', async () => {
      mockPrisma.order.count.mockResolvedValue(5);
      mockPrisma.order.aggregate.mockResolvedValue({ _sum: { total: 10000 } });
      mockPrisma.order.findMany.mockResolvedValue([]);
      mockPrisma.order.groupBy.mockResolvedValue([
        { status: 'PENDING_WHATSAPP_CONFIRMATION', _count: { status: 3 } },
        { status: 'CANCELLED', _count: { status: 2 } },
      ]);
      mockPrisma.user.findMany.mockResolvedValue([]);
      mockPrisma.orderItem.findMany.mockResolvedValue([]);

      const stats = await getDashboardStats(mockEnv);

      expect(mockPrisma.order.count).toHaveBeenCalledWith({ where: { status: { not: 'CANCELLED' } } });
      expect(mockPrisma.order.aggregate).toHaveBeenCalledWith(
        expect.objectContaining({ where: { status: { not: 'CANCELLED' } } })
      );
      expect(stats.ordersByStatus).toEqual({ PENDING_WHATSAPP_CONFIRMATION: 3, CANCELLED: 2 });
      expect(stats.avgOrderValue).toBe(2000);
    });

    it('should rank top products by revenue and compute repeat rate', async () => {
      mockPrisma.order.count.mockResolvedValue(3);
      mockPrisma.order.aggregate.mockResolvedValue({ _sum: { total: 4000 } });
      mockPrisma.order.findMany.mockResolvedValue([]);
      mockPrisma.order.groupBy
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([
          { userId: 'u1', _count: { userId: 2 } },
          { userId: 'u2', _count: { userId: 1 } },
        ]);
      mockPrisma.user.findMany.mockResolvedValue([]);
      mockPrisma.orderItem.findMany.mockResolvedValue([
        { productId: 'p1', productName: 'Card A', quantity: 2, price: 500 },
        { productId: 'p2', productName: 'Card B', quantity: 1, price: 3000 },
      ]);

      const stats = await getDashboardStats(mockEnv);

      expect(stats.topProducts[0].productId).toBe('p2');
      expect(stats.topProducts[0].revenue).toBe(3000);
      expect(stats.repeatCustomerRate).toBe(0.5);
    });
  });

  describe('createProduct', () => {
    const productInput = { name: 'New Product', description: 'A great product description', price: 2999, productType: 'card', images: JSON.stringify(['https://example.com/img.jpg']), isActive: true };

    it('should create a product', async () => {
      mockPrisma.product.create.mockResolvedValue({ id: 'prod-1', ...productInput });

      const result = await createProduct(mockEnv, productInput);

      expect(result.id).toBe('prod-1');
      expect(mockCache.deleteByPrefix).toHaveBeenCalledTimes(1);
      expect(mockCache.delete).toHaveBeenCalledTimes(1);
    });
  });

  describe('updateProduct', () => {
    it('should update existing product', async () => {
      mockPrisma.product.findUnique.mockResolvedValue({ id: 'prod-1', name: 'Old Name' });
      mockPrisma.product.update.mockResolvedValue({ id: 'prod-1', name: 'Updated Name' });

      const result = await updateProduct(mockEnv, 'prod-1', { name: 'Updated Name' });

      expect(result.name).toBe('Updated Name');
      expect(mockCache.deleteByPrefix).toHaveBeenCalledTimes(1);
      expect(mockCache.delete).toHaveBeenCalledTimes(2);
    });

    it('should throw if product not found', async () => {
      mockPrisma.product.findUnique.mockResolvedValue(null);

      await expect(updateProduct(mockEnv, 'unknown', { name: 'Test' })).rejects.toThrow(NotFoundError);
    });
  });

  describe('deleteProduct', () => {
    it('should delete product without images', async () => {
      mockPrisma.product.findUnique.mockResolvedValue({ id: 'prod-1', images: '[]' });
      mockPrisma.orderItem.findFirst.mockResolvedValue(null);
      mockPrisma.product.delete.mockResolvedValue({ id: 'prod-1' });

      const result = await deleteProduct(mockEnv, 'prod-1');
      expect(result.id).toBe('prod-1');
    });

    it('should throw if product has orders', async () => {
      mockPrisma.product.findUnique.mockResolvedValue({ id: 'prod-1' });
      mockPrisma.orderItem.findFirst.mockResolvedValue({ id: 'order-item-1' });

      await expect(deleteProduct(mockEnv, 'prod-1')).rejects.toThrow(BadRequestError);
      await expect(deleteProduct(mockEnv, 'prod-1')).rejects.toThrow('Cannot delete product that has orders');
    });

    it('should throw if not found', async () => {
      mockPrisma.product.findUnique.mockResolvedValue(null);

      await expect(deleteProduct(mockEnv, 'unknown')).rejects.toThrow(NotFoundError);
    });

    it('should delete R2 images belonging to the product', async () => {
      mockPrisma.product.findUnique.mockResolvedValue({
        id: 'prod-1',
        images: JSON.stringify(['/images/k1.jpg', 'https://cdn.example/x.jpg']),
      });
      mockPrisma.orderItem.findFirst.mockResolvedValue(null);
      mockPrisma.product.delete.mockResolvedValue({ id: 'prod-1' });
      vi.mocked(imageLib.isR2Url).mockImplementation((url: string) => url.startsWith('/images/'));
      vi.mocked(imageLib.extractR2Key).mockImplementation((url: string) => url.replace('/images/', ''));
      vi.mocked(imageLib.deleteMultipleFromR2).mockResolvedValue(undefined);

      await deleteProduct(mockEnv, 'prod-1');

      expect(imageLib.deleteMultipleFromR2).toHaveBeenCalledWith(mockEnv.R2, ['k1.jpg']);
    });
  });

  describe('updateUserRole', () => {
    it('should update user role and revoke active sessions', async () => {
      mockPrisma.user.findUnique.mockResolvedValue({ id: 'user-2', role: 'CUSTOMER' });
      mockPrisma.user.update.mockResolvedValue({ id: 'user-2', name: 'Test', email: 'test@example.com', role: 'ADMIN' });
      mockPrisma.session.findMany.mockResolvedValue([{ id: 'session-1' }]);

      const result = await updateUserRole(mockEnv, 'user-2', 'ADMIN', 'admin-1');
      expect(result.role).toBe('ADMIN');
      expect(mockPrisma.session.deleteMany).toHaveBeenCalledWith({ where: { userId: 'user-2' } });
      expect(mockCache.invalidateSession).toHaveBeenCalledWith('session-1');
      expect(mockCache.delete).toHaveBeenCalled();
    });

    it('should not allow modifying own role', async () => {
      await expect(updateUserRole(mockEnv, 'admin-1', 'CUSTOMER', 'admin-1')).rejects.toThrow(BadRequestError);
    });

    it('should not allow invalid role', async () => {
      await expect(updateUserRole(mockEnv, 'user-2', 'INVALID', 'admin-1')).rejects.toThrow(BadRequestError);
    });

    it('should not demote the last admin', async () => {
      mockPrisma.user.findUnique.mockResolvedValue({ id: 'admin-1', role: 'ADMIN' });
      mockPrisma.user.count.mockResolvedValue(1);

      await expect(updateUserRole(mockEnv, 'admin-1', 'CUSTOMER', 'other-admin')).rejects.toThrow(BadRequestError);
    });

    it('should throw if user not found', async () => {
      mockPrisma.user.findUnique.mockResolvedValue(null);

      await expect(updateUserRole(mockEnv, 'unknown', 'ADMIN', 'admin-1')).rejects.toThrow(NotFoundError);
    });
  });

  describe('getAllUsers', () => {
    it('should return paginated users', async () => {
      mockPrisma.user.findMany.mockResolvedValue([{ id: 'user-1', name: 'Test', email: 'test@example.com', phone: '+919876543210', role: 'CUSTOMER', createdAt: new Date(), updatedAt: new Date(), _count: { orders: 0, addresses: 1, wishlist: 0 } }]);
      mockPrisma.user.count.mockResolvedValue(1);

      const result = await getAllUsers(mockEnv, 1, 20, '');

      expect(result.users).toHaveLength(1);
      expect(result.pagination.total).toBe(1);
      expect(result.pagination.totalPages).toBe(1);
    });

    it('should search users by name or email', async () => {
      mockPrisma.user.findMany.mockResolvedValue([]);
      mockPrisma.user.count.mockResolvedValue(0);

      await getAllUsers(mockEnv, 1, 20, 'test');

      expect(mockPrisma.user.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            OR: [
              { name: { contains: 'test' } },
              { email: { contains: 'test' } },
            ],
          },
        })
      );
    });
  });

  describe('uploadProductImages', () => {
    it('should upload to R2', async () => {
      vi.mocked(imageLib.uploadToR2).mockResolvedValue('r2-key');

      const mockFile = { name: 'test.jpg', type: 'image/jpeg', size: 1000, arrayBuffer: vi.fn().mockResolvedValue(new ArrayBuffer(8)) };

      const result = await uploadProductImages(mockEnv, [mockFile as any]);

      expect(result.urls).toHaveLength(1);
      expect(imageLib.uploadToR2).toHaveBeenCalled();
    });
  });
});
