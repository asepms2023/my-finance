// =========================
// BAHASA (EN default, ID)
// - t('key', { nama: nilai }) -> teks sesuai bahasa aktif; {nama} di teks diganti nilainya
// - Kunci yang belum diterjemahkan memakai teks bahasa Inggris
// - Ganti bahasa = simpan pilihan lalu muat ulang halaman (semua teks, termasuk yang dibuat saat file dimuat, ikut berganti)
// =========================
import en from './en.js'
import id from './id.js'

export const aLANGS = [
  ['EN', 'English'],
  ['ID', 'Bahasa Indonesia'],
]
const sKEY = 'myf_lang'
const vDICT = { EN: en, ID: id }

function readLang() {
  try {
    const s = window.localStorage.getItem(sKEY)
    return s === 'ID' ? 'ID' : 'EN'
  } catch {
    return 'EN'
  }
}

export const sLANG = readLang()
document.documentElement.lang = sLANG === 'ID' ? 'id' : 'en'
export const sLOCALE = sLANG === 'ID' ? 'id-ID' : 'en-GB' // format tanggal

export function t(sKey, vArgs) {
  const sText = vDICT[sLANG][sKey] ?? en[sKey] ?? sKey
  if (!vArgs) return sText
  return sText.replace(/\{(\w+)\}/g, (m, k) => (vArgs[k] === undefined || vArgs[k] === null ? '' : String(vArgs[k])))
}

// Simpan pilihan bahasa di perangkat ini; bReload = muat ulang agar semua teks berganti
export function setLang(sLang, bReload = true) {
  const sNew = sLang === 'ID' ? 'ID' : 'EN'
  try {
    window.localStorage.setItem(sKEY, sNew)
  } catch {
    /* penyimpanan browser tidak tersedia */
  }
  if (bReload && sNew !== sLANG) window.location.reload()
}
