import { useState } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'

export default function Login() {
  const { session, signIn } = useAuth()
  const navigate = useNavigate()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  if (session) return <Navigate to="/" replace />

  async function handleSubmit(e) {
    e.preventDefault()
    setBusy(true)
    setError('')
    const err = await signIn(email.trim(), password)
    setBusy(false)
    if (err) {
      setError(err.message)
      return
    }
    navigate('/', { replace: true })
  }

  return (
    <div className="min-h-screen flex items-center justify-center px-4">
      <div className="w-full max-w-sm rounded-3xl border border-line bg-surface p-8 shadow-xl shadow-lilac/30">
        <div className="mb-6 text-center">
          <h1 className="text-3xl font-semibold tracking-tight text-lilac-deep">Relay</h1>
          <p className="mt-1 text-sm text-ink-soft">Production and dispatch control</p>
          <div className="mx-auto mt-4 flex w-24 justify-center gap-1.5">
            <span className="h-1.5 flex-1 rounded-full bg-lilac" />
            <span className="h-1.5 flex-1 rounded-full bg-mint" />
            <span className="h-1.5 flex-1 rounded-full bg-peach" />
            <span className="h-1.5 flex-1 rounded-full bg-sky" />
          </div>
        </div>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="mb-1 block text-sm text-ink-soft">Email</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full rounded-xl border border-line bg-canvas px-3 py-2 text-sm text-ink outline-none focus:border-lilac-deep focus:ring-2 focus:ring-lilac/50"
            />
          </div>
          <div>
            <label className="mb-1 block text-sm text-ink-soft">Password</label>
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full rounded-xl border border-line bg-canvas px-3 py-2 text-sm text-ink outline-none focus:border-lilac-deep focus:ring-2 focus:ring-lilac/50"
            />
          </div>
          {error && (
            <p className="rounded-xl bg-rose/50 px-3 py-2 text-sm text-rose-deep">{error}</p>
          )}
          <button
            type="submit"
            disabled={busy}
            className="w-full rounded-xl bg-lilac-deep px-4 py-2.5 text-sm font-medium text-white transition hover:bg-lilac-deep/90 disabled:opacity-60"
          >
            {busy ? 'Signing in…' : 'Sign in'}
          </button>
        </form>
      </div>
    </div>
  )
}