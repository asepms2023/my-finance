// =========================
// PILIHAN BAHASA EN | ID (gaya Rampio / MyVault): langsung berganti tanpa memuat ulang
// - Sudah masuk: pilihan disimpan ke akun (ikut ke semua perangkat)
// - HP: hanya tombol bahasa lain yang tampil (hemat tempat)
// =========================
import { aLANGS, t, useLang } from '../i18n/index.js'
import { changeLang } from './langSwitch.js'

export default function LangToggle({ bSignedIn = false, bBoth = false, className = '' }) {
  const sLang = useLang()
  return (
    <div className={`seg seg-lang ${bBoth ? 'seg-both' : ''} ${className}`} role="group" aria-label={t('language')}>
      {aLANGS.map(([k, sName]) => (
        <button key={k} type="button" aria-pressed={sLang === k} title={sName} onClick={() => changeLang(k, bSignedIn)}>
          {k}
        </button>
      ))}
    </div>
  )
}
