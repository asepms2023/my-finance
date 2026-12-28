// Tanggal hari ini dalam WIB (YYYY-MM-DD) & format tampilan (nama bulan mengikuti bahasa)
import { sLOCALE } from '../i18n/index.js'

export function todayWib() {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' })
}

export function fmtDate(sIso, bWithDay = false) {
  if (!sIso) return '-'
  return new Date(`${sIso}T00:00:00`).toLocaleDateString(sLOCALE, {
    weekday: bWithDay ? 'short' : undefined,
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  })
}

// Kode periode "2026-12" → "Des 2026" (nama bulan mengikuti bahasa)
export function periodLabel(sCode) {
  if (!/^\d{4}-\d{2}$/.test(String(sCode || ''))) return sCode || ''
  return new Date(`${sCode}-01T00:00:00`).toLocaleDateString(sLOCALE, { month: 'short', year: 'numeric' })
}
