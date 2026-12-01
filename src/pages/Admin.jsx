import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../context/AuthContext'
import { ROLE_LABELS, SITE_NAMES } from '../lib/modules'
import { money, pct } from '../lib/format'

const selectClass =
  'rounded-xl border border-line bg-canvas px-3 py-1.5 text-sm text-ink outline-none focus:border-lilac-deep focus:ring-2 focus:ring-lilac/50 disabled:opacity-50'

export default function Admin() {
  const { profile } = useAuth()

  const [sites, setSites] = useState([])
  const [jobs, setJobs] = useState([])
  const [board, setBoard] = useState([])
  const [queue, setQueue] = useState([])
  const [stock, setStock] = useState([])
  const [users, setUsers] = useState([])
  const [loading, setLoading] = useState(true)
  const [updatedAt, setUpdatedAt] = useState(null)
  const [userMsg, setUserMsg] = useState(null)

  const load = useCallback(async () => {
    const [siteRes, jobRes, boardRes, queueRes, stockRes, userRes] = await Promise.all([
      supabase.from('site_profit').select('*').order('name'),
      supabase.from('job_profit').select('*').order('profit', { ascending: false }),
      supabase.from('staff_scoreboard').select('*'),
      supabase.from('dispatch_queue').select('*'),
      supabase.from('stock_items').select('*'),
      supabase.from('profiles').select('*').order('full_name'),
    ])
    setSites(siteRes.data ?? [])
    setJobs(jobRes.data ?? [])
    setBoard(boardRes.data ?? [])
    setQueue(queueRes.data ?? [])
    setStock(stockRes.data ?? [])
    setUsers(userRes.data ?? [])
    setUpdatedAt(new Date())
    setLoading(false)
  }, [])

  useEffect(() => {
    load()
    const channel = supabase.channel('admin-overview')
    ;['production_logs', 'dispatch', 'jobs', 'stock_items', 'costs', 'invoice_imports'].forEach((table) => {
      channel.on('postgres_changes', { event: '*', schema: 'public', table }, () => load())
    })
    channel.subscribe()
    return () => {
      supabase.removeChannel(channel)
    }
  }, [load])

  async function saveUser(user, role, siteId) {
    setUserMsg(null)
    const nextSite = role === 'admin' ? null : siteId ?? 'newcastle'
    const { error } = await supabase
      .from('profiles')
      .update({ role, site_id: nextSite })
      .eq('id', user.id)
    if (error) {
      setUserMsg({ type: 'error', text: error.message })
      return
    }
    setUserMsg({ type: 'ok', text: `${user.full_name} updated` })
    load()
  }

  if (loading) {
    return <div className="py-16 text-center text-ink-soft">Loading overview…</div>
  }

  const totalRevenue = sites.reduce((s, r) => s + Number(r.revenue), 0)
  const totalCost = sites.reduce((s, r) => s + Number(r.cost), 0)
  const totalProfit = totalRevenue - totalCost
  const totalMargin = totalRevenue > 0 ? (totalProfit / totalRevenue) * 100 : 0
  const today = new Date().toLocaleDateString('en-CA')

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-semibold text-ink">Admin overview</h2>
        <div className="mt-1 flex items-center gap-2 text-sm text-ink-soft">
          <span className="relative flex h-2.5 w-2.5">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-mint-deep opacity-60" />
            <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-mint-deep" />
          </span>
          Live
          {updatedAt && <span>· updated {updatedAt.toLocaleTimeString('en-ZA')}</span>}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-3xl border border-line bg-surface p-5 shadow-lg shadow-mint/40">
          <div className="text-sm text-ink-soft">Revenue</div>
          <div className="mt-1 text-2xl font-semibold text-mint-deep">{money(totalRevenue)}</div>
        </div>
        <div className="rounded-3xl border border-line bg-surface p-5 shadow-lg shadow-peach/40">
          <div className="text-sm text-ink-soft">Costs</div>
          <div className="mt-1 text-2xl font-semibold text-peach-deep">{money(totalCost)}</div>
        </div>
        <div
          className={`rounded-3xl border border-line bg-surface p-5 shadow-lg ${
            totalProfit >= 0 ? 'shadow-lilac/30' : 'shadow-rose/40'
          }`}
        >
          <div className="text-sm text-ink-soft">Profit</div>
          <div
            className={`mt-1 text-2xl font-semibold ${totalProfit >= 0 ? 'text-lilac-deep' : 'text-rose-deep'}`}
          >
            {money(totalProfit)}
          </div>
        </div>
        <div className="rounded-3xl border border-line bg-surface p-5 shadow-lg shadow-sky/30">
          <div className="text-sm text-ink-soft">Margin</div>
          <div className="mt-1 text-2xl font-semibold text-sky-deep">{pct(totalMargin)}</div>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        {sites.map((s) => {
          const revenue = Number(s.revenue)
          const cost = Number(s.cost)
          const profit = Number(s.profit)
          const margin = revenue > 0 ? (profit / revenue) * 100 : 0
          const siteBoard = board.filter((b) => b.site_id === s.site_id)
          const units = siteBoard.reduce((sum, b) => sum + Number(b.qty_today), 0)
          const hours = siteBoard.reduce((sum, b) => sum + Number(b.hours_today), 0)
          const rate = hours > 0 ? (units / hours).toFixed(1) : '0.0'
          const hitting = siteBoard.filter(
            (b) => Number(b.hours_today) > 0 && Number(b.actual_per_hour) >= Number(b.target_per_hour)
          ).length
          const overdue = queue.filter((q) => q.site_id === s.site_id && q.due_date && q.due_date < today).length
          const ready = queue
            .filter((q) => q.site_id === s.site_id)
            .reduce((sum, q) => sum + Math.max(0, Number(q.ready_to_ship)), 0)
          const low = stock.filter(
            (i) => i.site_id === s.site_id && Number(i.qty) <= Number(i.reorder_level)
          ).length
          const barMax = Math.max(revenue, cost, 1)
          return (
            <div
              key={s.site_id}
              className="rounded-3xl border border-line bg-surface p-6 shadow-lg shadow-lilac/20"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-lg font-semibold text-ink">{SITE_NAMES[s.site_id] ?? s.name}</h3>
                <span
                  className={`rounded-full px-3 py-1 text-sm ${
                    profit >= 0 ? 'bg-mint text-mint-deep' : 'bg-rose text-rose-deep'
                  }`}
                >
                  {profit >= 0 ? 'Profitable' : 'Loss making'}
                </span>
              </div>

              <div className="mt-4 space-y-3">
                <div>
                  <div className="mb-1 flex justify-between text-sm">
                    <span className="text-ink-soft">Revenue</span>
                    <span className="font-medium text-mint-deep">{money(revenue)}</span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-canvas">
                    <div
                      className="h-full rounded-full bg-mint-deep"
                      style={{ width: `${(revenue / barMax) * 100}%` }}
                    />
                  </div>
                </div>
                <div>
                  <div className="mb-1 flex justify-between text-sm">
                    <span className="text-ink-soft">Costs</span>
                    <span className="font-medium text-peach-deep">{money(cost)}</span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-canvas">
                    <div
                      className="h-full rounded-full bg-peach-deep"
                      style={{ width: `${(cost / barMax) * 100}%` }}
                    />
                  </div>
                </div>
              </div>

              <div className="mt-4 grid grid-cols-2 gap-3 text-sm">
                <div className="rounded-2xl bg-lilac/20 px-4 py-3">
                  <div className="text-ink-soft">Profit</div>
                  <div className={`font-semibold ${profit >= 0 ? 'text-lilac-deep' : 'text-rose-deep'}`}>
                    {money(profit)} · {pct(margin)}
                  </div>
                </div>
                <div className="rounded-2xl bg-sky/30 px-4 py-3">
                  <div className="text-ink-soft">Output today</div>
                  <div className="font-semibold text-sky-deep">
                    {units} units · {rate}/hr
                  </div>
                </div>
                <div className="rounded-2xl bg-mint/30 px-4 py-3">
                  <div className="text-ink-soft">Staff on target</div>
                  <div className="font-semibold text-mint-deep">
                    {hitting} / {siteBoard.length}
                  </div>
                </div>
                <div className="rounded-2xl bg-peach/30 px-4 py-3">
                  <div className="text-ink-soft">Ready to ship</div>
                  <div className="font-semibold text-peach-deep">{ready} units</div>
                </div>
                <div className={`rounded-2xl px-4 py-3 ${overdue > 0 ? 'bg-rose/40' : 'bg-canvas'}`}>
                  <div className="text-ink-soft">Overdue jobs</div>
                  <div className={`font-semibold ${overdue > 0 ? 'text-rose-deep' : 'text-ink'}`}>{overdue}</div>
                </div>
                <div className={`rounded-2xl px-4 py-3 ${low > 0 ? 'bg-butter/50' : 'bg-canvas'}`}>
                  <div className="text-ink-soft">Low stock lines</div>
                  <div className={`font-semibold ${low > 0 ? 'text-butter-deep' : 'text-ink'}`}>{low}</div>
                </div>
              </div>
            </div>
          )
        })}
      </div>

      <div className="rounded-3xl border border-line bg-surface p-6 shadow-lg shadow-lilac/20">
        <h3 className="mb-4 text-lg font-semibold text-ink">Job profitability</h3>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead>
              <tr className="border-b border-line text-ink-soft">
                <th className="py-2 pr-3 font-medium">Job</th>
                <th className="py-2 pr-3 font-medium">Factory</th>
                <th className="py-2 pr-3 font-medium">Status</th>
                <th className="py-2 pr-3 text-right font-medium">Revenue</th>
                <th className="py-2 pr-3 text-right font-medium">Cost</th>
                <th className="py-2 text-right font-medium">Profit</th>
              </tr>
            </thead>
            <tbody>
              {jobs.map((j) => {
                const p = Number(j.profit)
                const invoiced = Number(j.revenue) > 0
                return (
                  <tr key={j.job_id} className="border-b border-line/60 last:border-0">
                    <td className="py-2.5 pr-3">
                      <div className="font-medium text-ink">{j.job_no}</div>
                      <div className="text-xs text-ink-soft">{j.client}</div>
                    </td>
                    <td className="py-2.5 pr-3 text-ink-soft">{SITE_NAMES[j.site_id] ?? j.site_id}</td>
                    <td className="py-2.5 pr-3">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-xs ${
                          j.status === 'shipped' ? 'bg-mint text-mint-deep' : 'bg-sky text-sky-deep'
                        }`}
                      >
                        {j.status}
                      </span>
                      {!invoiced && (
                        <span className="ml-2 rounded-full bg-butter px-2.5 py-0.5 text-xs text-butter-deep">
                          Not invoiced
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 pr-3 text-right text-ink">{money(j.revenue)}</td>
                    <td className="py-2.5 pr-3 text-right text-ink">{money(j.cost)}</td>
                    <td
                      className={`py-2.5 text-right font-semibold ${p >= 0 ? 'text-mint-deep' : 'text-rose-deep'}`}
                    >
                      {money(p)}
                    </td>
                  </tr>
                )
              })}
              {jobs.length === 0 && (
                <tr>
                  <td colSpan="6" className="py-6 text-center text-ink-soft">
                    No jobs yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div className="rounded-3xl border border-line bg-surface p-6 shadow-lg shadow-sky/30">
        <h3 className="mb-1 text-lg font-semibold text-ink">Users and roles</h3>
        <p className="mb-4 text-sm text-ink-soft">
          New logins are created in Supabase under Authentication, then given a role here once a profile
          row exists.
        </p>
        {userMsg && (
          <p
            className={`mb-4 rounded-xl px-3 py-2 text-sm ${
              userMsg.type === 'ok' ? 'bg-mint/60 text-mint-deep' : 'bg-rose/50 text-rose-deep'
            }`}
          >
            {userMsg.text}
          </p>
        )}
        <div className="overflow-x-auto">
          <table className="w-full min-w-[520px] text-left text-sm">
            <thead>
              <tr className="border-b border-line text-ink-soft">
                <th className="py-2 pr-3 font-medium">Name</th>
                <th className="py-2 pr-3 font-medium">Role</th>
                <th className="py-2 font-medium">Factory</th>
              </tr>
            </thead>
            <tbody>
              {users.map((u) => {
                const self = u.id === profile.id
                return (
                  <tr key={u.id} className="border-b border-line/60 last:border-0">
                    <td className="py-2.5 pr-3 font-medium text-ink">
                      {u.full_name}
                      {self && <span className="ml-2 text-xs text-ink-soft">(you)</span>}
                    </td>
                    <td className="py-2.5 pr-3">
                      <select
                        value={u.role}
                        disabled={self}
                        onChange={(e) => saveUser(u, e.target.value, u.site_id)}
                        className={selectClass}
                      >
                        {Object.entries(ROLE_LABELS).map(([id, label]) => (
                          <option key={id} value={id}>
                            {label}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="py-2.5">
                      <select
                        value={u.site_id ?? ''}
                        disabled={self || u.role === 'admin'}
                        onChange={(e) => saveUser(u, u.role, e.target.value)}
                        className={selectClass}
                      >
                        {u.role === 'admin' && <option value="">All sites</option>}
                        {Object.entries(SITE_NAMES).map(([id, label]) => (
                          <option key={id} value={id}>
                            {label}
                          </option>
                        ))}
                      </select>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}