import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../context/AuthContext'
import { SITE_NAMES } from '../lib/modules'
import { fmtDate } from '../lib/format'

const DAYS = 14

const WEEKDAYS = [
  { id: 1, label: 'Mon' },
  { id: 2, label: 'Tue' },
  { id: 3, label: 'Wed' },
  { id: 4, label: 'Thu' },
  { id: 5, label: 'Fri' },
  { id: 6, label: 'Sat' },
  { id: 0, label: 'Sun' },
]

const STATE = {
  ok: { bar: 'bg-mint-deep', pill: 'bg-mint text-mint-deep', label: 'On track' },
  risk: { bar: 'bg-butter-deep', pill: 'bg-butter text-butter-deep', label: 'At risk' },
  late: { bar: 'bg-rose-deep', pill: 'bg-rose text-rose-deep', label: 'Will be late' },
  nodate: { bar: 'bg-sky-deep', pill: 'bg-sky text-sky-deep', label: 'No due date' },
}

const DEFAULT_SETTINGS = { shift_hours: 8, work_days: [1, 2, 3, 4, 5] }

function dayDate(offset) {
  const d = new Date()
  d.setHours(0, 0, 0, 0)
  d.setDate(d.getDate() + offset)
  return d
}

function buildSchedule({ jobs, headcount, avgTarget, shiftHours, workDays, efficiency }) {
  const capacity = headcount * shiftHours * efficiency
  const ordered = [...jobs].sort((a, b) => {
    if (a.rush !== b.rush) return a.rush ? -1 : 1
    if (a.due_date && b.due_date && a.due_date !== b.due_date) return a.due_date < b.due_date ? -1 : 1
    if (a.due_date && !b.due_date) return -1
    if (!a.due_date && b.due_date) return 1
    return new Date(a.entered_at) - new Date(b.entered_at)
  })

  const items = ordered.map((job) => {
    const rate = Number(job.target_per_hour) > 0 ? Number(job.target_per_hour) : avgTarget
    const need = rate > 0 ? job.remaining / rate : 0
    return { job, need, left: need, startDay: null, endDay: null }
  })

  if (capacity > 0 && workDays.length > 0) {
    let day = 0
    let idx = 0
    while (idx < items.length && day < 365) {
      if (workDays.includes(dayDate(day).getDay())) {
        let cap = capacity
        while (cap > 1e-9 && idx < items.length) {
          const it = items[idx]
          if (it.startDay === null) it.startDay = day
          const take = Math.min(cap, it.left)
          it.left -= take
          cap -= take
          it.endDay = day
          if (it.left <= 1e-9) idx++
        }
      }
      day++
    }
  }

  const result = items.map((it) => {
    const finish = it.endDay === null ? null : dayDate(it.endDay)
    let state = 'nodate'
    let slack = null
    if (it.job.due_date) {
      if (!finish) {
        state = 'late'
      } else {
        slack = Math.round((new Date(`${it.job.due_date}T00:00:00`) - finish) / 86400000)
        state = slack < 0 ? 'late' : slack <= 1 ? 'risk' : 'ok'
      }
    }
    return { ...it, finish, slack, state }
  })

  return { capacity, items: result }
}

export default function Schedule() {
  const { profile } = useAuth()
  const isAdmin = profile.role === 'admin'
  const canEdit = ['admin', 'site_manager'].includes(profile.role)

  const [site, setSite] = useState(profile.site_id ?? 'all')
  const [mode, setMode] = useState('target')
  const [data, setData] = useState({ jobs: [], produced: {}, staff: [], settings: [], rates: [] })
  const [loading, setLoading] = useState(true)
  const [msg, setMsg] = useState(null)

  const load = useCallback(async () => {
    const [jobRes, queueRes, staffRes, setRes, rateRes] = await Promise.all([
      supabase
        .from('jobs')
        .select('id, site_id, job_no, client, qty_ordered, target_per_hour, due_date, entered_at, rush, status')
        .neq('status', 'shipped'),
      supabase.from('dispatch_queue').select('job_id, produced'),
      supabase.from('staff').select('id, site_id, target_per_hour').eq('active', true),
      supabase.from('site_settings').select('*'),
      supabase.from('staff_rate_7d').select('*'),
    ])
    const produced = {}
    ;(queueRes.data ?? []).forEach((q) => {
      produced[q.job_id] = Number(q.produced)
    })
    setData({
      jobs: jobRes.data ?? [],
      produced,
      staff: staffRes.data ?? [],
      settings: setRes.data ?? [],
      rates: rateRes.data ?? [],
    })
    setLoading(false)
  }, [])

  useEffect(() => {
    load()
    const channel = supabase.channel('schedule-live')
    ;['production_logs', 'jobs', 'staff', 'site_settings'].forEach((table) => {
      channel.on('postgres_changes', { event: '*', schema: 'public', table }, () => load())
    })
    channel.subscribe()
    return () => {
      supabase.removeChannel(channel)
    }
  }, [load])

  async function updateSettings(siteId, patch) {
    setMsg(null)
    const { error } = await supabase.from('site_settings').update(patch).eq('site_id', siteId)
    if (error) {
      setMsg({ type: 'error', text: error.message })
      return
    }
    load()
  }

  async function toggleRush(job) {
    setMsg(null)
    const { error } = await supabase.from('jobs').update({ rush: !job.rush }).eq('id', job.id)
    if (error) {
      setMsg({ type: 'error', text: error.message })
      return
    }
    load()
  }

  if (loading) {
    return <div className="py-16 text-center text-ink-soft">Building schedule…</div>
  }

  const siteIds = site === 'all' ? Object.keys(SITE_NAMES) : [site]
  const header = Array.from({ length: DAYS }, (_, i) => dayDate(i))

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-semibold text-ink">Production schedule</h2>
          <p className="mt-1 text-sm text-ink-soft">
            Jobs are planned in order of rush flag, then due date, then entry time.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex rounded-full border border-line bg-surface p-1 text-sm">
            <button
              onClick={() => setMode('target')}
              className={`rounded-full px-4 py-1.5 transition ${
                mode === 'target' ? 'bg-lilac/50 text-lilac-deep' : 'text-ink-soft'
              }`}
            >
              Plan at target
            </button>
            <button
              onClick={() => setMode('actual')}
              className={`rounded-full px-4 py-1.5 transition ${
                mode === 'actual' ? 'bg-lilac/50 text-lilac-deep' : 'text-ink-soft'
              }`}
            >
              Plan at actual (7 days)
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

      {msg && <p className="rounded-xl bg-rose/50 px-3 py-2 text-sm text-rose-deep">{msg.text}</p>}

      {siteIds.map((siteId) => {
        const settings = data.settings.find((s) => s.site_id === siteId) ?? DEFAULT_SETTINGS
        const staff = data.staff.filter((s) => s.site_id === siteId)
        const headcount = staff.length
        const targets = staff.map((s) => Number(s.target_per_hour)).filter((t) => t > 0)
        const avgTarget = targets.length ? targets.reduce((a, b) => a + b, 0) / targets.length : 0
        const rates = data.rates.filter((r) => r.site_id === siteId && Number(r.hours_7d) > 0)
        const denom = rates.reduce((sum, r) => sum + Number(r.hours_7d) * Number(r.target_per_hour), 0)
        const numer = rates.reduce((sum, r) => sum + Number(r.qty_7d), 0)
        const measured = denom > 0 ? Math.min(1.5, Math.max(0.3, numer / denom)) : 1
        const efficiency = mode === 'actual' ? measured : 1
        const jobs = data.jobs
          .filter((j) => j.site_id === siteId)
          .map((j) => ({
            ...j,
            remaining: Math.max(0, Number(j.qty_ordered) - (data.produced[j.id] ?? 0)),
          }))
        const planned = jobs.filter((j) => j.remaining > 0)
        const finished = jobs.length - planned.length
        const { capacity, items } = buildSchedule({
          jobs: planned,
          headcount,
          avgTarget,
          shiftHours: Number(settings.shift_hours),
          workDays: settings.work_days,
          efficiency,
        })
        const lateCount = items.filter((i) => i.state === 'late').length
        const riskCount = items.filter((i) => i.state === 'risk').length
        const template = { gridTemplateColumns: `190px repeat(${DAYS}, minmax(34px, 1fr))` }

        return (
          <div
            key={siteId}
            className="space-y-5 rounded-3xl border border-line bg-surface p-6 shadow-lg shadow-lilac/20"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 className="text-lg font-semibold text-ink">{SITE_NAMES[siteId] ?? siteId}</h3>
              <div className="flex gap-2 text-sm">
                <span className="rounded-full bg-rose px-3 py-1 text-rose-deep">{lateCount} late</span>
                <span className="rounded-full bg-butter px-3 py-1 text-butter-deep">{riskCount} at risk</span>
                <span className="rounded-full bg-mint px-3 py-1 text-mint-deep">
                  {items.length - lateCount - riskCount} fine
                </span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <div className="rounded-2xl bg-lilac/20 px-4 py-3 text-sm">
                <div className="text-ink-soft">Active staff</div>
                <div className="font-semibold text-lilac-deep">{headcount}</div>
              </div>
              <div className="rounded-2xl bg-sky/30 px-4 py-3 text-sm">
                <div className="text-ink-soft">Capacity per day</div>
                <div className="font-semibold text-sky-deep">
                  {capacity.toFixed(0)} person-hours · ~{Math.round(capacity * avgTarget)} units
                </div>
              </div>
              <div className="rounded-2xl bg-mint/30 px-4 py-3 text-sm">
                <div className="text-ink-soft">Efficiency used</div>
                <div className="font-semibold text-mint-deep">{Math.round(efficiency * 100)}%</div>
              </div>
              <div className="rounded-2xl bg-peach/30 px-4 py-3 text-sm">
                <div className="text-ink-soft">Produced, awaiting dispatch</div>
                <div className="font-semibold text-peach-deep">{finished} jobs</div>
              </div>
            </div>

            {canEdit && (
              <div className="flex flex-wrap items-center gap-4 rounded-2xl bg-canvas px-4 py-3 text-sm">
                <label className="flex items-center gap-2 text-ink-soft">
                  Shift hours
                  <input
                    key={`${siteId}-${settings.shift_hours}`}
                    type="number"
                    min="1"
                    max="24"
                    step="0.5"
                    defaultValue={settings.shift_hours}
                    onBlur={(e) => {
                      const v = Number(e.target.value)
                      if (v > 0 && v !== Number(settings.shift_hours)) updateSettings(siteId, { shift_hours: v })
                    }}
                    className="w-20 rounded-xl border border-line bg-surface px-2 py-1.5 text-ink outline-none focus:border-lilac-deep focus:ring-2 focus:ring-lilac/50"
                  />
                </label>
                <div className="flex items-center gap-1">
                  {WEEKDAYS.map((d) => {
                    const on = settings.work_days.includes(d.id)
                    return (
                      <button
                        key={d.id}
                        onClick={() =>
                          updateSettings(siteId, {
                            work_days: on
                              ? settings.work_days.filter((x) => x !== d.id)
                              : [...settings.work_days, d.id],
                          })
                        }
                        className={`rounded-full px-3 py-1 text-xs transition ${
                          on ? 'bg-lilac/60 text-lilac-deep' : 'bg-surface text-ink-soft'
                        }`}
                      >
                        {d.label}
                      </button>
                    )
                  })}
                </div>
              </div>
            )}

            <div className="overflow-x-auto">
              <div className="min-w-[760px]">
                <div className="grid text-center text-xs text-ink-soft" style={template}>
                  <div />
                  {header.map((d) => {
                    const working = settings.work_days.includes(d.getDay())
                    return (
                      <div key={d.toISOString()} className={`py-1 ${working ? '' : 'opacity-50'}`}>
                        <div>{d.toLocaleDateString('en-ZA', { weekday: 'short' })}</div>
                        <div className="font-medium text-ink">{d.getDate()}</div>
                      </div>
                    )
                  })}
                </div>
                {items.map((it) => {
                  const s = STATE[it.state]
                  const inWindow = it.startDay !== null && it.startDay < DAYS
                  const colStart = inWindow ? it.startDay + 2 : 0
                  const colEnd = inWindow ? Math.min(it.endDay, DAYS - 1) + 3 : 0
                  return (
                    <div key={it.job.id} className="grid h-11 items-center border-t border-line/60" style={template}>
                      <div className="truncate pr-2 text-sm" style={{ gridColumn: 1, gridRow: 1 }}>
                        <span className="font-medium text-ink">{it.job.job_no}</span>
                        {it.job.rush && (
                          <span className="ml-2 rounded-full bg-peach px-2 py-0.5 text-xs text-peach-deep">Rush</span>
                        )}
                      </div>
                      {header.map((d, i) => (
                        <div
                          key={i}
                          className={`h-full ${settings.work_days.includes(d.getDay()) ? '' : 'bg-canvas'}`}
                          style={{ gridColumn: i + 2, gridRow: 1 }}
                        />
                      ))}
                      {inWindow ? (
                        <div
                          className={`relative z-10 mx-0.5 h-6 rounded-full ${s.bar}`}
                          style={{ gridColumn: `${colStart} / ${colEnd}`, gridRow: 1 }}
                        />
                      ) : (
                        <div
                          className="relative z-10 truncate px-2 text-xs text-ink-soft"
                          style={{ gridColumn: `2 / ${DAYS + 2}`, gridRow: 1 }}
                        >
                          {it.finish ? `Starts after ${DAYS} days` : 'No capacity'}
                        </div>
                      )}
                    </div>
                  )
                })}
                {items.length === 0 && (
                  <div className="border-t border-line/60 py-6 text-center text-sm text-ink-soft">
                    Nothing left to produce.
                  </div>
                )}
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] text-left text-sm">
                <thead>
                  <tr className="border-b border-line text-ink-soft">
                    <th className="py-2 pr-3 font-medium">#</th>
                    <th className="py-2 pr-3 font-medium">Job</th>
                    <th className="py-2 pr-3 text-right font-medium">Left to make</th>
                    <th className="py-2 pr-3 text-right font-medium">Person-hours</th>
                    <th className="py-2 pr-3 font-medium">Planned finish</th>
                    <th className="py-2 pr-3 font-medium">Due</th>
                    <th className="py-2 pr-3 font-medium">Status</th>
                    {canEdit && <th className="py-2 font-medium">Priority</th>}
                  </tr>
                </thead>
                <tbody>
                  {items.map((it, i) => {
                    const s = STATE[it.state]
                    return (
                      <tr key={it.job.id} className="border-b border-line/60 last:border-0">
                        <td className="py-2.5 pr-3 font-semibold text-lilac-deep">{i + 1}</td>
                        <td className="py-2.5 pr-3">
                          <div className="font-medium text-ink">{it.job.job_no}</div>
                          <div className="text-xs text-ink-soft">{it.job.client}</div>
                        </td>
                        <td className="py-2.5 pr-3 text-right text-ink">{it.job.remaining}</td>
                        <td className="py-2.5 pr-3 text-right text-ink-soft">{it.need.toFixed(1)}</td>
                        <td className="py-2.5 pr-3 text-ink">{it.finish ? fmtDate(it.finish) : '—'}</td>
                        <td className="py-2.5 pr-3 text-ink">{fmtDate(it.job.due_date)}</td>
                        <td className="py-2.5 pr-3">
                          <span className={`rounded-full px-2.5 py-0.5 text-xs ${s.pill}`}>{s.label}</span>
                          {it.slack !== null && (
                            <span className="ml-2 text-xs text-ink-soft">
                              {it.slack >= 0 ? `${it.slack}d spare` : `${Math.abs(it.slack)}d over`}
                            </span>
                          )}
                        </td>
                        {canEdit && (
                          <td className="py-2.5">
                            <button
                              onClick={() => toggleRush(it.job)}
                              className={`rounded-full px-3 py-1 text-xs transition ${
                                it.job.rush
                                  ? 'bg-peach text-peach-deep hover:bg-peach/70'
                                  : 'bg-canvas text-ink-soft hover:bg-peach/40'
                              }`}
                            >
                              {it.job.rush ? 'Remove rush' : 'Mark rush'}
                            </button>
                          </td>
                        )}
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )
      })}
    </div>
  )
}