// =========================
// INGAT POSISI GULIR PER MENU (sessionStorage, ikut dihapus saat logout lewat clearSticky)
// Pindah menu lalu kembali: halaman dibuka di posisi terakhir, tidak perlu menggulir lagi.
// - Disimpan per alamat (path + query), mis. /settings?s=categories terpisah dari /settings.
// - Tidak dikembalikan bila link membawa tujuan sendiri (?focus=..., #...), karena halaman itu menggulir ke tujuannya.
// - Isi halaman dimuat belakangan: dicoba beberapa kali sampai tingginya cukup (maks. ±3 detik).
// =========================
import { useEffect } from 'react'
import { useLocation } from 'react-router-dom'

const sPFX = 'myf.ui:scroll:'

export function useScrollMemory(refMain) {
  const { pathname, search, hash } = useLocation()
  const sKey = sPFX + pathname + search
  useEffect(() => {
    const el = refMain.current
    if (!el) return undefined
    let nTimer = 0
    const save = () => {
      clearTimeout(nTimer)
      nTimer = setTimeout(() => {
        try {
          window.sessionStorage.setItem(sKey, String(Math.round(el.scrollTop)))
        } catch {
          /* penyimpanan browser tidak tersedia */
        }
      }, 150)
    }
    // kembalikan posisi terakhir halaman ini
    let nTop = 0
    try {
      nTop = Number(window.sessionStorage.getItem(sKey) || 0)
    } catch {
      nTop = 0
    }
    let nTry = 0
    let nRestore = 0
    const bOwnTarget = hash || /[?&]focus=/.test(search)
    const tick = () => {
      if (el.scrollHeight - el.clientHeight >= nTop - 4) return el.scrollTo({ top: nTop })
      if (++nTry < 30) nRestore = setTimeout(tick, 100)
      else el.scrollTo({ top: nTop })
    }
    if (nTop > 0 && !bOwnTarget) nRestore = setTimeout(tick, 30)
    el.addEventListener('scroll', save, { passive: true })
    return () => {
      clearTimeout(nTimer)
      clearTimeout(nRestore)
      el.removeEventListener('scroll', save)
    }
  }, [sKey, hash, search, refMain])
}
