import { NavLink } from 'react-router-dom';
import ThemeToggle from './ThemeToggle';

const ADMIN_NAV_ITEMS = [
  { to: '/admin', label: 'Dashboard', end: true },
  { to: '/admin/users', label: 'Manage Users' },
  { to: '/admin/shops', label: 'Manage Shops' },
  { to: '/admin/orders', label: 'Orders' },
];

export default function AdminLayout({ onLogout = () => {}, children }) {
  return (
    <div className="min-h-screen bg-background text-text">
      <header className="sticky top-0 z-30 border-b border-border bg-surface/95 backdrop-blur-xs">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-4 sm:px-6">
          <div className="flex items-center gap-3">
            <div>
              <h1 className="text-xl font-bold text-primary sm:text-2xl">
                CampusHub
              </h1>
              <p className="text-xs text-muted-text sm:text-sm">Admin Portal</p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <ThemeToggle />
            <button
              type="button"
              onClick={onLogout}
              className="cursor-pointer rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-white transition hover:bg-primary-hover sm:px-5 sm:py-2.5"
            >
              Logout
            </button>
          </div>

          <nav
            aria-label="Admin navigation"
            className="flex w-full items-center gap-2 overflow-x-auto border-t border-border pt-3 lg:order-2 lg:w-auto lg:border-t-0 lg:pt-0"
          >
            {ADMIN_NAV_ITEMS.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  `whitespace-nowrap rounded-xl px-3.5 py-2 text-sm font-semibold transition ${
                    isActive
                      ? 'bg-primary text-white shadow-xs'
                      : 'text-muted-text hover:bg-surface-muted hover:text-text'
                  }`
                }
              >
                {item.label}
              </NavLink>
            ))}
          </nav>
        </div>
      </header>

      {children}
    </div>
  );
}
