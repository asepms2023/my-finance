// =========================
// CARA MENAMPILKAN PENJELASAN RUMUS & CATATAN (per akun, Settings › Tampilan)
//   ICON (bawaan) : penjelasan di balik ikon ⓘ / link "Cara membaca" → halaman rapi
//   FULL          : teks lengkap tampil di halaman (seperti dulu)
//   HIDE          : ikon & catatan penjelasan disembunyikan
// Peringatan dan data SELALU tampil; hanya teks penjelasan yang ikut pilihan ini.
// Nilai resmi di server (ikut ke semua perangkat); salinan di browser agar tidak berkedip saat dibuka.
// =========================
import { useEffect, useState } from 'react'

export const aNOTE_MODES = ['ICON', 'FULL', 'HIDE']
const sKEY = 'myf_notes'
const sEVT = 'myf:notes'

function read() {
  try {
    const s = window.localStorage.getItem(sKEY)
    return aNOTE_MODES.includes(s) ? s : 'ICON'
  } catch {
    return 'ICON'
  }
}
let sMode = typeof window !== 'undefined' ? read() : 'ICON'

export const notesMode = () => sMode

export function applyNotesMode(s) {
  const sNew = aNOTE_MODES.includes(s) ? s : 'ICON'
  if (sNew === sMode) return
  sMode = sNew
  try {
    window.localStorage.setItem(sKEY, sNew)
  } catch {
    /* penyimpanan browser tidak tersedia */
  }
  window.dispatchEvent(new CustomEvent(sEVT, { detail: sNew }))
}

export function useNotesMode() {
  const [s, setS] = useState(sMode)
  useEffect(() => {
    const fn = (e) => setS(e.detail)
    window.addEventListener(sEVT, fn)
    return () => window.removeEventListener(sEVT, fn)
  }, [])
  return s
}
