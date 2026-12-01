import { useState } from 'react'
import { supabase } from '../lib/supabase'
import { ROLE_LABELS, SITE_NAMES } from '../lib/modules'

const inputClass =
  'w-full rounded-xl border border-line bg-canvas px-3 py-2 text-sm text-ink outline-none focus:border-lilac-deep focus:ring-2 focus:ring-lilac/50 disabled:opacity-50'

export default function Users() {
  const [form, setForm] = useState({
    fullName: '',
    email: '',
    password: '',
    role: 'production',
    siteId: 'newcastle',
  })
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState(null)

  async function handleSubmit(e) {
    e.preventDefault()
    setBusy(true)
    setMsg(null)
    const { data } = await supabase.auth.getSession()
    const token = data.session?.access_token
    try {
      const res = await fetch('/api/create-user', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          full_name: form.fullName.trim(),
          email: form.email.trim(),
          password: form.password,
          role: form.role,
          site_id: form.role === 'admin' ? null : form.siteId,
        }),
      })
      const body = await res.json().catch(() => ({}))
      if (!res.ok) {
        setMsg({ type: 'error', text: body.error ?? `Request failed (${res.status})` })
      } else {
        setMsg({ type: 'ok', text: `${form.fullName} can now sign in as ${ROLE_LABELS[form.role]}` })
        setForm((f) => ({ ...f, fullName: '', email: '', password: '' }))
      }
    } catch {
      setMsg({ type: 'error', text: 'Could not reach the server' })
    }
    setBusy(false)
  }

  const webhookUrl = `${window.location.origin}/api/import-invoices`

  return (
    <div className="space-y-6">
      <h2 className="text-2xl font-semibold text-ink">Users</h2>

      <form
        onSubmit={handleSubmit}
        className="rounded-3xl border border-line bg-surface p-6 shadow-lg shadow-lilac/20"
      >
        <h3 className="mb-4 text-lg font-semibold text-ink">Create a login</h3>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <label className="mb-1 block text-sm text-ink-soft">Full name</label>
            <input
              required
              value={form.fullName}
              onChange={(e) => setForm({ ...form, fullName: e.target.value })}
              className={inputClass}
            />
          </div>
          <div>
            <label className="mb-1 block text-sm text-ink-soft">Email</label>
            <input
              type="email"
              required
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              className={inputClass}
            />
          </div>
          <div>
            <label className="mb-1 block text-sm text-ink-soft">Password (min 8 characters)</label>
            <input
              type="password"
              minLength={8}
              required
              value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
              className={inputClass}
            />
          </div>
          <div>
            <label className="mb-1 block text-sm text-ink-soft">Role</label>
            <select
              value={form.role}
              onChange={(e) => setForm({ ...form, role: e.target.value })}
              className={inputClass}
            >
              {Object.entries(ROLE_LABELS).map(([id, label]) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-sm text-ink-soft">Factory</label>
            <select
              value={form.role === 'admin' ? '' : form.siteId}
              disabled={form.role === 'admin'}
              onChange={(e) => setForm({ ...form, siteId: e.target.value })}
              className={inputClass}
            >
              {form.role === 'admin' && <option value="">All sites</option>}
              {Object.entries(SITE_NAMES).map(([id, label]) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </select>
          </div>
        </div>
        {msg && (
          <p
            className={`mt-4 rounded-xl px-3 py-2 text-sm ${
              msg.type === 'ok' ? 'bg-mint/60 text-mint-deep' : 'bg-rose/50 text-rose-deep'
            }`}
          >
            {msg.text}
          </p>
        )}
        <button
          type="submit"
          disabled={busy}
          className="mt-4 rounded-xl bg-lilac-deep px-6 py-2.5 text-sm font-medium text-white transition hover:bg-lilac-deep/90 disabled:opacity-60"
        >
          {busy ? 'Creating…' : 'Create login'}
        </button>
      </form>

      <div className="rounded-3xl border border-line bg-surface p-6 shadow-lg shadow-sky/30">
        <h3 className="mb-2 text-lg font-semibold text-ink">Invoice integration</h3>
        <p className="text-sm text-ink-soft">
          The invoicing software, or a tool such as Zapier or Make, can send invoices straight in with a
          POST request.
        </p>
        <div className="mt-4 space-y-2 text-sm">
          <div className="rounded-xl bg-canvas px-4 py-3 text-ink">
            <span className="text-ink-soft">URL: </span>
            {webhookUrl}
          </div>
          <div className="rounded-xl bg-canvas px-4 py-3 text-ink">
            <span className="text-ink-soft">Header: </span>x-api-key: your INVOICE_WEBHOOK_SECRET value
          </div>
          <pre className="overflow-x-auto rounded-xl bg-canvas px-4 py-3 text-xs text-ink">
{`{
  "site_id": "newcastle",
  "invoices": [
    {
      "invoice_no": "INV-1001",
      "client": "Harbour Textiles",
      "amount": 30000,
      "invoice_date": "2026-12-01",
      "job_no": "NC-1001"
    }
  ]
}`}
          </pre>
        </div>
      </div>
    </div>
  )
}