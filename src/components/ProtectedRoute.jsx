import { Navigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { homeFor } from '../lib/modules'

export default function ProtectedRoute({ roles, children }) {
  const { session, profile, loading, signOut } = useAuth()

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center text-ink-soft">
        Loading…
      </div>
    )
  }

  if (!session) return <Navigate to="/login" replace />

  if (!profile) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-4 px-6 text-center">
        <p className="max-w-sm rounded-2xl border border-line bg-surface px-6 py-4 text-ink shadow-lg shadow-lilac/20">
          Your account has no role assigned yet. Contact the administrator.
        </p>
        <button
          onClick={signOut}
          className="rounded-full bg-peach px-5 py-2 text-sm text-peach-deep transition hover:bg-peach/70"
        >
          Sign out
        </button>
      </div>
    )
  }

  if (roles && !roles.includes(profile.role)) {
    return <Navigate to={homeFor(profile.role)} replace />
  }

  return children
}