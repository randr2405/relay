import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../context/AuthContext'
import { SITE_NAMES } from '../lib/modules'
import { fmtDate, money } from '../lib/format'

const inputClass =
  'w-full rounded-xl border border-line bg-canvas px-3 py-2 text-sm text-ink outline-none focus:border-lilac-deep focus:ring-2 focus:ring-lilac/50'

const CATEGORIES = ['Materials', 'Labour', 'Overheads', 'Transport', 'Other']

function parseCsv(text) {
  const rows = []
  let row = []
  let cur = ''
  let quoted = false
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        cur += '"'
        i++
      } else if (ch === '"') {
        quoted = false
      } else {
        cur += ch
      }
    } else if (ch === '"') {
      quoted = true
    } else if (ch === ',') {
      row.push(cur)
      cur = ''
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++
      row.push(cur)
      cur = ''
      if (row.some((c) => c.trim() !== '')) rows.push(row)
      row = []
    } else {
      cur += ch
    }
  }
  row.push(cur)
  if (row.some((c) => c.trim() !== '')) rows.push(row)
  return rows
}

export default function Invoicing() {
  const { profile } = useAuth()
  const isAdmin = profile.role === 'admin'

  const [site, setSite] = useState(profile.site_id ?? 'newcastle')
  const [invoices, setInvoices] = useState([])
  const [costs, setCosts] = useState([])
  const [jobs, setJobs] = useState([])
  const [summary, setSummary] = useState({ revenue: 0, cost: 0, profit: 0 })
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [csvMsg, setCsvMsg] = useState(null)
  const [costMsg, setCostMsg] = useState(null)
  const [fileKey, setFileKey] = useState(0)
  const [costForm, setCostForm] = useState({
    category: 'Materials',
    amount: '',
    jobId: '',
    date: new Date().toLocaleDateString('en-CA'),
  })

  const load = useCallback(async () => {
    const [invRes, costRes, jobRes, sumRes] = await Promise.all([
      supabase
        .from('invoice_imports')
        .select('*, jobs(job_no)')
        .eq('site_id', site)
        .order('invoice_date', { ascending: false })
        .limit(15),
      supabase
        .from('costs')
        .select('*, jobs(job_no)')
        .eq('site_id', site)
        .order('incurred_on', { ascending: false })
        .limit(15),
      supabase.from('jobs').select('id, job_no, client').eq('site_id', site).order('job_no'),
      supabase.from('site_profit').select('*').eq('site_id', site).maybeSingle(),
    ])
    setInvoices(invRes.data ?? [])
    setCosts(costRes.data ?? [])
    setJobs(jobRes.data ?? [])
    setSummary(sumRes.data ?? { revenue: 0, cost: 0, profit: 0 })
    setLoading(false)
  }, [site])

  useEffect(() => {
    load()
    const channel = supabase
      .channel(`invoicing-${site}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'invoice_imports' }, () => load())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'costs' }, () => load())
      .subscribe()
    return () => {
      supabase.removeChannel(channel)
    }
  }, [load, site])

  async function handleFile(e) {
    const file = e.target.files?.[0]
    if (!file) return
    setCsvMsg(null)
    setBusy(true)
    const text = await file.text()
    const table = parseCsv(text)
    if (table.length < 2) {
      setBusy(false)
      setCsvMsg({ type: 'error', text: 'The file has no data rows' })
      return
    }
    const headers = table[0].map((h) => h.trim().toLowerCase())
    const idx = (name) => headers.indexOf(name)
    const required = ['invoice_no', 'amount', 'invoice_date']
    const missing = required.filter((r) => idx(r) === -1)
    if (missing.length) {
      setBusy(false)
      setCsvMsg({ type: 'error', text: `Missing columns: ${missing.join(', ')}` })
      return
    }
    const jobMap = Object.fromEntries(jobs.map((j) => [j.job_no.toLowerCase(), j.id]))
    const payload = []
    let skipped = 0
    table.slice(1).forEach((r) => {
      const invoiceNo = (r[idx('invoice_no')] ?? '').trim()
      const amount = Number((r[idx('amount')] ?? '').replace(/[^0-9.\-]/g, ''))
      const date = (r[idx('invoice_date')] ?? '').trim()
      const jobNo = idx('job_no') !== -1 ? (r[idx('job_no')] ?? '').trim().toLowerCase() : ''
      if (!invoiceNo || !Number.isFinite(amount) || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
        skipped++
        return
      }
      payload.push({
        site_id: site,
        invoice_no: invoiceNo,
        client: idx('client') !== -1 ? (r[idx('client')] ?? '').trim() || null : null,
        amount,
        invoice_date: date,
        job_id: jobMap[jobNo] ?? null,
        source: 'csv',
      })
    })
    if (payload.length === 0) {
      setBusy(false)
      setCsvMsg({ type: 'error', text: `No valid rows found (${skipped} skipped)` })
      return
    }
    const { error } = await supabase
      .from('invoice_imports')
      .upsert(payload, { onConflict: 'site_id,invoice_no' })
    setBusy(false)
    setFileKey((k) => k + 1)
    if (error) {
      setCsvMsg({ type: 'error', text: error.message })
      return
    }
    setCsvMsg({
      type: 'ok',
      text: `${payload.length} invoices imported${skipped ? `, ${skipped} rows skipped` : ''}`,
    })
    load()
  }

  async function handleCost(e) {
    e.preventDefault()
    setBusy(true)
    setCostMsg(null)
    const { error } = await supabase.from('costs').insert({
      site_id: site,
      job_id: costForm.jobId || null,
      category: costForm.category,
      amount: Number(costForm.amount),
      incurred_on: costForm.date,
    })
    setBusy(false)
    if (error) {
      setCostMsg({ type: 'error', text: error.message })
      return
    }
    setCostMsg({ type: 'ok', text: 'Cost recorded' })
    setCostForm((f) => ({ ...f, amount: '' }))
    load()
  }

  if (loading) {
    return <div className="py-16 text-center text-ink-soft">Loading invoicing…</div>
  }

  const profit = Number(summary.profit)

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h2 className="text-2xl font-semibold text-ink">Invoicing and costs</h2>
        {isAdmin ? (
          <select
            value={site}
            onChange={(e) => {
              setLoading(true)
              setSite(e.target.value)
            }}
            className="rounded-full border border-line bg-surface px-4 py-2 text-sm text-ink outline-none focus:border-lilac-deep focus:ring-2 focus:ring-lilac/50"
          >
            {Object.entries(SITE_NAMES).map(([id, label]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
        ) : (
          <span className="rounded-full bg-mint/70 px-3 py-1 text-sm text-mint-deep">
            {SITE_NAMES[site] ?? site}
          </span>
        )}
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-3xl border border-line bg-surface p-5 shadow-lg shadow-mint/40">
          <div className="text-sm text-ink-soft">Invoiced revenue</div>
          <div className="mt-1 text-3xl font-semibold text-mint-deep">{money(summary.revenue)}</div>
        </div>
        <div className="rounded-3xl border border-line bg-surface p-5 shadow-lg shadow-peach/40">
          <div className="text-sm text-ink-soft">Costs</div>
          <div className="mt-1 text-3xl font-semibold text-peach-deep">{money(summary.cost)}</div>
        </div>
        <div
          className={`rounded-3xl border border-line bg-surface p-5 shadow-lg ${
            profit >= 0 ? 'shadow-lilac/30' : 'shadow-rose/40'
          }`}
        >
          <div className="text-sm text-ink-soft">Profit</div>
          <div
            className={`mt-1 text-3xl font-semibold ${profit >= 0 ? 'text-lilac-deep' : 'text-rose-deep'}`}
          >
            {money(profit)}
          </div>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="space-y-4 rounded-3xl border border-line bg-surface p-6 shadow-lg shadow-sky/30">
          <h3 className="text-lg font-semibold text-ink">Import invoices (CSV)</h3>
          <p className="text-sm text-ink-soft">
            Columns: invoice_no, client, amount, invoice_date (YYYY-MM-DD), job_no (optional). Existing
            invoice numbers are updated.
          </p>
          <input
            key={fileKey}
            type="file"
            accept=".csv,text/csv"
            onChange={handleFile}
            disabled={busy}
            className="block w-full text-sm text-ink-soft file:mr-4 file:rounded-full file:border-0 file:bg-sky file:px-4 file:py-2 file:text-sm file:font-medium file:text-sky-deep hover:file:bg-sky/70"
          />
          {csvMsg && (
            <p
              className={`rounded-xl px-3 py-2 text-sm ${
                csvMsg.type === 'ok' ? 'bg-mint/60 text-mint-deep' : 'bg-rose/50 text-rose-deep'
              }`}
            >
              {csvMsg.text}
            </p>
          )}
        </div>

        <form
          onSubmit={handleCost}
          className="space-y-4 rounded-3xl border border-line bg-surface p-6 shadow-lg shadow-peach/30"
        >
          <h3 className="text-lg font-semibold text-ink">Record a cost</h3>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="mb-1 block text-sm text-ink-soft">Category</label>
              <select
                value={costForm.category}
                onChange={(e) => setCostForm({ ...costForm, category: e.target.value })}
                className={inputClass}
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-sm text-ink-soft">Amount (R)</label>
              <input
                type="number"
                min="0"
                step="0.01"
                required
                value={costForm.amount}
                onChange={(e) => setCostForm({ ...costForm, amount: e.target.value })}
                className={inputClass}
              />
            </div>
            <div>
              <label className="mb-1 block text-sm text-ink-soft">Job</label>
              <select
                value={costForm.jobId}
                onChange={(e) => setCostForm({ ...costForm, jobId: e.target.value })}
                className={inputClass}
              >
                <option value="">General overhead</option>
                {jobs.map((j) => (
                  <option key={j.id} value={j.id}>
                    {j.job_no} · {j.client}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-sm text-ink-soft">Date</label>
              <input
                type="date"
                required
                value={costForm.date}
                onChange={(e) => setCostForm({ ...costForm, date: e.target.value })}
                className={inputClass}
              />
            </div>
          </div>
          {costMsg && (
            <p
              className={`rounded-xl px-3 py-2 text-sm ${
                costMsg.type === 'ok' ? 'bg-mint/60 text-mint-deep' : 'bg-rose/50 text-rose-deep'
              }`}
            >
              {costMsg.text}
            </p>
          )}
          <button
            type="submit"
            disabled={busy}
            className="w-full rounded-xl bg-lilac-deep px-4 py-2.5 text-sm font-medium text-white transition hover:bg-lilac-deep/90 disabled:opacity-60"
          >
            Record cost
          </button>
        </form>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-3xl border border-line bg-surface p-6 shadow-lg shadow-mint/30">
          <h3 className="mb-4 text-lg font-semibold text-ink">Recent invoices</h3>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[420px] text-left text-sm">
              <thead>
                <tr className="border-b border-line text-ink-soft">
                  <th className="py-2 pr-3 font-medium">Invoice</th>
                  <th className="py-2 pr-3 font-medium">Job</th>
                  <th className="py-2 pr-3 font-medium">Date</th>
                  <th className="py-2 text-right font-medium">Amount</th>
                </tr>
              </thead>
              <tbody>
                {invoices.map((i) => (
                  <tr key={i.id} className="border-b border-line/60 last:border-0">
                    <td className="py-2.5 pr-3">
                      <div className="font-medium text-ink">{i.invoice_no}</div>
                      <div className="text-xs text-ink-soft">{i.client}</div>
                    </td>
                    <td className="py-2.5 pr-3 text-ink-soft">{i.jobs?.job_no ?? '—'}</td>
                    <td className="py-2.5 pr-3 text-ink-soft">{fmtDate(i.invoice_date)}</td>
                    <td className="py-2.5 text-right font-semibold text-mint-deep">{money(i.amount)}</td>
                  </tr>
                ))}
                {invoices.length === 0 && (
                  <tr>
                    <td colSpan="4" className="py-6 text-center text-ink-soft">
                      No invoices imported yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="rounded-3xl border border-line bg-surface p-6 shadow-lg shadow-peach/30">
          <h3 className="mb-4 text-lg font-semibold text-ink">Recent costs</h3>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[420px] text-left text-sm">
              <thead>
                <tr className="border-b border-line text-ink-soft">
                  <th className="py-2 pr-3 font-medium">Category</th>
                  <th className="py-2 pr-3 font-medium">Job</th>
                  <th className="py-2 pr-3 font-medium">Date</th>
                  <th className="py-2 text-right font-medium">Amount</th>
                </tr>
              </thead>
              <tbody>
                {costs.map((c) => (
                  <tr key={c.id} className="border-b border-line/60 last:border-0">
                    <td className="py-2.5 pr-3 font-medium text-ink">{c.category}</td>
                    <td className="py-2.5 pr-3 text-ink-soft">{c.jobs?.job_no ?? 'General'}</td>
                    <td className="py-2.5 pr-3 text-ink-soft">{fmtDate(c.incurred_on)}</td>
                    <td className="py-2.5 text-right font-semibold text-peach-deep">{money(c.amount)}</td>
                  </tr>
                ))}
                {costs.length === 0 && (
                  <tr>
                    <td colSpan="4" className="py-6 text-center text-ink-soft">
                      No costs recorded yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  )
}