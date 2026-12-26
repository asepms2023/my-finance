// =========================
// STATUS TAMPILAN YANG DIINGAT SELAMA APLIKASI TERBUKA (sessionStorage)
// Kartu terbuka/tertutup, filter, urutan, jumlah baris, tab, periode, isian kalkulator.
// Hilang saat aplikasi / browser ditutup, dan dihapus saat logout. Form pop-up TIDAK ikut diingat.
// useSticky(sKey, init, bForceInit): seperti useState; bForceInit = pakai init (mis. dari link ?period=)
// =========================
import { useCallback, useState } from 'react'
import { useLocation } from 'react-router-dom'

const sPFX = 'myf.ui:'
const resolve = (v) => (typeof v === 'function' ? v() : v)

export function readSticky(sKey, fallback) {
  if (!sKey) return resolve(fallback)
  try {
    const s = window.sessionStorage.getItem(sPFX + sKey)
    if (s != null) return JSON.parse(s)
  } catch {
    /* penyimpanan browser tidak tersedia */
  }
  return resolve(fallback)
}

export function writeSticky(sKey, v) {
  if (!sKey) return
  try {
    window.sessionStorage.setItem(sPFX + sKey, JSON.stringify(v))
  } catch {
    /* penyimpanan browser tidak tersedia: berlaku sampai halaman berpindah */
  }
}

export function useSticky(sKey, init, bForceInit = false) {
  const [v, setV] = useState(() => (bForceInit ? resolve(init) : readSticky(sKey, init)))
  const set = useCallback(
    (x) =>
      setV((o) => {
        const n = typeof x === 'function' ? x(o) : x
        writeSticky(sKey, n)
        return n
      }),
    [sKey],
  )
  return [v, set]
}

// Kunci otomatis untuk komponen bersama (Collapsible, daftar 3 baris): halaman + nama.
// Angka di nama diabaikan (judul seperti "Sisa Rp 120.000" tetap kunci yang sama).
export function useAutoKey(sName = '') {
  const { pathname } = useLocation()
  return `${pathname}|${String(sName).replace(/[\d.,]+/g, '#')}`
}

export function clearSticky() {
  try {
    Object.keys(window.sessionStorage)
      .filter((k) => k.startsWith(sPFX))
      .forEach((k) => window.sessionStorage.removeItem(k))
  } catch {
    /* abaikan */
  }
}
