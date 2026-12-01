export default function ModulePage({ title, description }) {
  return (
    <div className="rounded-3xl border border-line bg-surface p-8 shadow-lg shadow-lilac/20">
      <h2 className="text-2xl font-semibold text-ink">{title}</h2>
      <p className="mt-1 text-ink-soft">{description}</p>
    </div>
  )
}