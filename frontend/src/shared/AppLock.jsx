// =========================
// KUNCI APLIKASI (gaya m-banking)
// Saat aplikasi dibuka lagi, atau kembali dari latar belakang melebihi waktu "Kunci otomatis",
// tampil layar kunci: sidik jari / Face ID (bila aktif) atau PIN. Isi halaman di belakangnya tidak hilang.
// Hanya berlaku di perangkat tepercaya yang punya PIN (tanpa PIN tidak ada cara membuka selain password).
// =========================
import { useCallback, useEffect, useState } from 'react'
import { apiFetch } from './api.service.js'
import { useAuth } from './AuthContext.jsx'
import { getAutoLock, isUnlocked, markUnlocked, clearUnlocked } from './passkey.js'
import { PinLogin } from '../features/auth/LoginPage.jsx'

const sHIDDEN_AT = 'myf.lock:hidden'

export default function AppLock() {
  const { logout } = useAuth()
  const [vPin, setPin] = useState(null) // terisi = sedang terkunci

  const lockIfAllowed = useCallback(() => {
    if (getAutoLock() === 'off') return
    apiFetch('/auth/pin-status', { bSkipAuthRedirect: true })
      .then((v) => v?.Available && setPin(v))
      .catch(() => {})
  }, [])

  // dibuka pertama kali di sesi baru (aplikasi ditutup lalu dibuka lagi)
  useEffect(() => {
    if (!isUnlocked()) lockIfAllowed()
  }, [lockIfAllowed])

  // kembali dari latar belakang
  useEffect(() => {
    function onVis() {
      if (document.visibilityState === 'hidden') {
        sessionStorage.setItem(sHIDDEN_AT, String(Date.now()))
        return
      }
      const sSet = getAutoLock()
      const nAt = Number(sessionStorage.getItem(sHIDDEN_AT) || 0)
      if (sSet === 'off' || !nAt) return
      if (Date.now() - nAt >= Number(sSet) * 60000) {
        clearUnlocked()
        lockIfAllowed()
      }
    }
    document.addEventListener('visibilitychange', onVis)
    return () => document.removeEventListener('visibilitychange', onVis)
  }, [lockIfAllowed])

  if (!vPin) return null
  return (
    <div className="fixed inset-0 z-[200] overflow-y-auto bg-page" role="dialog" aria-modal="true">
      <PinLogin
        vPin={vPin}
        onDone={() => {
          markUnlocked()
          setPin(null)
        }}
        onPassword={() => logout()}
        onOtherAccount={() => logout()}
      />
    </div>
  )
}
