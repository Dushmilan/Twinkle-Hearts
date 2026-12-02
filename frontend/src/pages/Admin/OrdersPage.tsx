import { useState, useEffect } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { PackageSearch } from 'lucide-react';
import { AdminRoute } from '../../components/ProtectedRoute';
import AdminLayout, { AdminPageHeader } from '../../components/Admin/AdminLayout';
import { formatAdminDate, statusBadgeClass, statusLabel } from '../../components/Admin/adminHelpers';
import EmptyState from '../../components/UI/EmptyState';
import { api } from '../../api.js';
import toastService from '../../utils/toast';
import { formatPrice } from '../../components/UI/Icons';
import type { AdminOrdersResponse } from '@twinkle-hearts/shared';

type AdminOrderRow = AdminOrdersResponse['data']['orders'][number];

const STATUS_TABS = [
  { key: 'all', label: 'All' },
  { key: 'PENDING_WHATSAPP_CONFIRMATION', label: 'Pending' },
  { key: 'CONFIRMED', label: 'Confirmed' },
  { key: 'SHIPPED', label: 'Shipped' },
  { key: 'DELIVERED', label: 'Delivered' },
  { key: 'CANCELLED', label: 'Cancelled' },
];

function AdminOrders() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [orders, setOrders] = useState<AdminOrderRow[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState(searchParams.get('status') || 'all');
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [pagination, setPagination] = useState({ page: 1, limit: 20, total: 0, totalPages: 0 });

  useEffect(() => {
    setPage(1);
  }, [statusFilter]);

  useEffect(() => {
    fetchOrders();
  }, [page, statusFilter]);

  useEffect(() => {
    try {
      api.admin
        .stats()
        .then((res) => setCounts(res.data.ordersByStatus ?? {}))
        .catch(() => setCounts({}));
    } catch {
      setCounts({});
    }
  }, []);

  const fetchOrders = async () => {
    setIsLoading(true);
    try {
      const result = await api.admin.orders(page, 20, statusFilter);
      setOrders(result.data.orders || []);
      setPagination(result.data.pagination || { page: 1, limit: 20, total: 0, totalPages: 0 });
    } catch (error) {
      toastService.error('Failed to load orders');
    } finally {
      setIsLoading(false);
    }
  };

  const selectStatus = (key: string) => {
    setStatusFilter(key);
    setSearchParams(key === 'all' ? {} : { status: key }, { replace: true });
  };

  const totalFor = (key: string) =>
    key === 'all' ? Object.values(counts).reduce((sum, n) => sum + n, 0) : (counts[key] ?? 0);

  return (
    <AdminLayout>
      <AdminPageHeader title="Orders" subtitle="Confirm WhatsApp orders, track fulfilment." />

      <div className="flex gap-2 mb-6 overflow-x-auto pb-1" role="tablist" aria-label="Filter by status">
        {STATUS_TABS.map((tab) => (
          <button
            key={tab.key}
            role="tab"
            aria-selected={statusFilter === tab.key}
            onClick={() => selectStatus(tab.key)}
            className={`category-pill whitespace-nowrap shrink-0 ${
              statusFilter === tab.key ? 'category-pill-active' : ''
            }`}
          >
            {tab.label}
            <span className="ml-1.5 tabular-nums opacity-70">{totalFor(tab.key)}</span>
          </button>
        ))}
      </div>

      <div className="sheet overflow-hidden">
        <div className="overflow-x-auto">
          <table className="admin-table">
            <thead>
              <tr>
                <th>Order</th>
                <th>Customer</th>
                <th>Items</th>
                <th>Total</th>
                <th>Status</th>
                <th>Placed</th>
              </tr>
            </thead>
            <tbody>
              {isLoading ? (
                [...Array(5)].map((_, i) => (
                  <tr key={i} className="animate-pulse" aria-hidden="true">
                    <td><div className="h-4 w-20 bg-twinkle-mist/30 rounded" /></td>
                    <td><div className="h-4 w-32 bg-twinkle-mist/30 rounded" /></td>
                    <td><div className="h-4 w-12 bg-twinkle-mist/30 rounded" /></td>
                    <td><div className="h-4 w-16 bg-twinkle-mist/30 rounded" /></td>
                    <td><div className="h-5 w-20 bg-twinkle-mist/30 rounded-full" /></td>
                    <td><div className="h-4 w-24 bg-twinkle-mist/30 rounded" /></td>
                  </tr>
                ))
              ) : orders.length === 0 ? (
                <tr>
                  <td colSpan={6} className="!p-0">
                    <EmptyState
                      icon={PackageSearch}
                      title="No orders found"
                      description={
                        statusFilter === 'all'
                          ? 'Orders will appear here once customers check out.'
                          : `No ${statusLabel(statusFilter).toLowerCase()} orders right now.`
                      }
                    />
                  </td>
                </tr>
              ) : (
                orders.map((order) => (
                  <tr key={order.id}>
                    <td className="whitespace-nowrap text-sm font-medium text-twinkle-ink">
                      <Link to={`/admin/orders/${order.id}`} className="hover:text-twinkle-rose transition-colors">
                        #{order.id.slice(0, 8).toUpperCase()}
                      </Link>
                    </td>
                    <td>
                      <div className="text-sm font-medium text-twinkle-ink">
                        {order.customerName || order.user.name || 'Guest'}
                      </div>
                      <div className="text-sm text-twinkle-ink/50">{order.user.email}</div>
                    </td>
                    <td className="whitespace-nowrap text-sm text-twinkle-ink/50 tabular-nums">
                      {order.items.length} item{order.items.length === 1 ? '' : 's'}
                    </td>
                    <td className="whitespace-nowrap text-sm font-medium text-twinkle-ink tabular-nums">
                      {formatPrice(order.total)}
                    </td>
                    <td className="whitespace-nowrap">
                      <span className={`badge ${statusBadgeClass(order.status)}`}>
                        {statusLabel(order.status)}
                      </span>
                    </td>
                    <td className="whitespace-nowrap text-sm text-twinkle-ink/40">
                      {formatAdminDate(order.createdAt)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {pagination.totalPages > 1 && (
          <div className="px-6 py-4 border-t border-twinkle-mist/50 flex justify-between items-center">
            <p className="text-sm text-twinkle-ink/70 tabular-nums">
              Showing {((page - 1) * pagination.limit) + 1} to {Math.min(page * pagination.limit, pagination.total)} of {pagination.total} results
            </p>
            <div className="flex gap-2">
              <button
                onClick={() => setPage(page - 1)}
                disabled={page === 1}
                className="px-4 py-2 border border-twinkle-mist rounded-lg text-sm font-medium text-twinkle-ink/70 hover:bg-twinkle-sage/20 disabled:opacity-50 disabled:cursor-not-allowed active:scale-[0.98]"
              >
                Previous
              </button>
              <button
                onClick={() => setPage(page + 1)}
                disabled={page === pagination.totalPages}
                className="px-4 py-2 border border-twinkle-mist rounded-lg text-sm font-medium text-twinkle-ink/70 hover:bg-twinkle-sage/20 disabled:opacity-50 disabled:cursor-not-allowed active:scale-[0.98]"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>
    </AdminLayout>
  );
}

export default function AdminOrdersPage() {
  return (
    <AdminRoute>
      <AdminOrders />
    </AdminRoute>
  );
}
