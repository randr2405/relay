import { createClient } from '@supabase/supabase-js'

const SITES = ['newcastle', 'isithebe']

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' })
    return
  }

  const secret = process.env.INVOICE_WEBHOOK_SECRET
  if (!secret || req.headers['x-api-key'] !== secret) {
    res.status(401).json({ error: 'Invalid API key' })
    return
  }

  const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) {
    res.status(500).json({ error: 'Server is not configured' })
    return
  }

  const { site_id, invoices } = req.body || {}
  if (!SITES.includes(site_id) || !Array.isArray(invoices) || invoices.length === 0) {
    res.status(400).json({ error: 'site_id and a non-empty invoices array are required' })
    return
  }

  const admin = createClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false },
  })

  const { data: jobs } = await admin.from('jobs').select('id, job_no').eq('site_id', site_id)
  const jobMap = Object.fromEntries((jobs ?? []).map((j) => [String(j.job_no).toLowerCase(), j.id]))

  const rows = []
  let skipped = 0
  invoices.forEach((inv) => {
    const amount = Number(inv.amount)
    const date = String(inv.invoice_date ?? '')
    if (!inv.invoice_no || !Number.isFinite(amount) || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      skipped++
      return
    }
    rows.push({
      site_id,
      invoice_no: String(inv.invoice_no),
      client: inv.client ? String(inv.client) : null,
      amount,
      invoice_date: date,
      job_id: inv.job_no ? jobMap[String(inv.job_no).toLowerCase()] ?? null : null,
      source: 'api',
    })
  })

  if (rows.length === 0) {
    res.status(400).json({ error: 'No valid invoices in request', skipped })
    return
  }

  const { error } = await admin
    .from('invoice_imports')
    .upsert(rows, { onConflict: 'site_id,invoice_no' })

  if (error) {
    res.status(400).json({ error: error.message })
    return
  }

  res.status(200).json({ ok: true, imported: rows.length, skipped })
}