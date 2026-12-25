// Pilihan periode (dari go-live s.d. periode berjalan)
// Label satu bulan = bulan AWAL periode (mis. "Nov 2026" = 24 Nov 2026 - 23 Dec 2026).
// Tanggal lengkap: laptop -> hover pada pilihan / ikon i; HP -> ketuk ikon i (bottom sheet).
import { fmtDate } from './dates.js'
import InfoTip from './InfoTip.jsx'

export const periodRange = (v) => (v?.Start && v?.End ? `${fmtDate(v.Start)} – ${fmtDate(v.End)}` : '')

export default function PeriodSelect({ aPeriods, sValue, onChange, sFutureLabel = 'upcoming · view only' }) {
  const vSel = aPeriods.find((v) => v.Code === sValue)
  const sRange = periodRange(vSel)
  return (
    <span className="inline-flex max-w-full min-w-0 items-center gap-1.5">
      <select
        value={sValue || ''}
        onChange={(e) => onChange(e.target.value)}
        title={sRange || undefined}
        className="max-w-full min-w-0 truncate rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
        aria-label="Period"
      >
        {aPeriods.map((v) => (
          <option key={v.Code} value={v.Code} title={periodRange(v) || undefined}>
            {v.Label}
            {v.IsCurrent ? ' (current)' : ''}
            {v.IsFuture ? ` (${sFutureLabel})` : ''}
            {v.Status && v.Status !== 'OPEN' ? ` · ${v.Status}` : ''}
          </option>
        ))}
      </select>
      {sRange && (
        <InfoTip sTitle={`Period ${vSel.Label}`} aLines={[sRange, 'A period runs from one payday to the day before the next.']}>
          <span className="cursor-help text-sm text-slate-400" aria-label={`Period dates: ${sRange}`}>
            ⓘ
          </span>
        </InfoTip>
      )}
    </span>
  )
}
