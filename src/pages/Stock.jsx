import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../context/AuthContext'
import { SITE_NAMES } from '../lib/modules'
import { fmtDateTime } from '../lib/format'

const inputClass =
  'w-full rounded-xl border border-line bg-canvas px-3 py-2 text-sm text-ink outline-none focus:border-lilac-deep focus:ring-2 focus:ring-lilac/50'

function levelState(item) {
  const qty = Number(item.qty)
  const reorder = Number(item.reorder_level)
  if (qty <= reorder) return 'low'
  if (qty <= reorder * 1.5) return 'watch'
  return 'good'
}

const LEVEL = {
  low: { bar: 'bg-rose-deep', pill: 'bg-rose text-rose-deep', label: 'Reorder now' },
  watch: { bar: 'bg-butter-deep', pill: 'bg-butter text-butter-deep', label: 'Running low' },
  good: { bar: 'bg-mint-deep', pill: 'bg-mint text-mint-deep', label: 'Healthy' },
}

export default function Stock() {
  const { profile } = useAuth()
  const isAdmin = profile.role === 'admin'

  const [site, setSite] = useState(profile.site_id ?? 'all')
  const [items, setItems] = useState([])
  const [moves, setMoves] = useState([])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [moveMsg, setMoveMsg] = useState(null)
  const [itemMsg, setItemMsg] = useState(null)
  const [moveForm, setMoveForm] = useState({ itemId: '', direction: 'in', qty: '', reason: '' })
  const [itemForm, setItemForm] = useState({
    siteId: profile.site_id ?? 'newcastle',
    sku: '',
    name: '',
    qty: '',
    reorder: '',
  })

  const load = useCallback(async () => {
    let itemsQuery = supabase.from('stock_items').select('*').order('name')
    let movesQuery = supabase
      .from('stock_movements')
      .select('id, site_id, change, reason, created_at, stock_items(name, sku)')
      .order('created_at', { ascending: false })
      .limit(10)

    if (site !== 'all') {
      itemsQuery = itemsQuery.eq('site_id', site)
      movesQuery = movesQuery.eq('site_id', site)
    }

    const [itemsRes, movesRes] = await Promise.all([itemsQuery, movesQuery])
    setItems(itemsRes.data ?? [])
    setMoves(movesRes.data ?? [])
    setLoading(false)
  }, [site])

  useEffect(() => {
    load()
    const channel = supabase
      .channel(`stock-${site}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'stock_items' }, () => load())
      .subscribe()
    return () => {
      supabase.removeChannel(channel)
    }
  }, [load, site])

  const lowItems = items.filter((i) => levelState(i) === 'low')
  const totalUnits = items.reduce((sum, i) => sum + Number(i.qty), 0)

  async function handleMove(e) {
    e.preventDefault()
    setMoveMsg(null)
    const item = items.find((i) => i.id === moveForm.itemId)
    const qty = Number(moveForm.qty)
    if (!item || !(qty > 0)) return
    if (moveForm.direction === 'out' && qty > Number(item.qty)) {
      setMoveMsg({ type: 'error', text: `Only ${item.qty} in stock` })
      return
    }
    setBusy(true)
    const { error } = await supabase.from('stock_movements').insert({
      site_id: item.site_id,
      item_id: item.id,
      change: moveForm.direction === 'in' ? qty : -qty,
      reason: moveForm.reason.trim() || null,
      created_by: profile.id,
    })
    setBusy(false)
    if (error) {
      setMoveMsg({ type: 'error', text: error.message })
      return
    }
    setMoveMsg({ type: 'ok', text: `${item.name} updated` })
    setMoveForm((f) => ({ ...f, qty: '', reason: '' }))
    load()
  }

  async function handleAddItem(e) {
    e.preventDefault()
    setBusy(true)
    setItemMsg(null)
    const { error } = await supabase.from('stock_items').insert({
      site_id: itemForm.siteId,
      sku: itemForm.sku.trim(),
      name: itemForm.name.trim(),
      qty: Number(itemForm.qty || 0),
      reorder_level: Number(itemForm.reorder || 0),
    })
    setBusy(false)
    if (error) {
      setItemMsg({ type: 'error', text: error.message })
      return
    }
    setItemMsg({ type: 'ok', text: `${itemForm.name} added` })
    setItemForm((f) => ({ ...f, sku: '', name: '', qty: '', reorder: '' }))
    load()
  }

  if (loading) {
    return <div className="py-16 text-center text-ink-soft">Loading stock…</div>
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h2 className="text-2xl font-semibold text-ink">Stock</h2>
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

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-3">
        <div className="rounded-3xl border border-line bg-surface p-5 shadow-lg shadow-lilac/20">
          <div className="text-sm text-ink-soft">Stock lines</div>
          <div className="mt-1 text-3xl font-semibold text-lilac-deep">{items.length}</div>
        </div>
        <div className="rounded-3xl border border-line bg-surface p-5 shadow-lg shadow-sky/30">
          <div className="text-sm text-ink-soft">Total units</div>
          <div className="mt-1 text-3xl font-semibold text-sky-deep">{totalUnits}</div>
        </div>
        <div className="col-span-2 rounded-3xl border border-line bg-surface p-5 shadow-lg shadow-rose/40 lg:col-span-1">
          <div className="text-sm text-ink-soft">Need reordering</div>
          <div className="mt-1 text-3xl font-semibold text-rose-deep">{lowItems.length}</div>
        </div>
      </div>

      <div className="rounded-3xl border border-line bg-surface p-6 shadow-lg shadow-lilac/20">
        <h3 className="mb-4 text-lg font-semibold text-ink">Stock levels</h3>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead>
              <tr className="border-b border-line text-ink-soft">
                <th className="py-2 pr-3 font-medium">Item</th>
                <th className="py-2 pr-3 font-medium">SKU</th>
                <th className="py-2 pr-3 text-right font-medium">On hand</th>
                <th className="py-2 pr-3 text-right font-medium">Reorder at</th>
                <th className="py-2 pr-3 font-medium">Level</th>
                <th className="py-2 font-medium">Status</th>
              </tr>
            </thead>
            <tbody>
              {items.map((i) => {
                const state = levelState(i)
                const l = LEVEL[state]
                const reorder = Number(i.reorder_level)
                const pctFull = reorder > 0 ? Math.min(100, (Number(i.qty) / (reorder * 2)) * 100) : 100
                return (
                  <tr key={i.id} className="border-b border-line/60 last:border-0">
                    <td className="py-3 pr-3">
                      <div className="font-medium text-ink">{i.name}</div>
                      {site === 'all' && (
                        <div className="text-xs text-ink-soft">{SITE_NAMES[i.site_id] ?? i.site_id}</div>
                      )}
                    </td>
                    <td className="py-3 pr-3 text-ink-soft">{i.sku}</td>
                    <td className="py-3 pr-3 text-right font-semibold text-ink">{Number(i.qty)}</td>
                    <td className="py-3 pr-3 text-right text-ink-soft">{reorder}</td>
                    <td className="py-3 pr-3">
                      <div className="h-2 w-32 overflow-hidden rounded-full bg-canvas">
                        <div className={`h-full rounded-full ${l.bar}`} style={{ width: `${pctFull}%` }} />
                      </div>
                    </td>
                    <td className="py-3">
                      <span className={`rounded-full px-2.5 py-0.5 text-xs ${l.pill}`}>{l.label}</span>
                    </td>
                  </tr>
                )
              })}
              {items.length === 0 && (
                <tr>
                  <td colSpan="6" className="py-8 text-center text-ink-soft">
                    No stock items yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <form
          onSubmit={handleMove}
          className="space-y-4 rounded-3xl border border-line bg-surface p-6 shadow-lg shadow-mint/30"
        >
          <h3 className="text-lg font-semibold text-ink">Stock in / out</h3>
          <div>
            <label className="mb-1 block text-sm text-ink-soft">Item</label>
            <select
              required
              value={moveForm.itemId}
              onChange={(e) => setMoveForm({ ...moveForm, itemId: e.target.value })}
              className={inputClass}
            >
              <option value="">Select item</option>
              {items.map((i) => (
                <option key={i.id} value={i.id}>
                  {i.name}
                  {site === 'all' ? ` · ${SITE_NAMES[i.site_id] ?? i.site_id}` : ''}
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="mb-1 block text-sm text-ink-soft">Direction</label>
              <select
                value={moveForm.direction}
                onChange={(e) => setMoveForm({ ...moveForm, direction: e.target.value })}
                className={inputClass}
              >
                <option value="in">Stock in</option>
                <option value="out">Stock out</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-sm text-ink-soft">Quantity</label>
              <input
                type="number"
                min="0.01"
                step="any"
                required
                value={moveForm.qty}
                onChange={(e) => setMoveForm({ ...moveForm, qty: e.target.value })}
                className={inputClass}
              />
            </div>
          </div>
          <div>
            <label className="mb-1 block text-sm text-ink-soft">Reason</label>
            <input
              value={moveForm.reason}
              onChange={(e) => setMoveForm({ ...moveForm, reason: e.target.value })}
              className={inputClass}
            />
          </div>
          {moveMsg && (
            <p
              className={`rounded-xl px-3 py-2 text-sm ${
                moveMsg.type === 'ok' ? 'bg-mint/60 text-mint-deep' : 'bg-rose/50 text-rose-deep'
              }`}
            >
              {moveMsg.text}
            </p>
          )}
          <button
            type="submit"
            disabled={busy}
            className="w-full rounded-xl bg-lilac-deep px-4 py-2.5 text-sm font-medium text-white transition hover:bg-lilac-deep/90 disabled:opacity-60"
          >
            Record movement
          </button>
        </form>

        <div className="rounded-3xl border border-line bg-surface p-6 shadow-lg shadow-peach/30">
          <h3 className="mb-4 text-lg font-semibold text-ink">Recent movements</h3>
          <div className="space-y-3">
            {moves.map((m) => (
              <div
                key={m.id}
                className={`flex items-center justify-between rounded-2xl px-4 py-3 ${
                  Number(m.change) >= 0 ? 'bg-mint/30' : 'bg-peach/30'
                }`}
              >
                <div>
                  <div className="font-medium text-ink">{m.stock_items?.name}</div>
                  <div className="text-xs text-ink-soft">
                    {fmtDateTime(m.created_at)}
                    {m.reason ? ` · ${m.reason}` : ''}
                  </div>
                </div>
                <div
                  className={`text-sm font-semibold ${
                    Number(m.change) >= 0 ? 'text-mint-deep' : 'text-peach-deep'
                  }`}
                >
                  {Number(m.change) >= 0 ? '+' : ''}
                  {Number(m.change)}
                </div>
              </div>
            ))}
            {moves.length === 0 && <p className="text-sm text-ink-soft">No movements yet.</p>}
          </div>
        </div>
      </div>

      <form
        onSubmit={handleAddItem}
        className="rounded-3xl border border-line bg-surface p-6 shadow-lg shadow-lilac/20"
      >
        <h3 className="mb-4 text-lg font-semibold text-ink">Add stock item</h3>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          {isAdmin && (
            <div>
              <label className="mb-1 block text-sm text-ink-soft">Factory</label>
              <select
                value={itemForm.siteId}
                onChange={(e) => setItemForm({ ...itemForm, siteId: e.target.value })}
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
            <label className="mb-1 block text-sm text-ink-soft">SKU</label>
            <input
              required
              value={itemForm.sku}
              onChange={(e) => setItemForm({ ...itemForm, sku: e.target.value })}
              className={inputClass}
            />
          </div>
          <div>
            <label className="mb-1 block text-sm text-ink-soft">Name</label>
            <input
              required
              value={itemForm.name}
              onChange={(e) => setItemForm({ ...itemForm, name: e.target.value })}
              className={inputClass}
            />
          </div>
          <div>
            <label className="mb-1 block text-sm text-ink-soft">Opening qty</label>
            <input
              type="number"
              min="0"
              step="any"
              value={itemForm.qty}
              onChange={(e) => setItemForm({ ...itemForm, qty: e.target.value })}
              className={inputClass}
            />
          </div>
          <div>
            <label className="mb-1 block text-sm text-ink-soft">Reorder level</label>
            <input
              type="number"
              min="0"
              step="any"
              value={itemForm.reorder}
              onChange={(e) => setItemForm({ ...itemForm, reorder: e.target.value })}
              className={inputClass}
            />
          </div>
        </div>
        {itemMsg && (
          <p
            className={`mt-4 rounded-xl px-3 py-2 text-sm ${
              itemMsg.type === 'ok' ? 'bg-mint/60 text-mint-deep' : 'bg-rose/50 text-rose-deep'
            }`}
          >
            {itemMsg.text}
          </p>
        )}
        <button
          type="submit"
          disabled={busy}
          className="mt-4 rounded-xl bg-lilac-deep px-6 py-2.5 text-sm font-medium text-white transition hover:bg-lilac-deep/90 disabled:opacity-60"
        >
          Add item
        </button>
      </form>
    </div>
  )
}