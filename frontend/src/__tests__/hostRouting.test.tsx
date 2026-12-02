import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import App from '../App';
import { isAdminHost, getAdminUrl } from '../utils/hostMode';
import { useAuth } from '../context/AuthContext';

vi.mock('../utils/hostMode', () => ({
  isAdminHost: vi.fn(),
  getAdminUrl: vi.fn(() => 'https://admin.example.com'),
  getShopUrl: () => 'https://shop.example.com',
}));

vi.mock('../context/AuthContext', () => ({
  useAuth: vi.fn(),
  AuthProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

vi.mock('../api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../api')>();
  return {
    ...actual,
    api: { admin: { stats: vi.fn().mockRejectedValue(new Error('offline')) } },
  };
});

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );
}

describe('host routing', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getAdminUrl).mockReturnValue('https://admin.example.com');
    vi.mocked(useAuth).mockReturnValue({
      user: { id: 'admin-1', email: 'admin@example.com', role: 'ADMIN' } as never,
      tokens: null,
      isAuthenticated: true,
      isLoading: false,
      login: vi.fn(),
      register: vi.fn(),
      logout: vi.fn(),
      updateUser: vi.fn(),
    } as never);
  });

  it('redirects /admin on the shop host to the admin host', () => {
    vi.mocked(isAdminHost).mockReturnValue(false);
    renderAt('/admin');

    const redirect = screen.getByTestId('external-redirect');
    expect(redirect.getAttribute('href')).toBe('https://admin.example.com/admin');
  });

  it('routes / to the admin dashboard on the admin host', async () => {
    vi.mocked(isAdminHost).mockReturnValue(true);
    renderAt('/');

    expect(await screen.findByRole('heading', { name: 'Dashboard' })).toBeInTheDocument();
  });

  it('does not register shop routes on the admin host', () => {
    vi.mocked(isAdminHost).mockReturnValue(true);
    renderAt('/shop');

    expect(screen.getByText('Page not found')).toBeInTheDocument();
    expect(screen.queryByText('Browse Our Collection')).not.toBeInTheDocument();
  });

  it('renders NotFound instead of self-redirecting when the admin URL is not configured', () => {
    vi.mocked(isAdminHost).mockReturnValue(false);
    vi.mocked(getAdminUrl).mockReturnValue(window.location.origin);
    renderAt('/admin');

    expect(screen.getByText('Page not found')).toBeInTheDocument();
    expect(screen.queryByTestId('external-redirect')).not.toBeInTheDocument();
  });
});
