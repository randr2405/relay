export default function ModulePage({ title, description }) {
  return (
    <div>
      <h2 className="text-2xl font-semibold">{title}</h2>
      <p className="mt-1 text-slate-400">{description}</p>
    </div>
  )
}