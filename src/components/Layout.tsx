import { NavLink, Outlet } from 'react-router'
import { RouteBoundary } from './RouteBoundary'

// 24px stroke icons, drawn inline so there is no icon dependency.
const ICONS: Record<string, string> = {
  Home: 'M4 11l8-7 8 7v9h-5v-6H9v6H4z',
  Log: 'M6 3h9l3 3v15H6zM9 9h6M9 13h6M9 17h4',
  Progress: 'M4 20V10M10 20V4M16 20v-7M22 20H2',
  Groups:
    'M9 11a3 3 0 100-6 3 3 0 000 6zM3 20c0-3 3-5 6-5s6 2 6 5M17 11a3 3 0 000-6M21 20c0-2.5-1.5-4.2-4-4.8',
  You: 'M12 12a4 4 0 100-8 4 4 0 000 8zM4 21c0-4 4-6 8-6s8 2 8 6',
}

const TABS = [
  { to: '/', label: 'Home', id: 'home' },
  { to: '/log', label: 'Log', id: 'log' },
  { to: '/progress', label: 'Progress', id: 'progress' },
  { to: '/groups', label: 'Groups', id: 'groups' },
  { to: '/settings', label: 'You', id: 'settings' },
]

export function Layout() {
  return (
    <div className="mx-auto flex min-h-dvh max-w-md flex-col">
      <main className="flex-1 pb-20">
        <RouteBoundary>
          <Outlet />
        </RouteBoundary>
      </main>
      <nav
        aria-label="Main"
        className="fixed inset-x-0 bottom-0 border-t border-line bg-surface pb-[env(safe-area-inset-bottom)]"
      >
        <ul className="mx-auto flex max-w-md justify-around">
          {TABS.map((t) => (
            <li key={t.to} className="flex-1">
              <NavLink
                to={t.to}
                end
                data-testid={`nav-${t.id}`}
                className={({ isActive }) =>
                  `flex min-h-14 flex-col items-center justify-center gap-0.5 border-t-2 text-xs font-semibold ${isActive ? 'border-primary text-primary' : 'border-transparent text-muted'}`
                }
              >
                <svg
                  viewBox="0 0 24 24"
                  className="size-6"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden
                >
                  <path d={ICONS[t.label]} />
                </svg>
                {t.label}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  )
}
