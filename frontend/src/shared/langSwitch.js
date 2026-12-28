// =========================
// GANTI BAHASA = simpan pilihan, lalu MUAT ULANG halaman
// Kenapa dimuat ulang (bukan berganti di tempat): semua teks dijamin ikut berganti, termasuk teks dari server,
// judul kolom tabel, dan data yang tersimpan sementara. Ganti bahasa jarang dilakukan, jadi jeda ±1 detik sepadan.
// - Bagian yang terbuka tetap terbuka (status buka/tutup sudah diingat di sessionStorage).
// - Posisi gulir halaman disimpan lalu dikembalikan setelah halaman dimuat ulang.
// - Form yang sedang terbuka: pemanggil menanyakan konfirmasi dulu (hasOpenForm), karena isiannya akan hilang.
// - Sudah masuk: bahasa disimpan ke akun DULU (ditunggu), supaya setelah dimuat ulang tidak kembali ke bahasa lama.
// =========================
import { sLANG, setLang } from '../i18n/index.js'
import { apiFetch } from './api.service.js'
import { currentAccent, currentTheme } from './theme.js'

const sSCROLL_KEY = 'myf.lang.scroll'

// Ada form di jendela pop-up yang sedang terbuka? (isiannya akan hilang saat dimuat ulang)
export const hasOpenForm = () => Boolean(document.querySelector('[role="dialog"] form, [role="dialog"] input:not([type="search"]), [role="dialog"] textarea'))

export async function changeLang(sNew, bSignedIn) {
  const sLang = sNew === 'ID' ? 'ID' : 'EN'
  if (sLang === sLANG) return
  if (bSignedIn) {
    try {
      await apiFetch('/settings/appearance', { sMethod: 'PUT', vBody: { theme: currentTheme(), accent: currentAccent(), lang: sLang } })
    } catch {
      /* gagal menyimpan ke akun: pilihan tetap berlaku di perangkat ini */
    }
  }
  try {
    const el = document.querySelector('main')
    window.sessionStorage.setItem(sSCROLL_KEY, JSON.stringify({ sPath: location.pathname + location.search, nTop: el ? el.scrollTop : window.scrollY }))
  } catch {
    /* penyimpanan browser tidak tersedia */
  }
  setLang(sLang) // menyimpan pilihan di perangkat
  window.location.reload()
}

// Setelah dimuat ulang karena ganti bahasa: kembalikan posisi gulir (dicoba beberapa kali sampai data halaman tampil)
;(function restoreScroll() {
  if (typeof window === 'undefined') return
  let v = null
  try {
    v = JSON.parse(window.sessionStorage.getItem(sSCROLL_KEY) || 'null')
    window.sessionStorage.removeItem(sSCROLL_KEY)
  } catch {
    return
  }
  if (!v || v.sPath !== location.pathname + location.search || !v.nTop) return
  let n = 0
  const tick = () => {
    const el = document.querySelector('main')
    if (el && el.scrollHeight - el.clientHeight >= v.nTop - 4) return el.scrollTo({ top: v.nTop })
    if (++n < 40) setTimeout(tick, 100) // maks. ±4 detik menunggu isi halaman
    else if (el) el.scrollTo({ top: v.nTop })
  }
  setTimeout(tick, 50)
})()
