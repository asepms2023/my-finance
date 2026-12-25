// Format angka untuk grafik: ringkas di sumbu (1,2 jt / 500 rb), lengkap di tooltip
import { formatRp } from '../../shared/money.js'
import { t } from '../../i18n/index.js'

export const vCOLOR = {
  series1: '#257de0', // biru: income / periode ini (slot kategorikal 1, tervalidasi)
  series2: '#f47230', // oranye: expense (slot kategorikal 2, tervalidasi)
  compare: 'var(--c-faint)', // abu: periode lalu (pembanding, bukan seri baru)
  grid: 'var(--c-line)', // warna token CSS: ikut tema terang / gelap
  axis: 'var(--c-muted)',
  cursor: 'var(--c-sunken)', // latar kolom saat disorot
  ref: 'var(--c-body)', // garis batas (cap / debt ceiling)
}

export function short(n) {
  const v = Number(n || 0)
  const a = Math.abs(v)
  const s = v < 0 ? '−' : ''
  if (a >= 1e9) return `${s}${(a / 1e9).toLocaleString('id-ID', { maximumFractionDigits: 1 })} M`
  if (a >= 1e6) return t('sV2Jt', { s: s, v2: (a / 1e6).toLocaleString('id-ID', { maximumFractionDigits: 1 }) })
  if (a >= 1e3) return t('sV2Rb', { s: s, v2: Math.round(a / 1e3).toLocaleString('id-ID') })
  return `${s}${Math.round(a)}`
}

export const rp = (n) => formatRp(n == null ? n : Math.round(Number(n)))

// "Nov 2026 – Dec 2026" -> "Nov 26"
export const shortLabel = (s) => {
  const m = /^(\w{3}) (\d{4})/.exec(s || '')
  return m ? `${m[1]} ${m[2].slice(2)}` : s
}
