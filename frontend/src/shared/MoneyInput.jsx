// Input Rupiah dengan pemisah ribuan otomatis. value/onChange memakai string angka mentah ("1250000").
import { groupRp, parseRp } from './money.js'

export default function MoneyInput({ sLabel, sHint, sValue, onChange, bAllowNegative = false, ...vProps }) {
  function handle(e) {
    let sRaw = parseRp(e.target.value)
    if (!bAllowNegative) sRaw = sRaw.replace('-', '')
    else if (sRaw.lastIndexOf('-') > 0) sRaw = `-${sRaw.replace(/-/g, '')}`
    onChange(sRaw)
  }
  return (
    <label className="block">
      {sLabel && <span className="text-sm font-medium text-slate-700">{sLabel}</span>}
      <div className="relative mt-1">
        <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-sm text-slate-500">Rp</span>
        <input
          {...vProps}
          type="text"
          inputMode={bAllowNegative ? 'text' : 'numeric'}
          value={groupRp(sValue ?? '')}
          onChange={handle}
          className="w-full rounded-lg border border-slate-300 bg-white py-2.5 pr-3 pl-10 text-right outline-none focus:border-accent focus:ring-2 focus:ring-accent/30 disabled:bg-slate-100"
        />
      </div>
      {sHint && <span className="mt-1 block text-xs text-slate-500">{sHint}</span>}
    </label>
  )
}
