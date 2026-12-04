// Pilihan periode (dari go-live s.d. periode berjalan)
export default function PeriodSelect({ aPeriods, sValue, onChange, sFutureLabel = 'upcoming · view only' }) {
  return (
    <select
      value={sValue || ''}
      onChange={(e) => onChange(e.target.value)}
      className="max-w-full min-w-0 truncate rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
      aria-label="Period"
    >
      {aPeriods.map((v) => (
        <option key={v.Code} value={v.Code}>
          {v.Label}
          {v.IsCurrent ? ' (current)' : ''}
          {v.IsFuture ? ` (${sFutureLabel})` : ''}
          {v.Status && v.Status !== 'OPEN' ? ` · ${v.Status}` : ''}
        </option>
      ))}
    </select>
  )
}
