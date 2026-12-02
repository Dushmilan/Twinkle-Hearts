import { Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { useEffect, useRef, lazy, Suspense } from 'react';
import { Toaster } from 'react-hot-toast';
import { ErrorBoundary } from './components/UI/ErrorBoundary';
import { AuthProvider } from './context/AuthContext';
import { ProtectedRoute, AdminRoute } from './components/ProtectedRoute';
import Layout from './components/Layout/Layout';
import { isAdminHost, getAdminUrl } from './utils/hostMode';
import { track, getSessionId } from './lib/analytics';
import HomePage from './pages/Home/HomePage';
import ShopPage from './pages/Shop/ShopPage';
import RangoliPage from './pages/Rangoli/RangoliPage';
import ProductDetailPage from './pages/ProductDetail/ProductDetailPage';
import CartPage from './pages/Cart/CartPage';
import CheckoutPage from './pages/Checkout/CheckoutPage';
import OrderSuccessPage from './pages/OrderSuccess/OrderSuccessPage';
import LoginPage from './pages/Auth/LoginPage';
import RegisterPage from './pages/Auth/RegisterPage';
import ProfilePage from './pages/Profile/ProfilePage';
import OrderHistoryPage from './pages/Orders/OrderHistoryPage';
import AddressManagementPage from './pages/Address/AddressManagementPage';
import WishlistPage from './pages/Wishlist/WishlistPage';
import NotFoundPage from './pages/NotFound/NotFoundPage';
const AdminDashboardPage = lazy(() => import('./pages/Admin/DashboardPage'));
const AdminOrdersPage = lazy(() => import('./pages/Admin/OrdersPage'));
const AdminOrderDetailPage = lazy(() => import('./pages/Admin/OrderDetailPage'));
const AdminProductsPage = lazy(() => import('./pages/Admin/ProductsPage'));
const AdminUsersPage = lazy(() => import('./pages/Admin/UsersPage'));
import { useCartStore } from './store/cartStore';

function ExternalRedirect({ to }: { to: string }) {
  useEffect(() => {
    window.location.replace(to);
  }, [to]);

  return (
    <div className="min-h-screen flex items-center justify-center bg-twinkle-canvas">
      <a
        data-testid="external-redirect"
        href={to}
        className="btn-primary px-6 py-3 rounded-xl font-medium"
      >
        Continue
      </a>
    </div>
  );
}

function AdminOutboundRedirect() {
  const location = useLocation();
  const target = `${getAdminUrl()}${location.pathname}${location.search}`;
  // Unset or same-origin admin URL would redirect the shop to itself in a
  // reload loop. Show NotFound so the misconfiguration is visible.
  let sameOrigin = true;
  try {
    sameOrigin =
      new URL(target, window.location.origin).origin ===
      window.location.origin;
  } catch {
    sameOrigin = true;
  }
  if (sameOrigin) return <NotFoundPage />;
  return <ExternalRedirect to={target} />;
}

const adminFallback = (
  <div className="flex items-center justify-center min-h-screen">
    <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-twinkle-rose" />
  </div>
);

function ShopAppRoutes() {
  return (
    <Layout>
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/shop" element={<ShopPage />} />
        <Route path="/rangoli" element={<RangoliPage />} />
        <Route path="/product/:id" element={<ProductDetailPage />} />
        <Route path="/cart" element={<CartPage />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />

        <Route
          path="/checkout"
          element={
            <ProtectedRoute>
              <CheckoutPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/order-success/:orderId"
          element={
            <ProtectedRoute>
              <OrderSuccessPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/profile"
          element={
            <ProtectedRoute>
              <ProfilePage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/orders"
          element={
            <ProtectedRoute>
              <OrderHistoryPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/addresses"
          element={
            <ProtectedRoute>
              <AddressManagementPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/wishlist"
          element={
            <ProtectedRoute>
              <WishlistPage />
            </ProtectedRoute>
          }
        />

        <Route path="/admin/*" element={<AdminOutboundRedirect />} />

        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </Layout>
  );
}

function AdminAppRoutes() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      {/* Root goes through /login so non-admins land on the rejection
          notice instead of looping / <-> /admin via AdminRoute. */}
      <Route path="/" element={<Navigate to="/login" replace />} />

      <Route
        path="/admin"
        element={
          <AdminRoute>
            <Suspense fallback={adminFallback}>
              <AdminDashboardPage />
            </Suspense>
          </AdminRoute>
        }
      />
      <Route
        path="/admin/orders"
        element={
          <AdminRoute>
            <Suspense fallback={adminFallback}>
              <AdminOrdersPage />
            </Suspense>
          </AdminRoute>
        }
      />
      <Route
        path="/admin/orders/:id"
        element={
          <AdminRoute>
            <Suspense fallback={adminFallback}>
              <AdminOrderDetailPage />
            </Suspense>
          </AdminRoute>
        }
      />
      <Route
        path="/admin/products"
        element={
          <AdminRoute>
            <Suspense fallback={adminFallback}>
              <AdminProductsPage />
            </Suspense>
          </AdminRoute>
        }
      />
      <Route
        path="/admin/users"
        element={
          <AdminRoute>
            <Suspense fallback={adminFallback}>
              <AdminUsersPage />
            </Suspense>
          </AdminRoute>
        }
      />

      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  );
}

/**
 * Emits one `session_start` per analytics session on shop route changes.
 * No-op on admin hosts / localhost / bots via the helper's skip logic.
 */
function AnalyticsRouteListener() {
  const location = useLocation();
  const sentForSession = useRef<string | null>(null);

  useEffect(() => {
    try {
      const sessionId = getSessionId();
      if (sentForSession.current !== sessionId) {
        sentForSession.current = sessionId;
        track('session_start', { path: location.pathname });
      }
    } catch {
      // analytics must never break routing
    }
  }, [location.pathname]);

  return null;
}

function AppRoutes() {
  const syncCart = useCartStore((state) => state.syncCart);

  useEffect(() => {
    syncCart();
  }, [syncCart]);

  return (
    <>
      <AnalyticsRouteListener />
      {isAdminHost() ? <AdminAppRoutes /> : <ShopAppRoutes />}
    </>
  );
}

function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-[9999] focus:px-4 focus:py-2 focus:bg-twinkle-ink focus:text-white focus:rounded-lg focus:outline-none focus:ring-2 focus:ring-twinkle-rose"
        >
          Skip to main content
        </a>
        <AppRoutes />
        <Toaster
          position="top-right"
          containerClassName="aria-live-polite"
          toastOptions={{
            duration: 3000,
            style: {
              background: '#363636',
              color: '#fff',
            },
            success: {
              iconTheme: {
                primary: '#d48a7a',
                secondary: '#fff',
              },
            },
            error: {
              iconTheme: {
                primary: '#ef4444',
                secondary: '#fff',
              },
            },
          }}
        />
      </AuthProvider>
    </ErrorBoundary>
  );
}

export default App;