import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../context/AuthContext'
import { SITE_NAMES } from '../lib/modules'

const QUICK = [5, 10, 20, 50]
const MAX_GAP_HOURS = 2
const MIN_HOURS = 1 / 60

function tileClass(row) {
  if (Number(row.hours_today) === 0) return 'border-sky bg-sky/30'
  const target = Number(row.target_per_hour)
  const rate = Number(row.actual_per_hour)
  if (target <= 0 || rate >= target) return 'border-mint bg-mint/40'
  if (rate >= target * 0.8) return 'border-butter bg-butter/50'
  return 'border-rose bg-rose/40'
}

function fmtHours(h) {
  const minutes = Math.round(h * 60)
  if (minutes < 60) return `${minutes} min`
  const whole = Math.floor(minutes / 60)
  const rest = minutes % 60
  return rest === 0 ? `${whole} h` : `${whole} h ${rest} min`
}

export default function Station() {
  const { profile } = useAuth()
  const isAdmin = profile.role === 'admin'

  const [site, setSite] = useState(profile.site_id ?? 'newcastle')
  const [board, setBoard] = useState([])
  const [jobs, setJobs] = useState([])
  const [lastLog, setLastLog] = useState({})
  const [staffId, setStaffId] = useState('')
  const [jobId, setJobId] = useState('')
  const [hours, setHours] = useState('1')
  const [custom, setCustom] = useState('')
  const [msg, setMsg] = useState(null)
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    const dayStart = new Date()
    dayStart.setHours(0, 0, 0, 0)
    const [boardRes, jobRes, logRes] = await Promise.all([
      supabase.from('staff_scoreboard').select('*').eq('site_id', site).order('name'),
      supabase
        .from('dispatch_queue')
        .select('*')
        .eq('site_id', site)
        .order('due_date', { ascending: true, nullsFirst: false }),
      supabase
        .from('production_logs')
        .select('staff_id, logged_at')
        .eq('site_id', site)
        .gte('logged_at', dayStart.toISOString())
        .order('logged_at', { ascending: false }),
    ])
    setBoard(boardRes.data ?? [])
    setJobs((jobRes.data ?? []).filter((j) => Number(j.qty_ordered) > Number(j.produced)))
    const latest = {}
    ;(logRes.data ?? []).forEach((l) => {
      if (!latest[l.staff_id]) latest[l.staff_id] = l.logged_at
    })
    setLastLog(latest)
  }, [site])

  useEffect(() => {
    load()
    const channel = supabase
      .channel(`station-${site}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'production_logs' }, () => load())
      .subscribe()
    return () => {
      supabase.removeChannel(channel)
    }
  }, [load, site])

  const staff = board.find((b) => b.staff_id === staffId)
  const ready = Boolean(staffId && jobId)

  function hoursFor(id) {
    const block = Number(hours)
    const last = lastLog[id]
    if (!last) return { value: block, source: 'block' }
    const gap = (Date.now() - new Date(last).getTime()) / 3600000
    if (gap > MAX_GAP_HOURS) return { value: block, source: 'block' }
    return { value: Math.max(gap, MIN_HOURS), source: 'elapsed' }
  }

  const preview = staffId ? hoursFor(staffId) : null

  async function log(qty) {
    if (!ready || !(qty > 0)) return
    const calc = hoursFor(staffId)
    const value = Math.round(calc.value * 1000) / 1000
    setBusy(true)
    setMsg(null)
    const { error } = await supabase.from('production_logs').insert({
      site_id: site,
      job_id: jobId,
      staff_id: staffId,
      qty,
      hours: value,
      logged_by: profile.id,
    })
    setBusy(false)
    if (error) {
      setMsg({ type: 'error', text: error.message })
      return
    }
    setMsg({ type: 'ok', text: `${staff?.name}: +${qty} logged over ${fmtHours(value)}` })
    setCustom('')
    load()
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h2 className="text-2xl font-semibold text-ink">Station</h2>
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2 text-sm text-ink-soft">
            <span>First log or after a break</span>
            <div className="flex rounded-full border border-line bg-surface p-1 text-sm">
              {[
                ['0.5', '30 min'],
                ['1', '1 hour'],
              ].map(([value, label]) => (
                <button
                  key={value}
                  onClick={() => setHours(value)}
                  className={`rounded-full px-4 py-1.5 transition ${
                    hours === value ? 'bg-lilac/50 text-lilac-deep' : 'text-ink-soft'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
          {isAdmin && (
            <select
              value={site}
              onChange={(e) => {
                setSite(e.target.value)
                setStaffId('')
                setJobId('')
              }}
              className="rounded-full border border-line bg-surface px-4 py-2 text-sm text-ink outline-none focus:border-lilac-deep focus:ring-2 focus:ring-lilac/50"
            >
              {Object.entries(SITE_NAMES).map(([id, label]) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </select>
          )}
        </div>
      </div>

      <div className="rounded-3xl border border-line bg-surface p-6 shadow-lg shadow-sky/30">
        <label className="mb-2 block text-sm text-ink-soft">Job being worked on</label>
        <select
          value={jobId}
          onChange={(e) => setJobId(e.target.value)}
          className="w-full rounded-2xl border border-line bg-canvas px-4 py-3 text-base text-ink outline-none focus:border-lilac-deep focus:ring-2 focus:ring-lilac/50"
        >
          <option value="">Select job</option>
          {jobs.map((j) => (
            <option key={j.job_id} value={j.job_id}>
              {j.job_no} · {j.client} · {Math.max(0, j.qty_ordered - j.produced)} left
            </option>
          ))}
        </select>
      </div>

      <div className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-4">
        {board.map((row) => (
          <button
            key={row.staff_id}
            onClick={() => setStaffId(row.staff_id)}
            className={`rounded-3xl border p-5 text-left transition ${tileClass(row)} ${
              staffId === row.staff_id ? 'ring-4 ring-lilac-deep/60' : ''
            }`}
          >
            <div className="text-lg font-medium text-ink">{row.name}</div>
            <div className="mt-2 text-2xl font-semibold text-ink">
              {Number(row.actual_per_hour).toFixed(1)}
              <span className="text-sm font-normal text-ink-soft"> / {Number(row.target_per_hour)} per hr</span>
            </div>
            <div className="mt-1 text-xs text-ink-soft">{row.qty_today} units today</div>
          </button>
        ))}
        {board.length === 0 && (
          <div className="col-span-full rounded-3xl border border-line bg-surface p-8 text-center text-ink-soft">
            No staff found for this site.
          </div>
        )}
      </div>

      <div className="rounded-3xl border border-line bg-surface p-6 shadow-lg shadow-lilac/20">
        <div className="mb-4 text-sm text-ink-soft">
          {ready && preview
            ? `Logging for ${staff?.name}: this tap counts ${fmtHours(preview.value)} (${
                preview.source === 'elapsed' ? 'time since last log' : 'standard block'
              })`
            : 'Select a job and a staff member first'}
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {QUICK.map((q) => (
            <button
              key={q}
              disabled={!ready || busy}
              onClick={() => log(q)}
              className="rounded-2xl bg-lilac px-4 py-5 text-xl font-semibold text-lilac-deep transition hover:bg-lilac/70 disabled:opacity-40"
            >
              +{q}
            </button>
          ))}
        </div>
        <div className="mt-4 flex gap-3">
          <input
            type="number"
            min="1"
            placeholder="Other quantity"
            value={custom}
            onChange={(e) => setCustom(e.target.value)}
            className="w-full rounded-2xl border border-line bg-canvas px-4 py-3 text-base text-ink outline-none focus:border-lilac-deep focus:ring-2 focus:ring-lilac/50"
          />
          <button
            disabled={!ready || busy || !custom}
            onClick={() => log(Number(custom))}
            className="rounded-2xl bg-lilac-deep px-6 py-3 text-base font-medium text-white transition hover:bg-lilac-deep/90 disabled:opacity-40"
          >
            Log
          </button>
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
      </div>
    </div>
  )
}