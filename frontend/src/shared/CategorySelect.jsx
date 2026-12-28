import { t } from '../i18n/index.js'
import SmartSelect from './SmartSelect.jsx'
// Pilihan kategori: yang paling sering dipakai (90 hari terakhir) di atas, lalu sisanya (A–Z).
// "Choose…" tidak bisa dipilih. Data dari /transactions/options (Frequent = true/false).
export default function CategorySelect({ aCategories, sValue, onChange, sLabel = t('category'), sCls = '' }) {
  const aFreq = aCategories.filter((c) => c.Frequent)
  const aRest = aCategories.filter((c) => !c.Frequent)
  const option = (c) => (
    <option key={c.CategoryId} value={c.CategoryId}>
      {c.Name}
    </option>
  )
  return (
    <label className={`block ${sCls}`}>
      <span className="text-sm font-medium text-body">{sLabel}</span>
      <SmartSelect
        value={sValue}
        onChange={onChange}
        className="mt-1 w-full input"
      >
        <option value="" disabled>
          {t('choose')}
        </option>
        {aFreq.length > 0 ? (
          <>
            <optgroup label={t('oftenUsed')}>{aFreq.map(option)}</optgroup>
            <optgroup label={t('allCategories')}>{aRest.map(option)}</optgroup>
          </>
        ) : (
          aRest.map(option)
        )}
      </SmartSelect>
    </label>
  )
}
