// =========================
// MODE DEMO: unduhan, pengaturan akun & email dimatikan. Server juga menolaknya (403),
// jadi ini hanya supaya tombolnya tidak muncul / diganti penjelasan.
// =========================
import { useEffect, useState } from 'react'
import { apiFetch } from './api.service.js'
import { useAuth } from './AuthContext.jsx'

export function useDemo() {
  return Boolean(useAuth()?.vUser?.Demo)
}

// Sebelum login (halaman login): { Demo, Accounts } dari server; null = belum tahu
export function useDemoInfo() {
  const [vInfo, setInfo] = useState(null)
  useEffect(() => {
    apiFetch('/auth/demo', { bSkipAuthRedirect: true })
      .then(setInfo)
      .catch(() => setInfo({ Demo: false, Accounts: [] }))
  }, [])
  return vInfo
}
