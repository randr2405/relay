const zar = new Intl.NumberFormat('en-ZA', {
  style: 'currency',
  currency: 'ZAR',
  maximumFractionDigits: 0,
})

export function money(value) {
  return zar.format(Number(value) || 0)
}

export function pct(value) {
  if (!Number.isFinite(value)) return '0%'
  return `${value.toFixed(1)}%`
}

export function fmtDate(value) {
  if (!value) return '—'
  return new Date(value).toLocaleDateString('en-ZA', { day: '2-digit', month: 'short' })
}

export function fmtDateTime(value) {
  return new Date(value).toLocaleString('en-ZA', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  })
}