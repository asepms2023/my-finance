// Deteksi & muat ulang saat file JS versi lama (sebelum deploy terbaru) gagal dimuat
const sKEY = 'myf-reloaded-at'

// true bila error berasal dari file JS/CSS versi lama yang sudah tidak ada di server
export function isStaleBuildError(vErr) {
  const s = String(vErr?.message || vErr || '')
  return /dynamically imported module|Importing a module script failed|Failed to fetch|error loading dynamically|MIME type|Unable to preload/i.test(s)
}

// Muat ulang sekali; bila dalam 30 detik terakhir sudah pernah, jangan ulangi (cegah loop)
export function reloadOnce() {
  try {
    const nLast = Number(sessionStorage.getItem(sKEY) || 0)
    if (Date.now() - nLast < 30000) return false
    sessionStorage.setItem(sKEY, String(Date.now()))
  } catch {
    // storage tidak tersedia: tetap muat ulang
  }
  window.location.reload()
  return true
}
