import { NavLink, Outlet } from 'react-router'

const TABS = [
  { to: '/', label: 'Home' },
  { to: '/log', label: 'Log' },
  { to: '/progress', label: 'Progress' },
  { to: '/groups', label: 'Groups' },
  { to: '/settings', label: 'Settings' },
]

export function Layout() {
  return (
    <div className="mx-auto flex min-h-dvh max-w-md flex-col">
      <main className="flex-1 pb-20">
        <Outlet />
      </main>
      <nav aria-label="Main" className="fixed inset-x-0 bottom-0 border-t border-navy/10 bg-white">
        <ul className="mx-auto flex max-w-md justify-around">
          {TABS.map((t) => (
            <li key={t.to}>
              <NavLink
                to={t.to}
                end
                data-testid={`nav-${t.label.toLowerCase()}`}
                className={({ isActive }) =>
                  `block min-h-12 px-3 py-3 text-sm font-semibold ${isActive ? 'text-action' : 'text-navy/60'}`
                }
              >
                {t.label}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  )
}

export function Placeholder({ title }: { title: string }) {
  return (
    <section className="p-4">
      <h1 className="font-heading text-3xl font-bold uppercase">{title}</h1>
      <p className="mt-2 text-navy/70">Coming in a later phase.</p>
    </section>
  )
}
