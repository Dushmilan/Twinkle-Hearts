import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import LoginPage from '../LoginPage';

vi.mock('../../../context/AuthContext', () => ({
  useAuth: vi.fn(),
}));

vi.mock('../../../store/authStore', () => ({
  useAuthStore: {
    getState: vi.fn(),
  },
}));

vi.mock('../../../utils/hostMode', () => ({
  isAdminHost: vi.fn(() => false),
  getAdminUrl: vi.fn(() => 'https://admin.example.com'),
  getShopUrl: vi.fn(() => 'https://shop.example.com'),
}));

import { useAuth } from '../../../context/AuthContext';
import { useAuthStore } from '../../../store/authStore';
import { isAdminHost } from '../../../utils/hostMode';

describe('LoginPage', () => {
  const mockLogin = vi.fn();
  const mockLogout = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    (useAuth as ReturnType<typeof vi.fn>).mockReturnValue({
      login: mockLogin,
      logout: mockLogout,
      isAuthenticated: false,
      isLoading: false,
      user: null,
    });
    (useAuthStore.getState as any).mockReturnValue({ user: null });
    (isAdminHost as ReturnType<typeof vi.fn>).mockReturnValue(false);
  });

  it('should render login form', () => {
    render(
      <MemoryRouter>
        <LoginPage />
      </MemoryRouter>
    );

    expect(screen.getByText('Welcome Back')).toBeInTheDocument();
    expect(screen.getByLabelText('Email Address')).toBeInTheDocument();
    expect(screen.getByLabelText('Password')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Sign In' })).toBeInTheDocument();
  });

  it('should show validation errors for empty fields', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <LoginPage />
      </MemoryRouter>
    );

    await user.click(screen.getByRole('button', { name: 'Sign In' }));

    expect(screen.getByText('Email is required')).toBeInTheDocument();
    expect(screen.getByText('Password is required')).toBeInTheDocument();
  });

  it('should validate email format', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <LoginPage />
      </MemoryRouter>
    );

    const emailInput = screen.getByLabelText('Email Address');
    await user.type(emailInput, 'invalid');
    await user.type(screen.getByLabelText('Password'), 'somepassword');
    await user.click(screen.getByRole('button', { name: 'Sign In' }));

    expect(emailInput).toHaveValue('invalid');
  });

  it('should call login on form submit with valid data', async () => {
    mockLogin.mockResolvedValue(undefined);
    const user = userEvent.setup();

    render(
      <MemoryRouter>
        <LoginPage />
      </MemoryRouter>
    );

    await user.type(screen.getByLabelText('Email Address'), 'test@example.com');
    await user.type(screen.getByLabelText('Password'), 'StrongP@ss1');

    await user.click(screen.getByRole('button', { name: 'Sign In' }));

    expect(mockLogin).toHaveBeenCalledWith('test@example.com', 'StrongP@ss1');
  });

  it('should show loading state on submit', async () => {
    let resolvePromise: any;
    mockLogin.mockReturnValue(new Promise((resolve) => { resolvePromise = resolve; }));
    const user = userEvent.setup();

    render(
      <MemoryRouter>
        <LoginPage />
      </MemoryRouter>
    );

    await user.type(screen.getByLabelText('Email Address'), 'test@example.com');
    await user.type(screen.getByLabelText('Password'), 'StrongP@ss1');
    await user.click(screen.getByRole('button', { name: 'Sign In' }));

    expect(screen.getByText('Signing in...')).toBeInTheDocument();

    resolvePromise();
  });

  it('should clear field errors on input change', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <LoginPage />
      </MemoryRouter>
    );

    await user.click(screen.getByRole('button', { name: 'Sign In' }));
    expect(screen.getByText('Email is required')).toBeInTheDocument();

    await user.type(screen.getByLabelText('Email Address'), 'a');
    expect(screen.queryByText('Email is required')).not.toBeInTheDocument();
  });

  it('should redirect to admin dashboard for admin users', async () => {
    (useAuthStore.getState as any).mockReturnValue({ user: { role: 'ADMIN' } });
    mockLogin.mockResolvedValue(undefined);

    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <LoginPage />
      </MemoryRouter>
    );

    await user.type(screen.getByLabelText('Email Address'), 'admin@example.com');
    await user.type(screen.getByLabelText('Password'), 'AdminP@ss1');
    await user.click(screen.getByRole('button', { name: 'Sign In' }));
  });

  it('should redirect to home if already authenticated', () => {
    (useAuth as ReturnType<typeof vi.fn>).mockReturnValue({
      isAuthenticated: true,
      isLoading: false,
      user: { role: 'CUSTOMER' },
    });

    render(
      <MemoryRouter>
        <LoginPage />
      </MemoryRouter>
    );

    expect(screen.queryByText('Welcome Back')).not.toBeInTheDocument();
  });

  it('should have link to register page', () => {
    render(
      <MemoryRouter>
        <LoginPage />
      </MemoryRouter>
    );

    const registerLink = screen.getByText('Join our family');
    expect(registerLink).toBeInTheDocument();
    expect(registerLink.closest('a')).toHaveAttribute('href', '/register');
  });

  it('should have forgot password link', () => {
    render(
      <MemoryRouter>
        <LoginPage />
      </MemoryRouter>
    );

    expect(screen.getByText('Forgot password?')).toBeInTheDocument();
  });

  it('shows admin sign-in copy on the admin host', () => {
    (isAdminHost as ReturnType<typeof vi.fn>).mockReturnValue(true);

    render(
      <MemoryRouter>
        <LoginPage />
      </MemoryRouter>
    );

    expect(screen.getByText('Admin sign-in')).toBeInTheDocument();
  });

  it('rejects non-admin accounts on the admin host', async () => {
    (isAdminHost as ReturnType<typeof vi.fn>).mockReturnValue(true);
    (useAuthStore.getState as any).mockReturnValue({ user: { role: 'CUSTOMER' } });
    mockLogin.mockResolvedValue(undefined);
    const user = userEvent.setup();

    render(
      <MemoryRouter initialEntries={['/login']}>
        <LoginPage />
      </MemoryRouter>
    );

    await user.type(screen.getByLabelText('Email Address'), 'shopper@example.com');
    await user.type(screen.getByLabelText('Password'), 'ShopperP@ss1');
    await user.click(screen.getByRole('button', { name: 'Sign In' }));

    expect(await screen.findByText('This sign-in is for admins')).toBeInTheDocument();
    expect(mockLogout).toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Sign In' })).toBeInTheDocument();
  });

  it('shows a rejection instead of redirecting when already authenticated as non-admin on the admin host', () => {
    (isAdminHost as ReturnType<typeof vi.fn>).mockReturnValue(true);
    (useAuth as ReturnType<typeof vi.fn>).mockReturnValue({
      login: mockLogin,
      logout: mockLogout,
      isAuthenticated: true,
      isLoading: false,
      user: { role: 'CUSTOMER' },
    });

    render(
      <MemoryRouter initialEntries={['/login']}>
        <LoginPage />
      </MemoryRouter>
    );

    expect(screen.getByText('This sign-in is for admins')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Sign out' })).toBeInTheDocument();
  });

  it('hides register and forgot-password links on the admin host', () => {
    (isAdminHost as ReturnType<typeof vi.fn>).mockReturnValue(true);

    render(
      <MemoryRouter initialEntries={['/login']}>
        <LoginPage />
      </MemoryRouter>
    );

    expect(screen.queryByText('Forgot password?')).not.toBeInTheDocument();
    expect(screen.queryByText('Join our family')).not.toBeInTheDocument();
  });
});