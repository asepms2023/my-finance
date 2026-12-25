// Tombol bahasa EN / ID. Sudah masuk: pilihan disimpan ke akun (ikut ke semua perangkat). Halaman dimuat ulang.
import { aLANGS, sLANG, t } from '../i18n/index.js'
import { changeLang } from './langSwitch.js'

export default function LangToggle({ bSignedIn = false, className = '' }) {
  const sNext = sLANG === 'EN' ? 'ID' : 'EN'
  const sName = aLANGS.find(([k]) => k === sNext)[1]
  return (
    <button type="button" onClick={() => changeLang(sNext, bSignedIn)} title={`${t('switchLanguage')}: ${sName}`} aria-label={t('switchLanguage')} className={`icon-btn text-xs font-bold ${className}`}>
      {sLANG}
    </button>
  )
}
