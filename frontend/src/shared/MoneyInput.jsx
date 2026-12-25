// Input Rupiah dengan pemisah ribuan otomatis. value/onChange memakai string angka mentah ("1250000").
import { groupRp, parseRp } from './money.js'
import { t } from '../i18n/index.js'

export default function MoneyInput({ sLabel, sHint, sValue, onChange, bAllowNegative = false, ...vProps }) {
  function handle(e) {
    let sRaw = parseRp(e.target.value)
    if (!bAllowNegative) sRaw = sRaw.replace('-', '')
    else if (sRaw.lastIndexOf('-') > 0) sRaw = `-${sRaw.replace(/-/g, '')}`
    onChange(sRaw)
  }
  return (
    <label className="block">
      {sLabel && <span className="text-sm font-medium text-body">{sLabel}</span>}
      <div className="relative mt-1">
        <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-sm text-muted">{t('rp')}</span>
        <input
          {...vProps}
          type="text"
          inputMode={bAllowNegative ? 'text' : 'numeric'}
          value={groupRp(sValue ?? '')}
          onChange={handle}
          className="input w-full pl-10 text-right"
        />
      </div>
      {sHint && <span className="mt-1 block text-xs text-muted">{sHint}</span>}
    </label>
  )
}
