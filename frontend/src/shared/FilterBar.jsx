// =========================
// FILTER DAFTAR (Income & Expense, Transfers, Installments)
// Kotak cari + beberapa pilihan; filter dijalankan di browser atas data periode yang sudah dimuat.
// textMatch & distinctOptions ada di filterUtils.js
// =========================
const sINPUT = 'rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm'

export default function FilterBar({ sText, onText, aSelects = [], nShown, nTotal, sPlaceholder = 'Search…', children }) {
  const bActive = Boolean(sText) || aSelects.some((s) => s.sValue)
  const clear = () => (onText(''), aSelects.forEach((s) => s.onChange('')))
  return (
    <div className="mt-2 space-y-2 rounded-xl bg-surface p-3">
      <div className="flex flex-wrap gap-2">
        <input
          type="search"
          value={sText}
          onChange={(e) => onText(e.target.value)}
          placeholder={sPlaceholder}
          aria-label="Search"
          className={`${sINPUT} min-w-0 flex-1 basis-44`}
        />
        {aSelects.map((s) => (
          <select
            key={s.sKey}
            value={s.sValue}
            onChange={(e) => s.onChange(e.target.value)}
            aria-label={s.sLabel}
            className={`${sINPUT} ${s.sValue ? 'border-accent text-accent' : 'text-slate-600'}`}
          >
            <option value="">{s.sLabel}: all</option>
            {s.aOptions.map(([v, sLabel]) => (
              <option key={v} value={v}>
                {sLabel}
              </option>
            ))}
          </select>
        ))}
      </div>
      {bActive && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600">
          <span>
            Showing <b>{nShown}</b> of {nTotal}
          </span>
          {children}
          <button type="button" onClick={clear} className="ml-auto font-semibold text-accent hover:underline">
            Clear filters
          </button>
        </div>
      )}
    </div>
  )
}
