// =========================
// KEAMANAN - KUNCI APLIKASI (gaya m-banking)
// - Masuk dengan sidik jari / Face ID / Windows Hello: per perangkat, hanya tampil bila perangkat mendukung.
//   Mengaktifkan wajib PIN (perangkat harus tepercaya + PIN sudah dibuat).
// - Kunci otomatis: minta sidik jari / PIN saat aplikasi dibuka lagi (per perangkat).
// Dipisah dari SecurityCard.jsx (< 350 baris per file)
// =========================
import { useEffect, useState } from 'react'
import { apiFetch } from '../../shared/api.service.js'
import { Notice } from '../../shared/AuthCard.jsx'
import Sheet from '../../shared/Sheet.jsx'
import { useToast } from '../../shared/Toast.jsx'
import { aLOCK_CHOICES, bioAvailable, bioCancelled, bioRegister, getAutoLock, setAutoLock } from '../../shared/passkey.js'
import { t } from '../../i18n/index.js'
import PinPad from '../auth/PinPad.jsx'

const vLOCK_LABEL = { off: 'autoLockOff', 0: 'autoLockNow', 1: 'autoLock1', 5: 'autoLock5', 15: 'autoLock15', 60: 'autoLock60' }

export default function BiometricSection({ vData, onChanged }) {
  const toast = useToast()
  const [bAvail, setAvail] = useState(null)
  const [sLock, setLock] = useState(getAutoLock)
  const [bSheet, setSheet] = useState(false)
  const [bBusy, setBusy] = useState(false)
  useEffect(() => {
    bioAvailable().then(setAvail)
  }, [])

  const vThis = vData.Devices.find((d) => d.IsThis)
  const bReady = Boolean(vThis && vData.HasPin) // perangkat tepercaya + PIN
  const bOn = Boolean(vThis?.HasPasskey)

  async function turnOff() {
    setBusy(true)
    try {
      await apiFetch('/auth/passkey/remove', { sMethod: 'POST' })
      toast.success(t('bioOffMsg'))
      onChanged()
    } catch (e) {
      toast.error(e.message)
    } finally {
      setBusy(false)
    }
  }

  function changeLock(s) {
    setAutoLock(s)
    setLock(s)
    toast.success(t('autoLockSaved'))
  }

  return (
    <div>
      <p className="font-semibold text-heading">{t('appLock')}</p>
      <p className="mt-0.5 text-sm text-muted">{t('appLockSub')}</p>

      <div className="mt-3 divide-y divide-line rounded-xl border border-line">
        {bAvail && (
          <div className="flex items-start justify-between gap-3 p-3">
            <div>
              <p className="text-sm font-semibold text-ink">{t('bioSignIn')}</p>
              <p className="mt-0.5 text-xs text-muted">{bReady ? t('bioSignInSub') : t('bioNeedPin')}</p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={bOn}
              aria-label={t('bioSignIn')}
              disabled={!bReady || bBusy}
              onClick={() => (bOn ? turnOff() : setSheet(true))}
              className={`relative h-6 w-11 shrink-0 cursor-pointer rounded-full transition disabled:cursor-not-allowed disabled:opacity-50 ${bOn ? 'bg-accent' : 'bg-line-strong'}`}
            >
              <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${bOn ? 'left-[22px]' : 'left-0.5'}`} />
            </button>
          </div>
        )}
        <div className="flex flex-wrap items-start justify-between gap-3 p-3">
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-ink">{t('autoLock')}</p>
            <p className="mt-0.5 text-xs text-muted">{bReady ? t('autoLockSub') : t('autoLockNeedPin')}</p>
          </div>
          <select value={bReady ? sLock : 'off'} disabled={!bReady} onChange={(e) => changeLock(e.target.value)} className="input h-9 w-auto text-sm" aria-label={t('autoLock')}>
            {aLOCK_CHOICES.map((s) => (
              <option key={s} value={s}>
                {t(vLOCK_LABEL[s])}
              </option>
            ))}
          </select>
        </div>
      </div>
      {bAvail && <p className="mt-2 text-xs text-muted">{t('bioWarnShared')}</p>}

      {bSheet && (
        <BioSheet
          onClose={() => setSheet(false)}
          onDone={() => {
            setSheet(false)
            setLock(getAutoLock())
            toast.success(t('bioOnMsg'))
            onChanged()
          }}
        />
      )}
    </div>
  )
}

// ===== Sheet: konfirmasi PIN lalu jendela sidik jari dari perangkat =====
function BioSheet({ onClose, onDone }) {
  const [sError, setError] = useState('')
  const [bBusy, setBusy] = useState(false)
  const [nReset, setReset] = useState(0)

  async function onComplete(sPin) {
    setBusy(true)
    setError('')
    try {
      await bioRegister(sPin)
      onDone()
    } catch (e) {
      setError(bioCancelled(e) ? t('bioCancelled') : e.message)
      setReset((n) => n + 1)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Sheet sTitle={t('bioTurnOnTitle')} onClose={onClose} bStatic>
      <p className="text-sm text-muted">{t('bioTurnOnHint')}</p>
      <div className="mt-5">
        <PinPad onComplete={onComplete} bBusy={bBusy} nResetKey={nReset} />
      </div>
      <div className="mt-4">
        <Notice>{sError}</Notice>
      </div>
      <button type="button" onClick={onClose} className="btn mt-4 h-11 w-full">
        {t('cancel')}
      </button>
    </Sheet>
  )
}
