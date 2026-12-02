import { useEffect, useState, type ReactNode } from 'react';
import { NavLink } from 'react-router-dom';
import { ClipboardList, LayoutDashboard, Package, Users } from 'lucide-react';
import { api } from '../../api.js';

const NAV_ITEMS = [
  { to: '/admin', end: true, label: 'Dashboard', icon: LayoutDashboard },
  { to: '/admin/orders', end: false, label: 'Orders', icon: ClipboardList },
  { to: '/admin/products', end: false, label: 'Products', icon: Package },
  { to: '/admin/users', end: false, label: 'Users', icon: Users },
];

function navClassName({ isActive }: { isActive: boolean }): string {
  return `flex items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors active:scale-[0.98] ${
    isActive
      ? 'bg-twinkle-ink text-white shadow-paper'
      : 'text-twinkle-ink/60 hover:bg-twinkle-sage/20 hover:text-twinkle-ink'
  }`;
}

/**
 * Shared admin shell: persistent nav (sidebar on desktop, horizontal bar on
 * mobile) plus a consistent page container. Replaces the per-page
 * "Back to Dashboard" links and ad-hoc headers.
 */
export default function AdminLayout({ children }: { children: ReactNode }) {
  const [pendingCount, setPendingCount] = useState<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    let promise: ReturnType<typeof api.admin.stats> | null = null;
    try {
      promise = api.admin.stats();
    } catch {
      setPendingCount(null);
      return;
    }
    promise
      .then((res) => {
        if (!cancelled) {
          setPendingCount(res.data.ordersByStatus?.PENDING_WHATSAPP_CONFIRMATION ?? 0);
        }
      })
      .catch(() => {
        if (!cancelled) setPendingCount(null);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className="min-h-[100dvh] bg-twinkle-canvas">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 lg:py-8 lg:grid lg:grid-cols-[220px_1fr] lg:gap-8">
        <aside className="lg:sticky lg:top-6 lg:self-start mb-6 lg:mb-0">
          <p className="hidden lg:block font-display text-lg font-semibold text-twinkle-ink px-3.5 mb-1">
            TwinkleHearts
          </p>
          <p className="hidden lg:block text-xs text-twinkle-ink/50 px-3.5 mb-4">Store admin</p>
          <nav aria-label="Admin" className="flex lg:flex-col gap-1.5 overflow-x-auto pb-1 lg:pb-0">
            {NAV_ITEMS.map(({ to, end, label, icon: Icon }) => (
              <NavLink key={to} to={to} end={end} className={navClassName}>
                <Icon size={17} strokeWidth={2} aria-hidden="true" className="shrink-0" />
                <span className="whitespace-nowrap">{label}</span>
                {label === 'Orders' && pendingCount !== null && pendingCount > 0 && (
                  <span
                    className="ml-auto min-w-[1.5rem] text-center text-xs font-bold px-1.5 py-0.5 rounded-full bg-twinkle-rose text-white"
                    aria-label={`${pendingCount} pending orders`}
                  >
                    {pendingCount > 99 ? '99+' : pendingCount}
                  </span>
                )}
              </NavLink>
            ))}
          </nav>
        </aside>
        <div className="min-w-0">{children}</div>
      </div>
    </div>
  );
}

/** Consistent admin page heading: display-serif title, muted subtitle, optional actions. */
export function AdminPageHeader({
  title,
  subtitle,
  actions,
}: {
  title: string;
  subtitle?: string;
  actions?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-3 mb-6">
      <div className="min-w-0">
        <h1 className="font-display text-2xl md:text-3xl font-semibold tracking-tight text-twinkle-ink">
          {title}
        </h1>
        {subtitle && <p className="text-sm text-twinkle-ink/60 mt-1">{subtitle}</p>}
      </div>
      {actions && <div className="flex items-center gap-2 shrink-0">{actions}</div>}
    </div>
  );
}
