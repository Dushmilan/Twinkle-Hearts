import { useState, useEffect } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import { Check, Copy, MessageCircle } from 'lucide-react';
import { AdminRoute } from '../../components/ProtectedRoute';
import AdminLayout from '../../components/Admin/AdminLayout';
import {
  customerWhatsAppLink,
  formatAdminDate,
  statusBadgeClass,
  statusLabel,
} from '../../components/Admin/adminHelpers';
import { api } from '../../api.js';
import toastService from '../../utils/toast';
import { formatPrice } from '../../components/UI/Icons';
import type { AdminOrderDetailResponse } from '@twinkle-hearts/shared';

type AdminOrder = AdminOrderDetailResponse['data'];

const STATUS_OPTIONS = [
  'PENDING_WHATSAPP_CONFIRMATION',
  'CONFIRMED',
  'SHIPPED',
  'DELIVERED',
  'CANCELLED',
];

const DELIVERY_LABEL: Record<string, string> = {
  standard: 'Standard',
  rush: 'Rush (+Rs. 500)',
};

function AdminOrderDetail() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [order, setOrder] = useState<AdminOrder | null>(null);
  const [loading, setLoading] = useState(true);
  const [updating, setUpdating] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (id) fetchOrder();
  }, [id]);

  const fetchOrder = async () => {
    setLoading(true);
    try {
      const result = await api.admin.orderDetail(id!);
      setOrder(result.data);
    } catch {
      toastService.error('Failed to load order');
      navigate('/admin/orders');
    } finally {
      setLoading(false);
    }
  };

  const handleStatusUpdate = async (newStatus: string) => {
    if (newStatus === 'CANCELLED') {
      const confirmed = window.confirm(
        'Cancel this order? The customer will need to be told on WhatsApp.'
      );
      if (!confirmed) return;
    }
    setUpdating(true);
    try {
      const result = await api.admin.updateOrderStatus(id!, newStatus);
      setOrder(result.data);
      toastService.success(`Order status updated to ${statusLabel(newStatus).toLowerCase()}`);
    } catch {
      toastService.error('Failed to update status');
    } finally {
      setUpdating(false);
    }
  };

  const copyPhone = async () => {
    if (!order) return;
    try {
      await navigator.clipboard.writeText(order.customerPhone);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      toastService.error('Could not copy phone number');
    }
  };

  if (loading) {
    return (
      <AdminLayout>
        <div className="animate-pulse space-y-6" aria-label="Loading order">
          <div className="h-8 bg-twinkle-mist/20 rounded w-64" />
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="lg:col-span-2 h-64 bg-twinkle-mist/20 rounded-2xl" />
            <div className="h-64 bg-twinkle-mist/20 rounded-2xl" />
          </div>
        </div>
      </AdminLayout>
    );
  }

  if (!order) return null;

  return (
    <AdminLayout>
      <div className="flex flex-wrap items-center gap-3 mb-6">
        <Link to="/admin/orders" className="text-twinkle-ink/50 hover:text-twinkle-rose transition-colors text-sm font-medium">
          &larr; Orders
        </Link>
        <h1 className="font-display text-2xl md:text-3xl font-semibold tracking-tight text-twinkle-ink">
          Order #{order.id.slice(0, 8).toUpperCase()}
        </h1>
        <span className={`badge ${statusBadgeClass(order.status)}`}>{statusLabel(order.status)}</span>
        <p className="w-full text-sm text-twinkle-ink/60">Placed {formatAdminDate(order.createdAt)}</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-6">
          <div className="card p-6">
            <h2 className="font-display text-lg font-semibold text-twinkle-ink mb-4">Order Items</h2>
            <div className="divide-y divide-twinkle-mist/50">
              {order.items.map((item) => (
                <div key={item.id} className="flex items-center justify-between py-3 first:pt-0 last:pb-0">
                  <div className="min-w-0">
                    <Link to={`/product/${item.productId}`} className="font-medium text-twinkle-ink hover:text-twinkle-rose transition-colors">
                      {item.productName}
                    </Link>
                    <p className="text-sm text-twinkle-ink/50 tabular-nums">Qty: {item.quantity} &times; {formatPrice(item.price)}</p>
                  </div>
                  <span className="font-medium text-twinkle-ink tabular-nums shrink-0 ml-4">
                    {formatPrice(item.price * item.quantity)}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="card p-6">
            <h2 className="font-display text-lg font-semibold text-twinkle-ink mb-4">Customer &amp; Delivery</h2>
            <dl className="space-y-3 text-sm">
              <div className="flex justify-between gap-4">
                <dt className="text-twinkle-ink/50 shrink-0">Name</dt>
                <dd className="font-medium text-twinkle-ink text-right">{order.customerName}</dd>
              </div>
              <div className="flex justify-between items-center gap-4">
                <dt className="text-twinkle-ink/50 shrink-0">Phone</dt>
                <dd className="font-medium text-twinkle-ink flex items-center gap-2">
                  <span className="tabular-nums">{order.customerPhone}</span>
                  <button
                    type="button"
                    onClick={copyPhone}
                    aria-label="Copy phone number"
                    className="p-1.5 rounded-lg text-twinkle-ink/50 hover:bg-twinkle-sage/20 hover:text-twinkle-ink transition-colors active:scale-95"
                  >
                    {copied ? <Check size={15} aria-hidden="true" /> : <Copy size={15} aria-hidden="true" />}
                  </button>
                </dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-twinkle-ink/50 shrink-0">Email</dt>
                <dd className="font-medium text-twinkle-ink text-right break-all">{order.user?.email || 'N/A'}</dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-twinkle-ink/50 shrink-0">Speed</dt>
                <dd className="font-medium text-twinkle-ink text-right">
                  {DELIVERY_LABEL[order.deliverySpeed ?? ''] ?? order.deliverySpeed ?? 'Standard'}
                </dd>
              </div>
              {order.deliveryAddress && (
                <div className="flex justify-between gap-4">
                  <dt className="text-twinkle-ink/50 shrink-0">Address</dt>
                  <dd className="font-medium text-twinkle-ink text-right max-w-[60%]">{order.deliveryAddress}</dd>
                </div>
              )}
            </dl>
            <a
              href={customerWhatsAppLink(order.customerPhone)}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-whatsapp mt-5 inline-flex items-center gap-2"
            >
              <MessageCircle size={17} strokeWidth={2} aria-hidden="true" />
              Chat on WhatsApp
            </a>
          </div>
        </div>

        <div className="space-y-6">
          <div className="card p-6">
            <h2 className="font-display text-lg font-semibold text-twinkle-ink mb-4">Order Summary</h2>
            <dl className="space-y-3 text-sm tabular-nums">
              <div className="flex justify-between">
                <dt className="text-twinkle-ink/50">Subtotal</dt>
                <dd className="font-medium text-twinkle-ink">{formatPrice(order.subtotal)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-twinkle-ink/50">VAT (18%)</dt>
                <dd className="font-medium text-twinkle-ink">{formatPrice(order.tax)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-twinkle-ink/50">Delivery</dt>
                <dd className="font-medium text-twinkle-ink">{formatPrice(order.deliveryFee ?? 0)}</dd>
              </div>
              <div className="border-t border-twinkle-mist/50 pt-3 flex justify-between">
                <dt className="font-semibold text-twinkle-ink">Total</dt>
                <dd className="font-bold text-lg text-twinkle-rose">{formatPrice(order.total)}</dd>
              </div>
            </dl>
          </div>

          <div className="card p-6">
            <h2 className="font-display text-lg font-semibold text-twinkle-ink mb-4">Update Status</h2>
            <div className="space-y-2" role="group" aria-label="Order status">
              {STATUS_OPTIONS.map((option) => {
                const isCurrent = order.status === option;
                const isDisabled = updating || isCurrent;
                return (
                  <button
                    key={option}
                    onClick={() => handleStatusUpdate(option)}
                    disabled={isDisabled}
                    aria-current={isCurrent ? 'true' : undefined}
                    className={`w-full text-left px-4 py-3 rounded-xl text-sm font-medium transition-all active:scale-[0.99] ${
                      isCurrent
                        ? 'bg-twinkle-ink text-white cursor-default'
                        : 'bg-twinkle-mist/20 text-twinkle-ink/70 hover:bg-twinkle-rose/10 hover:text-twinkle-rose'
                    } disabled:opacity-50 disabled:cursor-not-allowed`}
                  >
                    {statusLabel(option)}
                  </button>
                );
              })}
            </div>
            {updating && (
              <div className="flex items-center gap-2 mt-3 text-sm text-twinkle-ink/50">
                <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-twinkle-rose"></div>
                Updating...
              </div>
            )}
          </div>
        </div>
      </div>
    </AdminLayout>
  );
}

export default function AdminOrderDetailPage() {
  return (
    <AdminRoute>
      <AdminOrderDetail />
    </AdminRoute>
  );
}
