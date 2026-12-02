import { createClient } from '@supabase/supabase-js'

const ROLES = ['admin', 'site_manager', 'production', 'dispatch', 'stock', 'invoicing']
const SITES = ['newcastle', 'isithebe']

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' })
    return
  }

  const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) {
    res.status(500).json({ error: 'Server is not configured' })
    return
  }

  const admin = createClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false },
  })

  const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, '')
  if (!token) {
    res.status(401).json({ error: 'Not signed in' })
    return
  }

  const { data: caller, error: callerError } = await admin.auth.getUser(token)
  if (callerError || !caller?.user) {
    res.status(401).json({ error: 'Invalid session' })
    return
  }

  const { data: callerProfile, error: lookupError } = await admin
    .from('profiles')
    .select('role')
    .eq('id', caller.user.id)
    .maybeSingle()

  if (lookupError) {
    res.status(500).json({ error: `Profile lookup failed: ${lookupError.message}` })
    return
  }

  if (!callerProfile) {
    res.status(403).json({ error: 'No profile found for this login' })
    return
  }

  if (callerProfile.role !== 'admin') {
    res.status(403).json({ error: `Admins only (your role: ${callerProfile.role})` })
    return
  }

  const { email, password, full_name, role, site_id } = req.body || {}

  if (!email || !password || !full_name || !ROLES.includes(role)) {
    res.status(400).json({ error: 'Name, email, password and a valid role are required' })
    return
  }
  if (String(password).length < 8) {
    res.status(400).json({ error: 'Password must be at least 8 characters' })
    return
  }
  if (role !== 'admin' && !SITES.includes(site_id)) {
    res.status(400).json({ error: 'A factory is required for this role' })
    return
  }

  const { data: created, error: createError } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  })
  if (createError || !created?.user) {
    res.status(400).json({ error: createError?.message ?? 'Could not create user' })
    return
  }

  const { error: profileError } = await admin.from('profiles').insert({
    id: created.user.id,
    full_name,
    role,
    site_id: role === 'admin' ? null : site_id,
  })

  if (profileError) {
    await admin.auth.admin.deleteUser(created.user.id)
    res.status(400).json({ error: profileError.message })
    return
  }

  res.status(200).json({ ok: true, id: created.user.id })
}