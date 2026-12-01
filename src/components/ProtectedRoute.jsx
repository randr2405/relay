import { Navigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { homeFor } from '../lib/modules'

export default function ProtectedRoute({ roles, children }) {
  const { session, profile, loading, signOut } = useAuth()

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center text-slate-400">
        Loading…
      </div>
    )
  }

  if (!session) return <Navigate to="/login" replace />

  if (!profile) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-4 text-center px-6">
        <p className="text-slate-300">Your account has no role assigned yet. Contact the administrator.</p>
        <button
          onClick={signOut}
          className="rounded-md bg-slate-800 px-4 py-2 text-sm hover:bg-slate-700"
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