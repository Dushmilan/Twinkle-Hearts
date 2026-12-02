import { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { AdminRoute } from '../../components/ProtectedRoute';
import { api } from '../../api.js';
import { formatPrice } from '../../components/UI/Icons';
import type { AdminStats, AdminAnalytics } from '@twinkle-hearts/shared';

function toISODate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function defaultRange(): { from: string; to: string } {
  const to = new Date();
  const from = new Date(to.getTime() - 29 * 24 * 60 * 60 * 1000);
  return { from: toISODate(from), to: toISODate(to) };
}

const STATUS_ORDER = [
  'PENDING_WHATSAPP_CONFIRMATION',
  'CONFIRMED',
  'SHIPPED',
  'DELIVERED',
  'CANCELLED',
];

function statusLabel(status: string): string {
  return status
    .toLowerCase()
    .split('_')
    .map((w) => w[0].toUpperCase() + w.slice(1))
    .join(' ');
}

function AdminDashboard() {
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [analytics, setAnalytics] = useState<AdminAnalytics | null>(null);
  const [loading, setLoading] = useState(true);
  const [range, setRange] = useState(defaultRange);

  const fetchStats = useCallback(async (from: string, to: string) => {
    setLoading(true);
    try {
      const data = await api.admin.stats({ from, to });
      setStats(data.data);
    } catch (err) {
      console.error('Failed to fetch dashboard stats:', err);
    }
    try {
      const data = await api.admin.analytics({ from, to });
      setAnalytics(data.data);
    } catch (err) {
      console.error('Failed to fetch dashboard analytics:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchStats(range.from, range.to);
  }, []);

  if (loading) {
    return (
      <div className="bg-twinkle-canvas min-h-screen">
        <div className="max-w-6xl mx-auto px-4 py-8">
          <div className="animate-pulse space-y-6">
            <div className="h-8 bg-twinkle-mist/20 rounded w-48" />
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {[...Array(3)].map((_, i) => (
                <div key={i} className="h-24 bg-twinkle-mist/20 rounded-xl" />
              ))}
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="bg-twinkle-canvas min-h-screen">
      <div className="max-w-6xl mx-auto px-4 py-8">
        <div className="mb-8">
          <h1 className="font-display text-3xl font-bold text-twinkle-ink mb-1">Admin Dashboard</h1>
          <p className="text-twinkle-ink/60">Manage your TwinkleHearts store</p>
        </div>

        <h2 className="font-display text-xl font-semibold text-twinkle-ink mb-4">Quick Actions</h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-8">
          <Link to="/admin/products" className="card p-5 hover:shadow-lg transition-all duration-200 group min-h-[44px]">
            <div className="flex items-center gap-4">
              <span className="text-2xl">📦</span>
              <div>
                <p className="font-semibold text-twinkle-ink group-hover:text-twinkle-rose transition-colors">
                  Manage Products
                </p>
                <p className="text-sm text-twinkle-ink/50">{stats?.totalProducts || '?'} products</p>
              </div>
            </div>
          </Link>
          <Link to="/admin/orders" className="card p-5 hover:shadow-lg transition-all duration-200 group min-h-[44px]">
            <div className="flex items-center gap-4">
              <span className="text-2xl">📋</span>
              <div>
                <p className="font-semibold text-twinkle-ink group-hover:text-twinkle-rose transition-colors">
                  View Orders
                </p>
                <p className="text-sm text-twinkle-ink/50">{stats?.totalOrders || '?'} total orders</p>
              </div>
            </div>
          </Link>
          <Link to="/admin/users" className="card p-5 hover:shadow-lg transition-all duration-200 group min-h-[44px]">
            <div className="flex items-center gap-4">
              <span className="text-2xl">👥</span>
              <div>
                <p className="font-semibold text-twinkle-ink group-hover:text-twinkle-rose transition-colors">
                  Manage Users
                </p>
                <p className="text-sm text-twinkle-ink/50">{stats?.totalUsers || '?'} users</p>
              </div>
            </div>
          </Link>
        </div>

        <h2 className="font-display text-xl font-semibold text-twinkle-ink mb-4">At a Glance</h2>
        {stats && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <StatCard title="Total Orders" value={stats.totalOrders} icon="📬" color="bg-blue-50" />
            <StatCard title="Total Revenue" value={formatPrice(stats.totalRevenue)} icon="💰" color="bg-emerald-50" />
            <StatCard title="Avg Order Value" value={formatPrice(stats.avgOrderValue)} icon="🧾" color="bg-amber-50" />
            <StatCard title="Total Users" value={stats.totalUsers} icon="👤" color="bg-purple-50" />
          </div>
        )}

        {analytics && <AcquisitionFunnel analytics={analytics} />}

        {stats && stats.totalOrders === 0 && (
          <div className="card p-6 mt-6 text-center">
            <p className="font-medium text-twinkle-ink">No orders yet</p>
            <p className="text-sm text-twinkle-ink/50 mt-1">
              Revenue, funnel and product stats will appear here after the first order lands.
            </p>
          </div>
        )}

        {stats && stats.totalOrders > 0 && (
          <>
            <div className="card p-5 mt-6">
              <div className="flex flex-wrap items-end gap-3 mb-4">
                <h2 className="font-display text-xl font-semibold text-twinkle-ink mr-auto">
                  Revenue <span className="text-sm font-normal text-twinkle-ink/50">(Asia/Colombo)</span>
                </h2>
                <label className="text-xs text-twinkle-ink/50">
                  From{' '}
                  <input
                    type="date"
                    value={range.from}
                    max={range.to}
                    onChange={(e) => setRange((r) => ({ ...r, from: e.target.value }))}
                    className="input-field !w-auto !py-1 text-sm"
                  />
                </label>
                <label className="text-xs text-twinkle-ink/50">
                  To{' '}
                  <input
                    type="date"
                    value={range.to}
                    min={range.from}
                    onChange={(e) => setRange((r) => ({ ...r, to: e.target.value }))}
                    className="input-field !w-auto !py-1 text-sm"
                  />
                </label>
                <button
                  type="button"
                  onClick={() => fetchStats(range.from, range.to)}
                  className="btn-outline !py-1.5 text-sm"
                >
                  Apply
                </button>
              </div>
              <RevenueChart series={stats.revenueSeries} />
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mt-6">
              <div className="card p-5">
                <h2 className="font-display text-xl font-semibold text-twinkle-ink mb-1">Order Funnel</h2>
                <p className="text-xs text-twinkle-ink/50 mb-4">
                  Repeat-customer rate: {(stats.repeatCustomerRate * 100).toFixed(1)}%
                </p>
                <ul className="space-y-2">
                  {STATUS_ORDER.filter((s) => (stats.ordersByStatus[s] ?? 0) > 0).map((status) => {
                    const count = stats.ordersByStatus[status];
                    const share = stats.totalOrders > 0 ? (count / stats.totalOrders) * 100 : 0;
                    return (
                      <li key={status}>
                        <div className="flex justify-between text-sm mb-1">
                          <span className="text-twinkle-ink/70">{statusLabel(status)}</span>
                          <span className="font-semibold text-twinkle-ink">{count}</span>
                        </div>
                        <div className="h-2 rounded-full bg-twinkle-mist/30 overflow-hidden">
                          <div
                            className={`h-full rounded-full ${status === 'CANCELLED' ? 'bg-red-300' : 'bg-twinkle-sage'}`}
                            style={{ width: `${Math.max(share, 2)}%` }}
                          />
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </div>

              <div className="card p-5">
                <h2 className="font-display text-xl font-semibold text-twinkle-ink mb-4">Top Products</h2>
                {stats.topProducts.length === 0 ? (
                  <p className="text-sm text-twinkle-ink/50">No product sales in range.</p>
                ) : (
                  <table className="admin-table">
                    <thead>
                      <tr>
                        <th>Product</th>
                        <th>Units</th>
                        <th>Revenue</th>
                      </tr>
                    </thead>
                    <tbody>
                      {stats.topProducts.slice(0, 5).map((p) => (
                        <tr key={p.productId}>
                          <td className="font-medium text-twinkle-ink">{p.productName}</td>
                          <td>{p.units}</td>
                          <td>{formatPrice(p.revenue)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
                {stats.wishlistTop.length > 0 && (
                  <>
                    <h3 className="font-semibold text-twinkle-ink mt-5 mb-2 text-sm">
                      Most wishlisted (no purchase needed)
                    </h3>
                    <ul className="space-y-1">
                      {stats.wishlistTop.slice(0, 5).map((w) => (
                        <li key={w.productId} className="flex justify-between text-sm">
                          <span className="text-twinkle-ink/70 truncate pr-2">{w.productName}</span>
                          <span className="font-medium text-twinkle-ink whitespace-nowrap">♥ {w.saves}</span>
                        </li>
                      ))}
                    </ul>
                  </>
                )}
              </div>
            </div>
          </>
        )}

        {stats?.recentOrders && stats.recentOrders.length > 0 && (
          <>
            <h2 className="font-display text-xl font-semibold text-twinkle-ink mb-4 mt-8">Recent Orders</h2>
            <div className="sheet overflow-hidden">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>Order ID</th>
                    <th>Customer</th>
                    <th>Total</th>
                    <th>Date</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {stats.recentOrders.slice(0, 5).map((order) => (
                    <tr key={order.id}>
                      <td className="font-medium text-twinkle-ink">#{order.id.slice(0, 8).toUpperCase()}</td>
                      <td>{order.user.name}</td>
                      <td>{formatPrice(order.total)}</td>
                      <td className="text-twinkle-ink/50 text-sm">
                        {new Date(order.createdAt).toLocaleDateString()}
                      </td>
                      <td>
                        <Link to={`/admin/orders/${order.id}`} className="text-twinkle-rose hover:underline text-sm font-medium">
                          View
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function AcquisitionFunnel({ analytics }: { analytics: AdminAnalytics }) {
  const isEmpty =
    analytics.funnel.length === 0 &&
    analytics.sources.length === 0 &&
    analytics.products.length === 0 &&
    analytics.daily.length === 0;
  const topSessions = analytics.funnel[0]?.sessions ?? 0;
  const maxDaily = Math.max(1, ...analytics.daily.map((d) => d.sessions));

  return (
    <div className="card p-5 mt-6">
      <div className="flex flex-wrap items-center gap-2 mb-1">
        <h2 className="font-display text-xl font-semibold text-twinkle-ink mr-auto">
          Acquisition &amp; Funnel
        </h2>
        {analytics.approximate && (
          <span className="text-xs font-medium px-2 py-0.5 rounded-full bg-amber-100 text-amber-800">
            Approximate
          </span>
        )}
      </div>
      {analytics.approximate && (
        <p className="text-xs text-twinkle-ink/50 mb-4">
          Funnel counts are approximate for this range (over 50,000 sessions — per-step
          counts used instead of ordered conversion).
        </p>
      )}
      {isEmpty ? (
        <p className="text-sm text-twinkle-ink/50">No visits in range.</p>
      ) : (
        <>
          {analytics.funnel.length > 0 && (
            <ul className="space-y-2 mt-3">
              {analytics.funnel.map((step) => {
                const share = topSessions > 0 ? (step.sessions / topSessions) * 100 : 0;
                return (
                  <li key={step.event}>
                    <div className="flex justify-between text-sm mb-1">
                      <span className="text-twinkle-ink/70">{step.event}</span>
                      <span className="font-semibold text-twinkle-ink">{step.sessions}</span>
                    </div>
                    <div className="h-2 rounded-full bg-twinkle-mist/30 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-twinkle-sage"
                        style={{ width: `${Math.max(share, 2)}%` }}
                      />
                    </div>
                  </li>
                );
              })}
            </ul>
          )}

          {analytics.sources.length > 0 && (
            <>
              <h3 className="font-semibold text-twinkle-ink mt-5 mb-2 text-sm">Sources</h3>
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>Source</th>
                    <th>Sessions</th>
                  </tr>
                </thead>
                <tbody>
                  {analytics.sources.map((s) => (
                    <tr key={s.source}>
                      <td className="font-medium text-twinkle-ink">{s.source}</td>
                      <td>{s.sessions}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          )}

          {analytics.products.length > 0 && (
            <>
              <h3 className="font-semibold text-twinkle-ink mt-5 mb-2 text-sm">Product interest</h3>
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>Product</th>
                    <th>Views</th>
                    <th>Cart</th>
                    <th>Sold</th>
                  </tr>
                </thead>
                <tbody>
                  {analytics.products.slice(0, 10).map((p) => (
                    <tr key={p.productId}>
                      <td className="font-medium text-twinkle-ink">{p.productName}</td>
                      <td>{p.views}</td>
                      <td>{p.cartAdds}</td>
                      <td>{p.unitsSold}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          )}

          {analytics.daily.length > 0 && (
            <>
              <h3 className="font-semibold text-twinkle-ink mt-5 mb-2 text-sm">Daily sessions</h3>
              <div>
                <div className="flex items-end gap-[3px] h-24" role="img" aria-label="Daily sessions chart">
                  {analytics.daily.map((d) => (
                    <div
                      key={d.date}
                      className="flex-1 rounded-t bg-twinkle-sage/70 hover:bg-twinkle-sage min-w-[2px]"
                      style={{ height: `${Math.max((d.sessions / maxDaily) * 100, d.sessions > 0 ? 4 : 1)}%` }}
                      title={`${d.date}: ${d.sessions} sessions · ${d.orders} orders`}
                    />
                  ))}
                </div>
                <div className="flex justify-between text-xs text-twinkle-ink/40 mt-1">
                  <span>{analytics.daily[0]?.date}</span>
                  <span>{analytics.daily[analytics.daily.length - 1]?.date}</span>
                </div>
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}

function RevenueChart({ series }: { series: AdminStats['revenueSeries'] }) {
  const points = series.length > 60 ? series.slice(series.length - 60) : series;
  const max = Math.max(1, ...points.map((p) => p.revenue));
  if (points.every((p) => p.revenue === 0 && p.orders === 0)) {
    return <p className="text-sm text-twinkle-ink/50">No revenue in this range.</p>;
  }
  return (
    <div>
      <div className="flex items-end gap-[3px] h-32" role="img" aria-label="Daily revenue chart">
        {points.map((p) => (
          <div
            key={p.date}
            className="flex-1 rounded-t bg-twinkle-rose/70 hover:bg-twinkle-rose min-w-[2px]"
            style={{ height: `${Math.max((p.revenue / max) * 100, p.orders > 0 ? 4 : 1)}%` }}
            title={`${p.date}: ${formatPrice(p.revenue)} · ${p.orders} orders · ${p.newUsers} new users`}
          />
        ))}
      </div>
      <div className="flex justify-between text-xs text-twinkle-ink/40 mt-1">
        <span>{points[0]?.date}</span>
        <span>{points[points.length - 1]?.date}</span>
      </div>
    </div>
  );
}

function StatCard({ title, value, icon, color }: { title: string; value: string | number; icon: string; color: string }) {
  return (
    <div className="card p-5">
      <div className="flex items-center gap-4">
        <div className={`${color} rounded-xl p-3 text-xl`}>
          {icon}
        </div>
        <div>
          <p className="text-sm text-twinkle-ink/50">{title}</p>
          <p className="text-xl font-bold text-twinkle-ink">{value}</p>
        </div>
      </div>
    </div>
  );
}

export default function AdminDashboardPage() {
  return (
    <AdminRoute>
      <AdminDashboard />
    </AdminRoute>
  );
}