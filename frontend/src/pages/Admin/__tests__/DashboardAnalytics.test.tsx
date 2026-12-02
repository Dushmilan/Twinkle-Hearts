import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

vi.mock('../../../api.js', () => ({
  api: {
    admin: {
      stats: vi.fn(),
      analytics: vi.fn(),
    },
  },
}));

vi.mock('../../../context/AuthContext', () => ({
  useAuth: vi.fn(),
}));

import { api } from '../../../api.js';
import { useAuth } from '../../../context/AuthContext';
import AdminDashboardPage from '../DashboardPage';

const mockedStats = (overrides = {}) => ({
  success: true,
  data: {
    totalOrders: 5,
    totalRevenue: 10000,
    totalUsers: 3,
    totalProducts: 12,
    avgOrderValue: 2000,
    ordersByStatus: { PENDING_WHATSAPP_CONFIRMATION: 5 },
    repeatCustomerRate: 0.2,
    revenueSeries: [{ date: '2026-12-01', revenue: 10000, orders: 5, newUsers: 1 }],
    topProducts: [],
    wishlistTop: [],
    recentOrders: [],
    ...overrides,
  },
});

const mockedAnalytics = (overrides = {}) => ({
  success: true,
  data: {
    funnel: [
      { event: 'session_start', sessions: 100 },
      { event: 'product_view', sessions: 60, prevStepSessions: 100 },
      { event: 'add_to_cart', sessions: 30, prevStepSessions: 60 },
      { event: 'checkout_start', sessions: 15, prevStepSessions: 30 },
      { event: 'order_placed', sessions: 5, prevStepSessions: 15 },
    ],
    sources: [
      { source: 'instagram', sessions: 70 },
      { source: 'direct', sessions: 30 },
    ],
    products: [
      {
        productId: 'p1',
        productName: 'Rose Card',
        views: 50,
        cartAdds: 20,
        wishlistAdds: 5,
        unitsSold: 3,
      },
    ],
    daily: [
      { date: '2026-12-01', sessions: 60, orders: 3 },
      { date: '2026-12-02', sessions: 40, orders: 2 },
    ],
    approximate: false,
    ...overrides,
  },
});

describe('DashboardPage Acquisition & Funnel', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    (useAuth as ReturnType<typeof vi.fn>).mockReturnValue({
      user: { role: 'ADMIN' },
      isAuthenticated: true,
      isLoading: false,
    });
    (api.admin.stats as ReturnType<typeof vi.fn>).mockResolvedValue(mockedStats());
  });

  it('renders funnel bars from mocked admin.analytics response', async () => {
    (api.admin.analytics as ReturnType<typeof vi.fn>).mockResolvedValue(mockedAnalytics());
    render(
      <MemoryRouter>
        <AdminDashboardPage />
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByText('Acquisition & Funnel')).toBeTruthy();
    });
    expect(screen.getByText('instagram')).toBeTruthy();
    expect(screen.getByText('Rose Card')).toBeTruthy();
    expect(screen.getByText('Viewed a card')).toBeTruthy();
  });

  it('shows empty state when all arrays are empty', async () => {
    (api.admin.analytics as ReturnType<typeof vi.fn>).mockResolvedValue(
      mockedAnalytics({ funnel: [], sources: [], products: [], daily: [] }),
    );
    render(
      <MemoryRouter>
        <AdminDashboardPage />
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByText(/No visits in range/)).toBeTruthy();
    });
  });

  it('shows disclosure text when approximate fallback is set', async () => {
    (api.admin.analytics as ReturnType<typeof vi.fn>).mockResolvedValue(
      mockedAnalytics({ approximate: true }),
    );
    render(
      <MemoryRouter>
        <AdminDashboardPage />
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByText(/Funnel counts are approximate/)).toBeTruthy();
    });
  });
});
