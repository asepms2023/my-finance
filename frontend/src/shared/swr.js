// =========================
// DATA TERAKHIR DI MEMORI (tampil langsung, lalu diperbarui di belakang)
// Dipakai halaman yang sering dibuka-tutup (Savings Goals, detail goal, riwayat setoran) supaya tidak menunggu
// server setiap kali. Hanya di memori tab ini; dihapus saat logout / muat ulang halaman.
// =========================
import { apiFetch } from './api.service.js'

const vMem = new Map()

export const peek = (sPath) => vMem.get(sPath) ?? null

// onData dipanggil dengan data terakhir (kalau ada) lalu dengan data terbaru dari server
export function fetchFresh(sPath, onData, onError) {
  return apiFetch(sPath)
    .then((d) => {
      vMem.set(sPath, d)
      onData(d)
      return d
    })
    .catch((e) => onError?.(e))
}

export function clearMem() {
  vMem.clear()
}
