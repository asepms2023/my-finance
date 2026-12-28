// Pilihan periode (dari go-live s.d. periode berjalan)
// Label satu bulan = bulan AWAL periode (mis. "Nov 2026" = 24 Nov 2026 - 23 Dec 2026).
// Tanggal lengkap: laptop -> hover pada pilihan / ikon i; HP -> ketuk ikon i (bottom sheet).
import { fmtDate } from './dates.js'
import InfoTip from './InfoTip.jsx'
import Icon from './Icon.jsx'
import { t } from '../i18n/index.js'
import { codeLabel } from './codeLabel.js'

export const periodRange = (v) => (v?.Start && v?.End ? `${fmtDate(v.Start)} – ${fmtDate(v.End)}` : '')

export default function PeriodSelect({ aPeriods, sValue, onChange, sFutureLabel = t('upcomingViewOnly') }) {
  const vSel = aPeriods.find((v) => v.Code === sValue)
  const sRange = periodRange(vSel)
  return (
    <span className="inline-flex max-w-full min-w-0 items-center gap-1.5">
      <select
        value={sValue || ''}
        onChange={(e) => onChange(e.target.value)}
        title={sRange || undefined}
        className="max-w-full min-w-0 truncate input input-sm"
        aria-label={t('period')}
      >
        {aPeriods.map((v) => (
          <option key={v.Code} value={v.Code} title={periodRange(v) || undefined}>
            {v.Label}
            {v.IsCurrent ? t('currentSuffix') : ''}
            {v.IsFuture ? ` (${sFutureLabel})` : ''}
            {v.Status && v.Status !== 'OPEN' ? ` · ${codeLabel(v.Status)}` : ''}
          </option>
        ))}
      </select>
      {sRange && (
        <InfoTip sTitle={t('periodLabel', { label: vSel.Label })} aLines={[sRange, t('aPeriodRunsFromOnePayday')]}>
          <span className="cursor-help text-sm text-faint" aria-label={t('periodDatesRange', { range: sRange })}>
            <Icon sName="info" className="h-4 w-4" />
          </span>
        </InfoTip>
      )}
    </span>
  )
}
