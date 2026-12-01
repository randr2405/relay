import { NavLink, Outlet } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { modulesFor, SITE_NAMES, ROLE_LABELS } from '../lib/modules'

export default function Layout() {
  const { profile, signOut } = useAuth()
  const modules = modulesFor(profile.role)
  const siteLabel = profile.site_id ? SITE_NAMES[profile.site_id] ?? profile.site_id : 'All sites'

  return (
    <div className="min-h-screen flex flex-col">
      <header className="border-b border-slate-800 bg-slate-950/80 backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3">
          <div className="flex items-center gap-6">
            <span className="text-xl font-semibold tracking-tight text-emerald-400">Relay</span>
            <nav className="flex gap-1">
              {modules.map((m) => (
                <NavLink
                  key={m.path}
                  to={m.path}
                  className={({ isActive }) =>
                    `rounded-md px-3 py-1.5 text-sm transition ${
                      isActive
                        ? 'bg-emerald-500/15 text-emerald-300'
                        : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800'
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
              <div className="text-slate-200">{profile.full_name}</div>
              <div className="text-xs text-slate-500">
                {ROLE_LABELS[profile.role]} · {siteLabel}
              </div>
            </div>
            <button
              onClick={signOut}
              className="rounded-md bg-slate-800 px-3 py-1.5 hover:bg-slate-700"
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