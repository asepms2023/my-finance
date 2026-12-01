// Input standar (font 16px agar iOS tidak auto-zoom)
export default function FormField({ sLabel, sHint, ...vProps }) {
  return (
    <label className="block">
      <span className="text-sm font-medium text-slate-700">{sLabel}</span>
      <input
        {...vProps}
        className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 outline-none focus:border-accent focus:ring-2 focus:ring-accent/30 disabled:bg-slate-100"
      />
      {sHint && <span className="mt-1 block text-xs text-slate-500">{sHint}</span>}
    </label>
  )
}
