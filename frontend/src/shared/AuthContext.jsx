// =========================
// STATUS LOGIN + IDLE TIMEOUT 30 MENIT (BRD 5.3)
// - Peringatan pada menit ke-28 tanpa aktivitas, logout pada menit ke-30
// - Selama pengguna aktif, sesi server diperpanjang (ping /auth/me tiap > 5 menit)
// =========================
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { bioSignIn, clearUnlocked, markUnlocked } from './passkey.js'
import { apiFetch, setApiHooks } from './api.service.js'
import { applyAppearance } from './theme.js'
import { applyNotesMode } from './notes.js'
import { sLANG, setLang, t, useLang } from '../i18n/index.js'
import { clearSticky } from './sticky.js'
import { clearMem } from './swr.js'

const nIDLE_LOGOUT_MS = 30 * 60 * 1000
const nIDLE_WARN_MS = 28 * 60 * 1000
const nKEEPALIVE_MS = 5 * 60 * 1000

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  useLang() // teks peringatan sesi ikut bahasa aktif
  const vNavigate = useNavigate()
  const [vUser, setUserRaw] = useState(undefined) // undefined = sedang dicek, null = belum login
  // setiap data akun masuk: terapkan tema & warna milik pengguna
  const setUser = useCallback((v) => {
    if (v?.Appearance) {
      applyAppearance(v.Appearance)
      applyNotesMode(v.Appearance.Notes)
      if (v.Appearance.Lang && v.Appearance.Lang !== sLANG) setLang(v.Appearance.Lang) // bahasa akun berbeda: muat ulang
    }
    setUserRaw(v)
  }, [])
  const [nWarnSeconds, setWarnSeconds] = useState(0)
  const dLastActivity = useRef(Date.now())
  const dLastApi = useRef(Date.now())
  const bLoggedIn = useRef(false)
  bLoggedIn.current = Boolean(vUser)

  const clearSession = useCallback(
    (sReason) => {
      clearSticky() // status tampilan yang diingat ikut dihapus saat keluar
      clearUnlocked()
      clearMem()
      setUser(null)
      setWarnSeconds(0)
      vNavigate(sReason ? `/login?reason=${sReason}` : '/login', { replace: true })
    },
    [vNavigate, setUser],
  )

  // Hook API: catat request sukses & tangani 401
  useEffect(() => {
    setApiHooks({
      onSuccess: () => {
        dLastApi.current = Date.now()
      },
      onUnauthorized: () => {
        if (bLoggedIn.current) clearSession('expired')
      },
    })
  }, [clearSession])

  // Cek sesi saat aplikasi dibuka
  useEffect(() => {
    apiFetch('/auth/me', { bSkipAuthRedirect: true })
      .then(setUser)
      .catch(() => setUser(null))
  }, [setUser])

  const login = useCallback(async (sIdentity, sPassword, bTrust = false) => {
    const vData = await apiFetch('/auth/login', {
      sMethod: 'POST',
      vBody: { identity: sIdentity, password: sPassword, trustDevice: bTrust },
      bSkipAuthRedirect: true,
    })
    dLastActivity.current = Date.now()
    markUnlocked() // baru saja login: jangan langsung dikunci
    setUser(vData)
    return vData
  }, [setUser])

  // Login PIN (hanya dari perangkat tepercaya)
  const loginPin = useCallback(async (sPin) => {
    const vData = await apiFetch('/auth/pin-login', { sMethod: 'POST', vBody: { pin: sPin }, bSkipAuthRedirect: true })
    dLastActivity.current = Date.now()
    markUnlocked() // baru saja login: jangan langsung dikunci
    setUser(vData)
    return vData
  }, [setUser])

  // Login sidik jari / Face ID / Windows Hello (hanya perangkat tepercaya yang sudah mengaktifkannya)
  const loginBio = useCallback(async () => {
    const vData = await bioSignIn()
    dLastActivity.current = Date.now()
    markUnlocked() // baru saja login: jangan langsung dikunci
    setUser(vData)
    return vData
  }, [setUser])

  const logout = useCallback(
    async (sReason) => {
      try {
        await apiFetch('/auth/logout', { sMethod: 'POST', bSkipAuthRedirect: true })
      } catch {
        /* sesi mungkin sudah habis */
      }
      clearSession(sReason)
    },
    [clearSession],
  )

  const refreshUser = useCallback(async () => {
    const vData = await apiFetch('/auth/me')
    setUser(vData)
    return vData
  }, [setUser])

  // Lacak aktivitas pengguna
  useEffect(() => {
    if (!vUser) return undefined
    const markActive = () => {
      dLastActivity.current = Date.now()
    }
    const aEvents = ['mousedown', 'keydown', 'touchstart', 'scroll', 'mousemove']
    aEvents.forEach((sEvent) => window.addEventListener(sEvent, markActive, { passive: true }))
    return () => aEvents.forEach((sEvent) => window.removeEventListener(sEvent, markActive))
  }, [vUser])

  // Timer idle
  useEffect(() => {
    if (!vUser) return undefined
    const iTimer = setInterval(() => {
      const nNow = Date.now()
      const nIdle = nNow - dLastActivity.current
      if (nIdle >= nIDLE_LOGOUT_MS) {
        logout('idle')
      } else if (nIdle >= nIDLE_WARN_MS) {
        setWarnSeconds(Math.ceil((nIDLE_LOGOUT_MS - nIdle) / 1000))
      } else {
        setWarnSeconds(0)
        // Pengguna aktif tetapi belum ada request > 5 menit: perpanjang sesi server
        if (nNow - dLastApi.current > nKEEPALIVE_MS) {
          dLastApi.current = nNow
          apiFetch('/auth/me').catch(() => {})
        }
      }
    }, 1000)
    return () => clearInterval(iTimer)
  }, [vUser, logout])

  const staySignedIn = () => {
    dLastActivity.current = Date.now()
    setWarnSeconds(0)
    apiFetch('/auth/me').catch(() => {})
  }

  return (
    <AuthContext.Provider value={{ vUser, setUser, login, loginPin, loginBio, logout, refreshUser }}>
      {children}
      {nWarnSeconds > 0 && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-sm rounded-2xl bg-panel p-6 text-center shadow-xl">
            <h3 className="text-lg font-semibold text-heading">{t('areYouStillThere')}</h3>
            <p className="mt-2 text-sm text-muted">
              {t('youWillBeSignedOutIn')} <b className="text-warning">{nWarnSeconds}s</b> {t('dueToInactivity')}
            </p>
            <button
              type="button"
              onClick={staySignedIn}
              className="btn btn-primary mt-4 w-full"
            >
              {t('staySignedIn')}
            </button>
          </div>
        </div>
      )}
    </AuthContext.Provider>
  )
}

// eslint-disable-next-line react/only-export-components
export function useAuth() {
  return useContext(AuthContext)
}
