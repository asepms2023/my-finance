// =========================
// TOMBOL MASUK SIDIK JARI / FACE ID / WINDOWS HELLO (gaya m-banking)
// - Android & laptop: jendela verifikasi langsung muncul saat layar dibuka (bAuto)
// - iPhone/Safari: wajib satu ketukan tombol (aturan Safari)
// - Batal / gagal: tetap di layar ini; "Gunakan PIN" selalu tersedia
// =========================
import { useEffect, useRef, useState } from 'react'
import Icon from '../../shared/Icon.jsx'
import { Notice } from '../../shared/AuthCard.jsx'
import { useAuth } from '../../shared/AuthContext.jsx'
import { bioCancelled, bioKind, bioNeedsTap } from '../../shared/passkey.js'
import { t } from '../../i18n/index.js'

const vKIND = {
  finger: ['fingerprint', 'bioSignInFinger'],
  face: ['face-id', 'bioSignInFace'],
  windows: ['windows', 'bioSignInWindows'],
}

export default function BioUnlock({ onUsePin, onPassword, onDone, bAuto = true }) {
  const { loginBio } = useAuth()
  const [bBusy, setBusy] = useState(false)
  const [sError, setError] = useState('')
  const bTried = useRef(false)
  const [sIcon, sLabel] = vKIND[bioKind()]

  async function go() {
    if (bBusy) return
    setBusy(true)
    setError('')
    try {
      await loginBio()
      onDone?.()
    } catch (vErr) {
      if (bioCancelled(vErr)) return
      if (vErr.aData?.NeedPassword) return onPassword?.(vErr.message)
      if (vErr.aData?.NoPasskey || vErr.aData?.NeedTrust) return onUsePin?.(vErr.message)
      setError(vErr.message || t('bioFailed'))
    } finally {
      setBusy(false)
    }
  }

  // buka otomatis sekali (kecuali Safari yang mewajibkan ketukan)
  useEffect(() => {
    if (!bAuto || bTried.current || bioNeedsTap()) return
    bTried.current = true
    go()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bAuto])

  return (
    <div>
      <button type="button" onClick={go} disabled={bBusy} className="btn btn-primary h-14 w-full gap-2.5 text-base">
        <Icon sName={sIcon} className="h-6 w-6" />
        {bBusy ? t('pleaseWait') : t(sLabel)}
      </button>
      <button type="button" onClick={() => onUsePin?.('')} className="btn mt-2.5 h-11 w-full">
        {t('usePin')}
      </button>
      {sError && (
        <div className="mt-3">
          <Notice>{sError}</Notice>
        </div>
      )}
    </div>
  )
}
