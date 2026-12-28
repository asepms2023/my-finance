// =========================
// BAHASA (EN default, ID) - ganti bahasa langsung tanpa memuat ulang halaman
// - Teks ada di i18n/text/<modul>.js (mis. goals.js untuk Savings Goals, common.js untuk yang dipakai bersama).
// - t('key', { nama: nilai }) -> teks bahasa aktif; {nama} diganti nilainya. Kunci yang belum diterjemahkan pakai teks Inggris.
// - setLang('ID') -> semua komponen digambar ulang (App memakai useLang), data & isian form tidak hilang.
// - lazy(() => ...) untuk daftar/objek teks di tingkat file, agar ikut berganti bahasa.
// =========================
import { useSyncExternalStore } from 'react'
// Teks per modul: i18n/text/<modul>.js berisi { kunci: ['English', 'Bahasa Indonesia'] } (satu tempat untuk dua bahasa)
const vMODS = import.meta.glob('./text/*.js', { eager: true, import: 'default' })
const en = {}
const id = {}
for (const vMod of Object.values(vMODS)) {
  for (const [k, [sEn, sId]] of Object.entries(vMod)) {
    en[k] = sEn
    id[k] = sId ?? sEn
  }
}

export const aLANGS = [
  ['EN', 'English'],
  ['ID', 'Bahasa Indonesia'],
]
const sKEY = 'myf_lang'
const vDICT = { EN: en, ID: id }
const aSubs = new Set()

function readLang() {
  try {
    const sSaved = window.localStorage.getItem(sKEY)
    if (sSaved === 'ID' || sSaved === 'EN') return sSaved
    // perangkat baru (belum pernah memilih): ikuti bahasa HP/browser, mis. id-ID -> Bahasa Indonesia
    return /^(id|in)\b/i.test(navigator.language || '') ? 'ID' : 'EN'
  } catch {
    return 'EN'
  }
}

export let sLANG = readLang()
export let sLOCALE = sLANG === 'ID' ? 'id-ID' : 'en-GB' // format tanggal
document.documentElement.lang = sLANG.toLowerCase()

// Akhiran jamak bahasa Inggris ("2 periods"); bahasa Indonesia tidak memakai akhiran jamak
export const pl = (n) => (sLANG === 'EN' && n > 1 ? 's' : '')

export function t(sKey, vArgs) {
  const sText = vDICT[sLANG][sKey] ?? en[sKey] ?? sKey
  if (!vArgs) return sText
  return sText.replace(/\{(\w+)\}/g, (m, k) => (vArgs[k] === undefined || vArgs[k] === null ? '' : String(vArgs[k])))
}

export function setLang(sLang) {
  const sNew = sLang === 'ID' ? 'ID' : 'EN'
  try {
    window.localStorage.setItem(sKEY, sNew)
  } catch {
    /* penyimpanan browser tidak tersedia */
  }
  if (sNew === sLANG) return
  sLANG = sNew
  sLOCALE = sNew === 'ID' ? 'id-ID' : 'en-GB'
  document.documentElement.lang = sNew.toLowerCase()
  aSubs.forEach((fn) => fn())
}

function subscribe(fn) {
  aSubs.add(fn)
  return () => aSubs.delete(fn)
}

// Bahasa aktif sebagai state React: komponen yang memakainya digambar ulang saat bahasa berganti
export function useLang() {
  return useSyncExternalStore(subscribe, () => sLANG)
}

// Daftar / objek berisi teks yang dibuat di tingkat file: isinya dihitung ulang mengikuti bahasa aktif
export function lazy(fnMake) {
  const vCache = { sLang: null, v: null }
  const get = () => {
    if (vCache.sLang !== sLANG) {
      vCache.v = fnMake()
      vCache.sLang = sLANG
    }
    return vCache.v
  }
  const vFirst = get()
  return new Proxy(Array.isArray(vFirst) ? [] : {}, {
    get: (_, k) => {
      const v = get()
      const x = Reflect.get(v, k)
      return typeof x === 'function' && Array.isArray(v) ? x.bind(v) : x
    },
    has: (_, k) => Reflect.has(get(), k),
    ownKeys: () => Reflect.ownKeys(get()),
    getOwnPropertyDescriptor: (_, k) => {
      const d = Reflect.getOwnPropertyDescriptor(get(), k)
      return d && (k === 'length' ? d : { ...d, configurable: true })
    },
  })
}
