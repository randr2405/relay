import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../context/AuthContext'
import { SITE_NAMES } from '../lib/modules'

const STATUS = {
  hit: {
    card: 'border-mint bg-mint/40',
    bar: 'bg-mint-deep',
    text: 'text-mint-deep',
    pill: 'bg-mint text-mint-deep',
    label: 'On target',
  },
  close: {
    card: 'border-butter bg-butter/50',
    bar: 'bg-butter-deep',
    text: 'text-butter-deep',
    pill: 'bg-butter text-butter-deep',
    label: 'Close',
  },
  behind: {
    card: 'border-rose bg-rose/40',
    bar: 'bg-rose-deep',
    text: 'text-rose-deep',
    pill: 'bg-rose text-rose-deep',
    label: 'Behind',
  },
  idle: {
    card: 'border-sky bg-sky/30',
    bar: 'bg-sky-deep',
    text: 'text-sky-deep',
    pill: 'bg-sky text-sky-deep',
    label: 'No output yet',
  },
}

function getStatus(row) {
  if (Number(row.hours_today) === 0) return 'idle'
  const target = Number(row.target_per_hour)
  if (target <= 0) return 'hit'
  const pct = (Number(row.actual_per_hour) / target) * 100
  if (pct >= 100) return 'hit'
  if (pct >= 80) return 'close'
  return 'behind'
}

function formatDue(value) {
  if (!value) return 'No due date'
  return new Date(value).toLocaleDateString('en-ZA', { day: '2-digit', month: 'short' })
}

export default function Production() {
  const { profile } = useAuth()
  const isAdmin = profile.role === 'admin'
  const canSimulate = ['admin', 'site_manager'].includes(profile.role)

  const [site, setSite] = useState(profile.site_id ?? 'all')
  const [board, setBoard] = useState([])
  const [queue, setQueue] = useState([])
  const [loading, setLoading] = useState(true)
  const [updatedAt, setUpdatedAt] = useState(null)
  const [form, setForm] = useState({ staffId: '', jobId: '', qty: '', hours: '1' })
  const [message, setMessage] = useState(null)
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    let boardQuery = supabase.from('staff_scoreboard').select('*').order('name')
    let queueQuery = supabase
      .from('dispatch_queue')
      .select('*')
      .order('due_date', { ascending: true, nullsFirst: false })
      .order('entered_at', { ascending: true })

    if (site !== 'all') {
      boardQuery = boardQuery.eq('site_id', site)
      queueQuery = queueQuery.eq('site_id', site)
    }

    const [boardRes, queueRes] = await Promise.all([boardQuery, queueQuery])
    setBoard(boardRes.data ?? [])
    setQueue(queueRes.data ?? [])
    setUpdatedAt(new Date())
    setLoading(false)
  }, [site])

  useEffect(() => {
    load()

    const channel = supabase
      .channel(`production-${site}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'production_logs' }, () => load())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'jobs' }, () => load())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'dispatch' }, () => load())
      .subscribe()

    return () => {
      supabase.removeChannel(channel)
    }
  }, [load, site])

  const totalQty = board.reduce((sum, r) => sum + Number(r.qty_today), 0)
  const totalHours = board.reduce((sum, r) => sum + Number(r.hours_today), 0)
  const teamRate = totalHours > 0 ? (totalQty / totalHours).toFixed(1) : '0.0'
  const active = board.filter((r) => Number(r.hours_today) > 0)
  const onTarget = board.filter((r) => getStatus(r) === 'hit').length

  const staffRow = board.find((r) => r.staff_id === form.staffId)
  const jobOptions = staffRow ? queue.filter((j) => j.site_id === staffRow.site_id) : []

  async function handleLog(e) {
    e.preventDefault()
    if (!staffRow || !form.jobId || !form.qty) return
    setBusy(true)
    setMessage(null)
    const { error } = await supabase.from('production_logs').insert({
      site_id: staffRow.site_id,
      job_id: form.jobId,
      staff_id: form.staffId,
      qty: Number(form.qty),
      hours: Number(form.hours),
      logged_by: profile.id,
    })
    setBusy(false)
    if (error) {
      setMessage({ type: 'error', text: error.message })
      return
    }
    setMessage({ type: 'ok', text: 'Output logged' })
    setForm((f) => ({ ...f, qty: '' }))
    load()
  }

  async function handleSimulate() {
    setBusy(true)
    setMessage(null)
    const rows = []
    board.forEach((r) => {
      const jobs = queue.filter((j) => j.site_id === r.site_id)
      if (jobs.length === 0) return
      const job = jobs[Math.floor(Math.random() * jobs.length)]
      const target = Number(r.target_per_hour)
      const bias = 0.6 + (([...r.staff_id].reduce((a, c) => a + c.charCodeAt(0), 0) % 6) * 0.1)
      rows.push({
        site_id: r.site_id,
        job_id: job.job_id,
        staff_id: r.staff_id,
        qty: Math.max(0, Math.round(target * 0.25 * (bias + Math.random() * 0.2))),
        hours: 0.25,
        logged_by: profile.id,
      })
    })
    if (rows.length > 0) {
      const { error } = await supabase.from('production_logs').insert(rows)
      if (error) setMessage({ type: 'error', text: error.message })
    }
    setBusy(false)
    load()
  }

  if (loading) {
    return <div className="py-16 text-center text-ink-soft">Loading production data…</div>
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-semibold text-ink">Production</h2>
          <div className="mt-1 flex items-center gap-2 text-sm text-ink-soft">
            <span className="relative flex h-2.5 w-2.5">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-mint-deep opacity-60" />
              <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-mint-deep" />
            </span>
            Live
            {updatedAt && <span>· updated {updatedAt.toLocaleTimeString('en-ZA')}</span>}
          </div>
        </div>
        <div className="flex items-center gap-3">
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
          {canSimulate && (
            <button
              onClick={handleSimulate}
              disabled={busy}
              className="rounded-full bg-lilac px-4 py-2 text-sm font-medium text-lilac-deep transition hover:bg-lilac/70 disabled:opacity-60"
            >
              Simulate output
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-3xl border border-line bg-surface p-5 shadow-lg shadow-lilac/20">
          <div className="text-sm text-ink-soft">Units today</div>
          <div className="mt-1 text-3xl font-semibold text-lilac-deep">{totalQty}</div>
        </div>
        <div className="rounded-3xl border border-line bg-surface p-5 shadow-lg shadow-sky/30">
          <div className="text-sm text-ink-soft">Team rate / hour</div>
          <div className="mt-1 text-3xl font-semibold text-sky-deep">{teamRate}</div>
        </div>
        <div className="rounded-3xl border border-line bg-surface p-5 shadow-lg shadow-mint/40">
          <div className="text-sm text-ink-soft">On target</div>
          <div className="mt-1 text-3xl font-semibold text-mint-deep">
            {onTarget}
            <span className="text-lg text-ink-soft"> / {board.length}</span>
          </div>
        </div>
        <div className="rounded-3xl border border-line bg-surface p-5 shadow-lg shadow-peach/40">
          <div className="text-sm text-ink-soft">Staff producing</div>
          <div className="mt-1 text-3xl font-semibold text-peach-deep">
            {active.length}
            <span className="text-lg text-ink-soft"> / {board.length}</span>
          </div>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {board.map((row) => {
          const key = getStatus(row)
          const s = STATUS[key]
          const target = Number(row.target_per_hour)
          const pct = target > 0 ? Math.min(100, (Number(row.actual_per_hour) / target) * 100) : 100
          return (
            <div key={row.staff_id} className={`rounded-3xl border p-5 transition ${s.card}`}>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="font-medium text-ink">{row.name}</div>
                  {site === 'all' && (
                    <div className="text-xs text-ink-soft">{SITE_NAMES[row.site_id] ?? row.site_id}</div>
                  )}
                </div>
                <span className={`rounded-full px-2.5 py-0.5 text-xs ${s.pill}`}>{s.label}</span>
              </div>
              <div className="mt-4 flex items-end justify-between">
                <div className={`text-3xl font-semibold ${s.text}`}>
                  {Number(row.actual_per_hour).toFixed(1)}
                  <span className="text-sm font-normal text-ink-soft"> / hr</span>
                </div>
                <div className="text-sm text-ink-soft">Target {target}</div>
              </div>
              <div className="mt-3 h-2 overflow-hidden rounded-full bg-surface/80">
                <div className={`h-full rounded-full transition-all ${s.bar}`} style={{ width: `${pct}%` }} />
              </div>
              <div className="mt-3 text-xs text-ink-soft">
                {row.qty_today} units · {Number(row.hours_today).toFixed(1)} h logged
              </div>
            </div>
          )
        })}
        {board.length === 0 && (
          <div className="col-span-full rounded-3xl border border-line bg-surface p-8 text-center text-ink-soft">
            No staff found for this site.
          </div>
        )}
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <form
          onSubmit={handleLog}
          className="space-y-4 rounded-3xl border border-line bg-surface p-6 shadow-lg shadow-lilac/20"
        >
          <h3 className="text-lg font-semibold text-ink">Log output</h3>
          <div>
            <label className="mb-1 block text-sm text-ink-soft">Staff member</label>
            <select
              required
              value={form.staffId}
              onChange={(e) => setForm({ ...form, staffId: e.target.value, jobId: '' })}
              className="w-full rounded-xl border border-line bg-canvas px-3 py-2 text-sm text-ink outline-none focus:border-lilac-deep focus:ring-2 focus:ring-lilac/50"
            >
              <option value="">Select staff</option>
              {board.map((r) => (
                <option key={r.staff_id} value={r.staff_id}>
                  {r.name}
                  {site === 'all' ? ` · ${SITE_NAMES[r.site_id] ?? r.site_id}` : ''}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-sm text-ink-soft">Job</label>
            <select
              required
              value={form.jobId}
              onChange={(e) => setForm({ ...form, jobId: e.target.value })}
              disabled={!staffRow}
              className="w-full rounded-xl border border-line bg-canvas px-3 py-2 text-sm text-ink outline-none focus:border-lilac-deep focus:ring-2 focus:ring-lilac/50 disabled:opacity-60"
            >
              <option value="">Select job</option>
              {jobOptions.map((j) => (
                <option key={j.job_id} value={j.job_id}>
                  {j.job_no} · {j.client}
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="mb-1 block text-sm text-ink-soft">Units</label>
              <input
                type="number"
                min="0"
                required
                value={form.qty}
                onChange={(e) => setForm({ ...form, qty: e.target.value })}
                className="w-full rounded-xl border border-line bg-canvas px-3 py-2 text-sm text-ink outline-none focus:border-lilac-deep focus:ring-2 focus:ring-lilac/50"
              />
            </div>
            <div>
              <label className="mb-1 block text-sm text-ink-soft">Hours</label>
              <input
                type="number"
                min="0.25"
                step="0.25"
                required
                value={form.hours}
                onChange={(e) => setForm({ ...form, hours: e.target.value })}
                className="w-full rounded-xl border border-line bg-canvas px-3 py-2 text-sm text-ink outline-none focus:border-lilac-deep focus:ring-2 focus:ring-lilac/50"
              />
            </div>
          </div>
          {message && (
            <p
              className={`rounded-xl px-3 py-2 text-sm ${
                message.type === 'ok' ? 'bg-mint/60 text-mint-deep' : 'bg-rose/50 text-rose-deep'
              }`}
            >
              {message.text}
            </p>
          )}
          <button
            type="submit"
            disabled={busy}
            className="w-full rounded-xl bg-lilac-deep px-4 py-2.5 text-sm font-medium text-white transition hover:bg-lilac-deep/90 disabled:opacity-60"
          >
            Log output
          </button>
        </form>

        <div className="rounded-3xl border border-line bg-surface p-6 shadow-lg shadow-sky/30">
          <h3 className="mb-4 text-lg font-semibold text-ink">Active jobs</h3>
          <div className="space-y-4">
            {queue.map((j) => {
              const pct = j.qty_ordered > 0 ? Math.min(100, (j.produced / j.qty_ordered) * 100) : 0
              return (
                <div key={j.job_id}>
                  <div className="flex items-center justify-between text-sm">
                    <span className="font-medium text-ink">
                      {j.job_no} <span className="font-normal text-ink-soft">· {j.client}</span>
                    </span>
                    <span className="text-ink-soft">Due {formatDue(j.due_date)}</span>
                  </div>
                  <div className="mt-2 h-2 overflow-hidden rounded-full bg-sky/40">
                    <div className="h-full rounded-full bg-sky-deep transition-all" style={{ width: `${pct}%` }} />
                  </div>
                  <div className="mt-1 text-xs text-ink-soft">
                    {j.produced} of {j.qty_ordered} produced
                  </div>
                </div>
              )
            })}
            {queue.length === 0 && <p className="text-sm text-ink-soft">No active jobs.</p>}
          </div>
        </div>
      </div>
    </div>
  )
}