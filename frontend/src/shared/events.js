import { useEffect, useRef } from 'react'

// Event antar halaman: data berubah dari luar halaman (mis. tombol ⊕) -> halaman yang terbuka memuat ulang
export const sDATA_CHANGED = 'myf:data-changed'
export const notifyDataChanged = () => window.dispatchEvent(new Event(sDATA_CHANGED))

// Ganti bahasa: data dari server (keterangan, nama) dimuat ulang di tempat tanpa membangun ulang halaman,
// jadi bagian yang terbuka & posisi gulir tetap.
export const sLANG_CHANGED = 'myf:lang-changed'
export const notifyLangChanged = () => window.dispatchEvent(new Event(sLANG_CHANGED))

// Hook: panggil fn saat bahasa diganti
export function useReloadOnLang(fn) {
  const vFn = useRef(fn)
  useEffect(() => {
    vFn.current = fn
  })
  useEffect(() => {
    const h = () => vFn.current?.()
    window.addEventListener(sLANG_CHANGED, h)
    return () => window.removeEventListener(sLANG_CHANGED, h)
  }, [])
}
