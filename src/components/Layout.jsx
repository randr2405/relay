import { NavLink, Outlet } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { modulesFor, SITE_NAMES, ROLE_LABELS } from '../lib/modules'

export default function Layout() {
  const { profile, signOut } = useAuth()
  const modules = modulesFor(profile.role)
  const siteLabel = profile.site_id ? SITE_NAMES[profile.site_id] ?? profile.site_id : 'All sites'

  return (
    <div className="min-h-screen flex flex-col">
      <header className="border-b border-line bg-surface/80 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="flex min-w-0 items-center gap-6">
            <span className="text-xl font-semibold tracking-tight text-lilac-deep">Relay</span>
            <nav className="flex gap-1 overflow-x-auto">
              {modules.map((m) => (
                <NavLink
                  key={m.path}
                  to={m.path}
                  className={({ isActive }) =>
                    `whitespace-nowrap rounded-full px-4 py-1.5 text-sm transition ${
                      isActive
                        ? 'bg-lilac/50 text-lilac-deep'
                        : 'text-ink-soft hover:bg-sky/40 hover:text-sky-deep'
                    }`
                  }
                >
                  {m.label}
                </NavLink>
              ))}
            </nav>
          </div>
          <div className="flex items-center gap-4 text-sm">
            <div className="text-right leading-tight">
              <div className="text-ink">{profile.full_name}</div>
              <div className="mt-1 inline-block rounded-full bg-mint/70 px-2 py-0.5 text-xs text-mint-deep">
                {ROLE_LABELS[profile.role]} · {siteLabel}
              </div>
            </div>
            <button
              onClick={signOut}
              className="rounded-full bg-peach px-4 py-1.5 text-peach-deep transition hover:bg-peach/70"
            >
              Sign out
            </button>
          </div>
        </div>
      </header>
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6">
        <Outlet />
      </main>
    </div>
  )
}