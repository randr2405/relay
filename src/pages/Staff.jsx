import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../context/AuthContext'
import { SITE_NAMES } from '../lib/modules'

const inputClass =
  'w-full rounded-xl border border-line bg-canvas px-3 py-2 text-sm text-ink outline-none focus:border-lilac-deep focus:ring-2 focus:ring-lilac/50'

function StaffRow({ member, showSite, onSave }) {
  const [name, setName] = useState(member.name)
  const [target, setTarget] = useState(String(member.target_per_hour))
  const [rate, setRate] = useState(String(member.hourly_rate))
  const [active, setActive] = useState(member.active)

  const dirty =
    name !== member.name ||
    Number(target) !== Number(member.target_per_hour) ||
    Number(rate) !== Number(member.hourly_rate) ||
    active !== member.active

  return (
    <tr className="border-b border-line/60 last:border-0">
      <td className="py-2.5 pr-3">
        <input value={name} onChange={(e) => setName(e.target.value)} className={inputClass} />
      </td>
      {showSite && (
        <td className="py-2.5 pr-3 text-ink-soft">{SITE_NAMES[member.site_id] ?? member.site_id}</td>
      )}
      <td className="py-2.5 pr-3">
        <input
          type="number"
          min="0"
          value={target}
          onChange={(e) => setTarget(e.target.value)}
          className={`${inputClass} w-24`}
        />
      </td>
      <td className="py-2.5 pr-3">
        <input
          type="number"
          min="0"
          step="0.01"
          value={rate}
          onChange={(e) => setRate(e.target.value)}
          className={`${inputClass} w-28`}
        />
      </td>
      <td className="py-2.5 pr-3">
        <button
          onClick={() => setActive(!active)}
          className={`rounded-full px-3 py-1 text-xs transition ${
            active ? 'bg-mint text-mint-deep' : 'bg-canvas text-ink-soft'
          }`}
        >
          {active ? 'Active' : 'Inactive'}
        </button>
      </td>
      <td className="py-2.5">
        <button
          disabled={!dirty}
          onClick={() =>
            onSave(member.id, {
              name: name.trim(),
              target_per_hour: Number(target || 0),
              hourly_rate: Number(rate || 0),
              active,
            })
          }
          className="rounded-full bg-lilac-deep px-4 py-1.5 text-xs font-medium text-white transition hover:bg-lilac-deep/90 disabled:opacity-40"
        >
          Save
        </button>
      </td>
    </tr>
  )
}

export default function Staff() {
  const { profile } = useAuth()
  const isAdmin = profile.role === 'admin'

  const [site, setSite] = useState(profile.site_id ?? 'all')
  const [staff, setStaff] = useState([])
  const [loading, setLoading] = useState(true)
  const [msg, setMsg] = useState(null)
  const [busy, setBusy] = useState(false)
  const [form, setForm] = useState({
    siteId: profile.site_id ?? 'newcastle',
    name: '',
    target: '',
    rate: '',
  })

  const load = useCallback(async () => {
    let query = supabase.from('staff').select('*').order('name')
    if (site !== 'all') query = query.eq('site_id', site)
    const { data } = await query
    setStaff(data ?? [])
    setLoading(false)
  }, [site])

  useEffect(() => {
    load()
  }, [load])

  async function save(id, patch) {
    setMsg(null)
    const { error } = await supabase.from('staff').update(patch).eq('id', id)
    if (error) {
      setMsg({ type: 'error', text: error.message })
      return
    }
    setMsg({ type: 'ok', text: `${patch.name} saved` })
    load()
  }

  async function add(e) {
    e.preventDefault()
    setBusy(true)
    setMsg(null)
    const { error } = await supabase.from('staff').insert({
      site_id: form.siteId,
      name: form.name.trim(),
      target_per_hour: Number(form.target || 0),
      hourly_rate: Number(form.rate || 0),
    })
    setBusy(false)
    if (error) {
      setMsg({ type: 'error', text: error.message })
      return
    }
    setMsg({ type: 'ok', text: `${form.name} added` })
    setForm((f) => ({ ...f, name: '', target: '', rate: '' }))
    load()
  }

  if (loading) {
    return <div className="py-16 text-center text-ink-soft">Loading staff…</div>
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h2 className="text-2xl font-semibold text-ink">Staff</h2>
        {isAdmin && (
          <select
            value={site}
            onChange={(e) => setSite(e.target.value)}
            className="rounded-full border border-line bg-surface px-4 py-2 text-sm text-ink outline-none focus:border-lilac-deep focus:ring-2 focus:ring-lilac/50"
          >
            <option value="all">All sites</option>
            {Object.entries(SITE_NAMES).map(([id, label]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
        )}
      </div>

      {msg && (
        <p
          className={`rounded-xl px-3 py-2 text-sm ${
            msg.type === 'ok' ? 'bg-mint/60 text-mint-deep' : 'bg-rose/50 text-rose-deep'
          }`}
        >
          {msg.text}
        </p>
      )}

      <div className="rounded-3xl border border-line bg-surface p-6 shadow-lg shadow-lilac/20">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead>
              <tr className="border-b border-line text-ink-soft">
                <th className="py-2 pr-3 font-medium">Name</th>
                {site === 'all' && <th className="py-2 pr-3 font-medium">Factory</th>}
                <th className="py-2 pr-3 font-medium">Target / hour</th>
                <th className="py-2 pr-3 font-medium">Hourly rate (R)</th>
                <th className="py-2 pr-3 font-medium">Status</th>
                <th className="py-2 font-medium" />
              </tr>
            </thead>
            <tbody>
              {staff.map((s) => (
                <StaffRow key={s.id} member={s} showSite={site === 'all'} onSave={save} />
              ))}
              {staff.length === 0 && (
                <tr>
                  <td colSpan="6" className="py-8 text-center text-ink-soft">
                    No staff yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <form
        onSubmit={add}
        className="rounded-3xl border border-line bg-surface p-6 shadow-lg shadow-mint/30"
      >
        <h3 className="mb-4 text-lg font-semibold text-ink">Add staff member</h3>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {isAdmin && (
            <div>
              <label className="mb-1 block text-sm text-ink-soft">Factory</label>
              <select
                value={form.siteId}
                onChange={(e) => setForm({ ...form, siteId: e.target.value })}
                className={inputClass}
              >
                {Object.entries(SITE_NAMES).map(([id, label]) => (
                  <option key={id} value={id}>
                    {label}
                  </option>
                ))}
              </select>
            </div>
          )}
          <div>
            <label className="mb-1 block text-sm text-ink-soft">Name</label>
            <input
              required
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              className={inputClass}
            />
          </div>
          <div>
            <label className="mb-1 block text-sm text-ink-soft">Target / hour</label>
            <input
              type="number"
              min="0"
              required
              value={form.target}
              onChange={(e) => setForm({ ...form, target: e.target.value })}
              className={inputClass}
            />
          </div>
          <div>
            <label className="mb-1 block text-sm text-ink-soft">Hourly rate (R)</label>
            <input
              type="number"
              min="0"
              step="0.01"
              value={form.rate}
              onChange={(e) => setForm({ ...form, rate: e.target.value })}
              className={inputClass}
            />
          </div>
        </div>
        <button
          type="submit"
          disabled={busy}
          className="mt-4 rounded-xl bg-lilac-deep px-6 py-2.5 text-sm font-medium text-white transition hover:bg-lilac-deep/90 disabled:opacity-60"
        >
          Add staff member
        </button>
      </form>
    </div>
  )
}