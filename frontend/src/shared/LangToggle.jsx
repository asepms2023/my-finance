// =========================
// PILIHAN BAHASA EN | ID (gaya Rampio / MyVault): halaman dimuat ulang dalam bahasa baru (lihat langSwitch.js)
// - Ada form pop-up terbuka: konfirmasi dulu karena isiannya akan hilang
// - Sudah masuk: pilihan disimpan ke akun (ikut ke semua perangkat)
// - HP: hanya tombol bahasa lain yang tampil (hemat tempat)
// =========================
import { aLANGS, t, useLang } from '../i18n/index.js'
import { changeLang, hasOpenForm } from './langSwitch.js'
import { useConfirm } from './useConfirm.jsx'

export default function LangToggle({ bSignedIn = false, bBoth = false, className = '' }) {
  const sLang = useLang()
  const [ask, confirmNode] = useConfirm()
  async function pick(k) {
    if (k === sLang) return
    if (hasOpenForm() && !(await ask({ sTitle: t('langSwitchT'), sBody: t('langSwitchB'), sOk: t('langSwitchOk'), bDanger: false }))) return
    changeLang(k, bSignedIn)
  }
  return (
    <div className={`seg seg-lang ${bBoth ? 'seg-both' : ''} ${className}`} role="group" aria-label={t('language')}>
      {aLANGS.map(([k, sName]) => (
        <button key={k} type="button" aria-pressed={sLang === k} title={sName} onClick={() => pick(k)}>
          {k}
        </button>
      ))}
      {confirmNode}
    </div>
  )
}
