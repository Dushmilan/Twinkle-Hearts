import { useState, useEffect } from 'react';
import { ShieldCheck, UserSearch } from 'lucide-react';
import { AdminRoute } from '../../components/ProtectedRoute';
import AdminLayout, { AdminPageHeader } from '../../components/Admin/AdminLayout';
import { formatAdminDate } from '../../components/Admin/adminHelpers';
import EmptyState from '../../components/UI/EmptyState';
import { api } from '../../api.js';
import toastService from '../../utils/toast';
import type { AdminUsersResponse } from '@twinkle-hearts/shared';

type AdminUser = AdminUsersResponse['data']['users'][number];

function AdminUsers() {
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState({ page: 1, limit: 20, total: 0, totalPages: 0 });

  useEffect(() => {
    const debounce = setTimeout(() => {
      fetchUsers();
    }, 400);

    return () => clearTimeout(debounce);
  }, [searchTerm, page]);

  const fetchUsers = async () => {
    setIsLoading(true);
    try {
      const result = await api.admin.users.list({ page, limit: 20, search: searchTerm || undefined });
      setUsers(result.data.users || []);
      setPagination(result.data.pagination || { page: 1, limit: 20, total: 0, totalPages: 0 });
    } catch (error) {
      toastService.error('Failed to load users');
    } finally {
      setIsLoading(false);
    }
  };

  const updateUserRole = async (user: AdminUser, role: string) => {
    if (role === user.role) return;
    const action = role === 'ADMIN' ? 'Promote' : 'Demote';
    const confirmed = window.confirm(
      `${action} ${user.name || user.email} ${role === 'ADMIN' ? 'to admin? They will see the admin panel.' : 'to customer? They will lose admin access.'}`
    );
    if (!confirmed) return;
    const loadingToast = toastService.loading('Updating user role...');

    try {
      await api.admin.users.updateRole(user.id, role);
      toastService.dismiss(loadingToast);
      toastService.success('User role updated');
      fetchUsers();
    } catch (error) {
      toastService.dismiss(loadingToast);
      toastService.error('Failed to update user role');
    }
  };

  return (
    <AdminLayout>
      <AdminPageHeader title="Users" subtitle={`${pagination.total} registered account${pagination.total === 1 ? '' : 's'}.`} />

      <div className="card p-4 mb-6">
        <input
          type="text"
          placeholder="Search by name or email..."
          value={searchTerm}
          onChange={(e) => {
            setSearchTerm(e.target.value);
            setPage(1);
          }}
          aria-label="Search users"
          className="input-field"
        />
      </div>

      <div className="sheet overflow-hidden">
        <div className="overflow-x-auto">
          <table className="admin-table">
            <thead>
              <tr>
                <th>User</th>
                <th>Contact</th>
                <th>Role</th>
                <th>Activity</th>
                <th>Joined</th>
              </tr>
            </thead>
            <tbody>
              {isLoading ? (
                [...Array(5)].map((_, i) => (
                  <tr key={i} className="animate-pulse" aria-hidden="true">
                    <td><div className="h-4 w-36 bg-twinkle-mist/30 rounded" /></td>
                    <td><div className="h-4 w-24 bg-twinkle-mist/30 rounded" /></td>
                    <td><div className="h-5 w-20 bg-twinkle-mist/30 rounded-full" /></td>
                    <td><div className="h-4 w-28 bg-twinkle-mist/30 rounded" /></td>
                    <td><div className="h-4 w-24 bg-twinkle-mist/30 rounded" /></td>
                  </tr>
                ))
              ) : users.length === 0 ? (
                <tr>
                  <td colSpan={5} className="!p-0">
                    <EmptyState
                      icon={UserSearch}
                      title="No users found"
                      description={
                        searchTerm
                          ? `Nobody matches "${searchTerm}".`
                          : 'Accounts will appear here once customers register.'
                      }
                    />
                  </td>
                </tr>
              ) : (
                users.map((user) => (
                  <tr key={user.id}>
                    <td>
                      <div className="text-sm font-medium text-twinkle-ink">{user.name || 'Unnamed'}</div>
                      <div className="text-sm text-twinkle-ink/50">{user.email}</div>
                    </td>
                    <td className="whitespace-nowrap text-sm text-twinkle-ink/50 tabular-nums">
                      {user.phone || 'N/A'}
                    </td>
                    <td className="whitespace-nowrap">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-1 text-xs font-medium rounded-full ${
                          user.role === 'ADMIN'
                            ? 'bg-twinkle-ink text-white'
                            : 'bg-twinkle-sage/15 text-twinkle-sage'
                        }`}
                      >
                        {user.role === 'ADMIN' && <ShieldCheck size={12} aria-hidden="true" />}
                        {user.role === 'ADMIN' ? 'Admin' : 'Customer'}
                      </span>
                      <select
                        value={user.role}
                        onChange={(e) => updateUserRole(user, e.target.value)}
                        aria-label={`Change role for ${user.email}`}
                        className="ml-2 px-2 py-1 text-xs font-medium rounded-lg border border-twinkle-mist bg-transparent text-twinkle-ink/60 hover:text-twinkle-ink focus:ring-2 focus:ring-twinkle-rose focus:border-transparent"
                      >
                        <option value="CUSTOMER">Customer</option>
                        <option value="ADMIN">Admin</option>
                      </select>
                    </td>
                    <td className="whitespace-nowrap text-sm text-twinkle-ink/50 tabular-nums">
                      <div className="flex gap-3">
                        <span title="Orders">{user._count.orders} orders</span>
                        <span title="Addresses">{user._count.addresses} addresses</span>
                        <span title="Wishlist">{user._count.wishlist} wishlist</span>
                      </div>
                    </td>
                    <td className="whitespace-nowrap text-sm text-twinkle-ink/50">
                      {formatAdminDate(user.createdAt)}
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
              Showing {((page - 1) * pagination.limit) + 1} to {Math.min(page * pagination.limit, pagination.total)} of{' '}
              {pagination.total} results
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

export default function AdminUsersPage() {
  return (
    <AdminRoute>
      <AdminUsers />
    </AdminRoute>
  );
}
