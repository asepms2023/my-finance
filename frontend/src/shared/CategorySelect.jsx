// Pilihan kategori: yang paling sering dipakai (90 hari terakhir) di atas, lalu sisanya (A–Z).
// "Choose…" tidak bisa dipilih. Data dari /transactions/options (Frequent = true/false).
export default function CategorySelect({ aCategories, sValue, onChange, sLabel = 'Category', sCls = '' }) {
  const aFreq = aCategories.filter((c) => c.Frequent)
  const aRest = aCategories.filter((c) => !c.Frequent)
  const option = (c) => (
    <option key={c.CategoryId} value={c.CategoryId}>
      {c.Name}
    </option>
  )
  return (
    <label className={`block ${sCls}`}>
      <span className="text-sm font-medium text-slate-700">{sLabel}</span>
      <select
        value={sValue}
        onChange={onChange}
        className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5"
      >
        <option value="" disabled>
          Choose…
        </option>
        {aFreq.length > 0 ? (
          <>
            <optgroup label="Often used">{aFreq.map(option)}</optgroup>
            <optgroup label="All categories">{aRest.map(option)}</optgroup>
          </>
        ) : (
          aRest.map(option)
        )}
      </select>
    </label>
  )
}
