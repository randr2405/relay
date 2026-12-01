import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../context/AuthContext'
import { SITE_NAMES } from '../lib/modules'

const DUE = {
  overdue: { pill: 'bg-rose text-rose-deep', label: 'Overdue' },
  soon: { pill: 'bg-butter text-butter-deep', label: 'Due soon' },
  ok: { pill: 'bg-mint text-mint-deep', label: 'On schedule' },
  none: { pill: 'bg-sky text-sky-deep', label: 'No due date' },
}

function dueState(due) {
  if (!due) return 'none'
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  const days = Math.round((new Date(`${due}T00:00:00`) - today) / 86400000)
  if (days < 0) return 'overdue'
  if (days <= 2) return 'soon'
  return 'ok'
}

function fmtDate(value) {
  if (!value) return '—'
  return new Date(value).toLocaleDateString('en-ZA', { day: '2-digit', month: 'short' })
}

function fmtDateTime(value) {
  return new Date(value).toLocaleString('en-ZA', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  })
}

function sortQueue(rows, mode) {
  const copy = [...rows]
  if (mode === 'fifo') {
    return copy.sort((a, b) => new Date(a.entered_at) - new Date(b.entered_at))
  }
  return copy.sort((a, b) => {
    if (a.due_date && b.due_date && a.due_date !== b.due_date) return a.due_date < b.due_date ? -1 : 1
    if (a.due_date && !b.due_date) return -1
    if (!a.due_date && b.due_date) return 1
    return new Date(a.entered_at) - new Date(b.entered_at)
  })
}

export default function Dispatch() {
  const { profile } = useAuth()
  const isAdmin = profile.role === 'admin'
  const canEnter = ['admin', 'site_manager'].includes(profile.role)

  const [site, setSite] = useState(profile.site_id ?? 'all')
  const [mode, setMode] = useState('due')
  const [queue, setQueue] = useState([])
  const [shipped, setShipped] = useState([])
  const [loading, setLoading] = useState(true)
  const [updatedAt, setUpdatedAt] = useState(null)
  const [shipInputs, setShipInputs] = useState({})
  const [shipMsg, setShipMsg] = useState(null)
  const [jobMsg, setJobMsg] = useState(null)
  const [busy, setBusy] = useState(false)
  const [jobForm, setJobForm] = useState({
    siteId: profile.site_id ?? 'newcastle',
    jobNo: '',
    client: '',
    description: '',
    qty: '',
    target: '',
    due: '',
  })

  const load = useCallback(async () => {
    let queueQuery = supabase.from('dispatch_queue').select('*')
    let shippedQuery = supabase
      .from('dispatch')
      .select('id, site_id, qty_shipped, shipped_at, jobs(job_no, client)')
      .order('shipped_at', { ascending: false })
      .limit(8)

    if (site !== 'all') {
      queueQuery = queueQuery.eq('site_id', site)
      shippedQuery = shippedQuery.eq('site_id', site)
    }

    const [queueRes, shippedRes] = await Promise.all([queueQuery, shippedQuery])
    setQueue(queueRes.data ?? [])
    setShipped(shippedRes.data ?? [])
    setUpdatedAt(new Date())
    setLoading(false)
  }, [site])

  useEffect(() => {
    load()

    const channel = supabase
      .channel(`dispatch-${site}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'dispatch' }, () => load())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'jobs' }, () => load())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'production_logs' }, () => load())
      .subscribe()

    return () => {
      supabase.removeChannel(channel)
    }
  }, [load, site])

  const sorted = sortQueue(queue, mode)
  const readyUnits = queue.reduce((sum, j) => sum + Math.max(0, Number(j.ready_to_ship)), 0)
  const remainingUnits = queue.reduce((sum, j) => sum + Number(j.remaining), 0)
  const overdueCount = queue.filter((j) => dueState(j.due_date) === 'overdue').length
  const cutoff = Date.now() - 48 * 3600000
  const recent = [...queue]
    .filter((j) => new Date(j.entered_at).getTime() >= cutoff)
    .sort((a, b) => new Date(b.entered_at) - new Date(a.entered_at))

  async function handleShip(job) {
    const ready = Number(job.ready_to_ship)
    const raw = shipInputs[job.job_id]
    const qty = raw === undefined || raw === '' ? ready : Number(raw)
    setShipMsg(null)
    if (!Number.isFinite(qty) || qty <= 0 || qty > ready) {
      setShipMsg({ type: 'error', text: `${job.job_no}: enter between 1 and ${ready}` })
      return
    }
    setBusy(true)
    const { error } = await supabase.from('dispatch').insert({
      site_id: job.site_id,
      job_id: job.job_id,
      qty_shipped: qty,
      shipped_by: profile.id,
    })
    setBusy(false)
    if (error) {
      setShipMsg({ type: 'error', text: error.message })
      return
    }
    setShipInputs((s) => ({ ...s, [job.job_id]: '' }))
    setShipMsg({ type: 'ok', text: `${job.job_no}: ${qty} units shipped` })
    load()
  }

  async function handleAddJob(e) {
    e.preventDefault()
    setBusy(true)
    setJobMsg(null)
    const { error } = await supabase.from('jobs').insert({
      site_id: jobForm.siteId,
      job_no: jobForm.jobNo.trim(),
      client: jobForm.client.trim(),
      description: jobForm.description.trim() || null,
      qty_ordered: Number(jobForm.qty),
      target_per_hour: Number(jobForm.target || 0),
      due_date: jobForm.due || null,
    })
    setBusy(false)
    if (error) {
      setJobMsg({ type: 'error', text: error.message })
      return
    }
    setJobMsg({ type: 'ok', text: `${jobForm.jobNo} entered` })
    setJobForm((f) => ({ ...f, jobNo: '', client: '', description: '', qty: '', target: '', due: '' }))
    load()
  }

  if (loading) {
    return <div className="py-16 text-center text-ink-soft">Loading dispatch data…</div>
  }

  const inputClass =
    'w-full rounded-xl border border-line bg-canvas px-3 py-2 text-sm text-ink outline-none focus:border-lilac-deep focus:ring-2 focus:ring-lilac/50'

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-semibold text-ink">Dispatch</h2>
          <div className="mt-1 flex items-center gap-2 text-sm text-ink-soft">
            <span className="relative flex h-2.5 w-2.5">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-mint-deep opacity-60" />
              <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-mint-deep" />
            </span>
            Live
            {updatedAt && <span>· updated {updatedAt.toLocaleTimeString('en-ZA')}</span>}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex rounded-full border border-line bg-surface p-1 text-sm">
            <button
              onClick={() => setMode('due')}
              className={`rounded-full px-4 py-1.5 transition ${
                mode === 'due' ? 'bg-lilac/50 text-lilac-deep' : 'text-ink-soft'
              }`}
            >
              By due date
            </button>
            <button
              onClick={() => setMode('fifo')}
              className={`rounded-full px-4 py-1.5 transition ${
                mode === 'fifo' ? 'bg-lilac/50 text-lilac-deep' : 'text-ink-soft'
              }`}
            >
              First in
            </button>
          </div>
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
      </div>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-3xl border border-line bg-surface p-5 shadow-lg shadow-lilac/20">
          <div className="text-sm text-ink-soft">Jobs in queue</div>
          <div className="mt-1 text-3xl font-semibold text-lilac-deep">{queue.length}</div>
        </div>
        <div className="rounded-3xl border border-line bg-surface p-5 shadow-lg shadow-mint/40">
          <div className="text-sm text-ink-soft">Ready to ship</div>
          <div className="mt-1 text-3xl font-semibold text-mint-deep">{readyUnits}</div>
        </div>
        <div className="rounded-3xl border border-line bg-surface p-5 shadow-lg shadow-sky/30">
          <div className="text-sm text-ink-soft">Units still to ship</div>
          <div className="mt-1 text-3xl font-semibold text-sky-deep">{remainingUnits}</div>
        </div>
        <div className="rounded-3xl border border-line bg-surface p-5 shadow-lg shadow-rose/40">
          <div className="text-sm text-ink-soft">Overdue jobs</div>
          <div className="mt-1 text-3xl font-semibold text-rose-deep">{overdueCount}</div>
        </div>
      </div>

      <div className="rounded-3xl border border-line bg-surface p-6 shadow-lg shadow-lilac/20">
        <div className="mb-4 flex items-center justify-between">
          <h3 className="text-lg font-semibold text-ink">Dispatch queue</h3>
          <span className="text-sm text-ink-soft">
            {mode === 'due' ? 'Earliest due date first' : 'Oldest entry first'}
          </span>
        </div>
        {shipMsg && (
          <p
            className={`mb-4 rounded-xl px-3 py-2 text-sm ${
              shipMsg.type === 'ok' ? 'bg-mint/60 text-mint-deep' : 'bg-rose/50 text-rose-deep'
            }`}
          >
            {shipMsg.text}
          </p>
        )}
        <div className="overflow-x-auto">
          <table className="w-full min-w-[860px] text-left text-sm">
            <thead>
              <tr className="border-b border-line text-ink-soft">
                <th className="py-2 pr-3 font-medium">#</th>
                <th className="py-2 pr-3 font-medium">Job</th>
                <th className="py-2 pr-3 font-medium">Entered</th>
                <th className="py-2 pr-3 font-medium">Due</th>
                <th className="py-2 pr-3 text-right font-medium">Ordered</th>
                <th className="py-2 pr-3 text-right font-medium">Produced</th>
                <th className="py-2 pr-3 text-right font-medium">Shipped</th>
                <th className="py-2 pr-3 text-right font-medium">Ready</th>
                <th className="py-2 pr-3 text-right font-medium">Left</th>
                <th className="py-2 font-medium">Ship</th>
              </tr>
            </thead>
            <tbody>
              {sorted.map((j, i) => {
                const d = DUE[dueState(j.due_date)]
                const ready = Math.max(0, Number(j.ready_to_ship))
                return (
                  <tr key={j.job_id} className="border-b border-line/60 last:border-0">
                    <td className="py-3 pr-3 font-semibold text-lilac-deep">{i + 1}</td>
                    <td className="py-3 pr-3">
                      <div className="font-medium text-ink">{j.job_no}</div>
                      <div className="text-xs text-ink-soft">
                        {j.client}
                        {site === 'all' && ` · ${SITE_NAMES[j.site_id] ?? j.site_id}`}
                      </div>
                    </td>
                    <td className="py-3 pr-3 text-ink-soft">{fmtDate(j.entered_at)}</td>
                    <td className="py-3 pr-3">
                      <div className="text-ink">{fmtDate(j.due_date)}</div>
                      <span className={`mt-1 inline-block rounded-full px-2 py-0.5 text-xs ${d.pill}`}>
                        {d.label}
                      </span>
                    </td>
                    <td className="py-3 pr-3 text-right text-ink">{j.qty_ordered}</td>
                    <td className="py-3 pr-3 text-right text-ink">{j.produced}</td>
                    <td className="py-3 pr-3 text-right text-ink">{j.shipped}</td>
                    <td className="py-3 pr-3 text-right font-semibold text-mint-deep">{ready}</td>
                    <td className="py-3 pr-3 text-right font-semibold text-sky-deep">{j.remaining}</td>
                    <td className="py-3">
                      {ready > 0 ? (
                        <div className="flex items-center gap-2">
                          <input
                            type="number"
                            min="1"
                            max={ready}
                            placeholder={String(ready)}
                            value={shipInputs[j.job_id] ?? ''}
                            onChange={(e) => setShipInputs((s) => ({ ...s, [j.job_id]: e.target.value }))}
                            className="w-20 rounded-xl border border-line bg-canvas px-2 py-1.5 text-sm text-ink outline-none focus:border-lilac-deep focus:ring-2 focus:ring-lilac/50"
                          />
                          <button
                            onClick={() => handleShip(j)}
                            disabled={busy}
                            className="rounded-full bg-mint px-3 py-1.5 text-xs font-medium text-mint-deep transition hover:bg-mint/70 disabled:opacity-60"
                          >
                            Ship
                          </button>
                        </div>
                      ) : (
                        <span className="rounded-full bg-sky/50 px-2.5 py-1 text-xs text-sky-deep">
                          Awaiting production
                        </span>
                      )}
                    </td>
                  </tr>
                )
              })}
              {sorted.length === 0 && (
                <tr>
                  <td colSpan="10" className="py-8 text-center text-ink-soft">
                    Nothing in the dispatch queue.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-3xl border border-line bg-surface p-6 shadow-lg shadow-peach/30">
          <h3 className="mb-4 text-lg font-semibold text-ink">Just entered the factory</h3>
          <div className="space-y-3">
            {recent.map((j) => (
              <div
                key={j.job_id}
                className="flex items-center justify-between rounded-2xl bg-peach/30 px-4 py-3"
              >
                <div>
                  <div className="font-medium text-ink">
                    {j.job_no} <span className="font-normal text-ink-soft">· {j.client}</span>
                  </div>
                  <div className="text-xs text-ink-soft">Entered {fmtDateTime(j.entered_at)}</div>
                </div>
                <div className="text-right text-sm text-peach-deep">{j.qty_ordered} units</div>
              </div>
            ))}
            {recent.length === 0 && (
              <p className="text-sm text-ink-soft">No new jobs in the last 48 hours.</p>
            )}
          </div>
        </div>

        <div className="rounded-3xl border border-line bg-surface p-6 shadow-lg shadow-mint/30">
          <h3 className="mb-4 text-lg font-semibold text-ink">Recently shipped</h3>
          <div className="space-y-3">
            {shipped.map((s) => (
              <div
                key={s.id}
                className="flex items-center justify-between rounded-2xl bg-mint/30 px-4 py-3"
              >
                <div>
                  <div className="font-medium text-ink">
                    {s.jobs?.job_no}{' '}
                    <span className="font-normal text-ink-soft">· {s.jobs?.client}</span>
                  </div>
                  <div className="text-xs text-ink-soft">{fmtDateTime(s.shipped_at)}</div>
                </div>
                <div className="text-right text-sm text-mint-deep">{s.qty_shipped} units</div>
              </div>
            ))}
            {shipped.length === 0 && <p className="text-sm text-ink-soft">Nothing shipped yet.</p>}
          </div>
        </div>
      </div>

      {canEnter && (
        <form
          onSubmit={handleAddJob}
          className="rounded-3xl border border-line bg-surface p-6 shadow-lg shadow-lilac/20"
        >
          <h3 className="mb-4 text-lg font-semibold text-ink">Enter new job</h3>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {isAdmin && (
              <div>
                <label className="mb-1 block text-sm text-ink-soft">Factory</label>
                <select
                  value={jobForm.siteId}
                  onChange={(e) => setJobForm({ ...jobForm, siteId: e.target.value })}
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
              <label className="mb-1 block text-sm text-ink-soft">Job number</label>
              <input
                required
                value={jobForm.jobNo}
                onChange={(e) => setJobForm({ ...jobForm, jobNo: e.target.value })}
                className={inputClass}
              />
            </div>
            <div>
              <label className="mb-1 block text-sm text-ink-soft">Client</label>
              <input
                required
                value={jobForm.client}
                onChange={(e) => setJobForm({ ...jobForm, client: e.target.value })}
                className={inputClass}
              />
            </div>
            <div>
              <label className="mb-1 block text-sm text-ink-soft">Description</label>
              <input
                value={jobForm.description}
                onChange={(e) => setJobForm({ ...jobForm, description: e.target.value })}
                className={inputClass}
              />
            </div>
            <div>
              <label className="mb-1 block text-sm text-ink-soft">Quantity</label>
              <input
                type="number"
                min="1"
                required
                value={jobForm.qty}
                onChange={(e) => setJobForm({ ...jobForm, qty: e.target.value })}
                className={inputClass}
              />
            </div>
            <div>
              <label className="mb-1 block text-sm text-ink-soft">Target per hour</label>
              <input
                type="number"
                min="0"
                value={jobForm.target}
                onChange={(e) => setJobForm({ ...jobForm, target: e.target.value })}
                className={inputClass}
              />
            </div>
            <div>
              <label className="mb-1 block text-sm text-ink-soft">Due date</label>
              <input
                type="date"
                value={jobForm.due}
                onChange={(e) => setJobForm({ ...jobForm, due: e.target.value })}
                className={inputClass}
              />
            </div>
          </div>
          {jobMsg && (
            <p
              className={`mt-4 rounded-xl px-3 py-2 text-sm ${
                jobMsg.type === 'ok' ? 'bg-mint/60 text-mint-deep' : 'bg-rose/50 text-rose-deep'
              }`}
            >
              {jobMsg.text}
            </p>
          )}
          <button
            type="submit"
            disabled={busy}
            className="mt-4 rounded-xl bg-lilac-deep px-6 py-2.5 text-sm font-medium text-white transition hover:bg-lilac-deep/90 disabled:opacity-60"
          >
            Enter job
          </button>
        </form>
      )}
    </div>
  )
}