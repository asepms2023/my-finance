// =========================
// KOLOM TABEL "MY TRANSACTIONS" + FILTER ALA EXCEL
// Tiap kolom punya jenis filter:
//   list : centang nilai (seperti AutoFilter Excel); daftar nilai mengikuti filter kolom lain
//   text : "contains" (Note)
//   num  : rentang min–max (In / Out); baris tanpa nilai di kolom itu ikut tersaring
// Satu kolom bisa diurutkan (A→Z / Z→A). Tanpa urutan = urutan asli (tanggal terbaru dulu).
// State filter disimpan di TransactionSection supaya tidak hilang saat pindah List <-> Table.
// =========================
import { fmtDate } from '../../shared/dates.js'
import { bIn, sourceLabel, walletLabel } from './txnFilter.jsx'
import { lazy, t } from '../../i18n/index.js'

const nAmt = (v) => Number(v.Amount)

export const aCOLUMNS = lazy(() => ([
  { sKey: 'date', sLabel: t('date'), sKind: 'list', get: (v) => v.Date, fmt: (s) => fmtDate(s) },
  { sKey: 'cat', sLabel: t('category'), sKind: 'list', get: (v) => v.Category || '-' },
  { sKey: 'src', sLabel: t('source'), sKind: 'list', get: (v) => sourceLabel(v.Source) },
  { sKey: 'wallet', sLabel: t('wallet'), sKind: 'list', get: walletLabel },
  { sKey: 'note', sLabel: t('note'), sKind: 'text', get: (v) => v.Note || '' },
  { sKey: 'in', sLabel: t('in'), sKind: 'num', bRight: true, get: (v) => (bIn(v) ? nAmt(v) : null) },
  { sKey: 'out', sLabel: t('out'), sKind: 'num', bRight: true, get: (v) => (bIn(v) ? null : nAmt(v)) },
]))

export const vEMPTY_TABLE_FILTER = { vCols: {}, vSort: null }

// Apakah filter satu kolom aktif
export function isColActive(vF) {
  if (!vF) return false
  return Boolean(vF.aSel) || Boolean(vF.sText) || vF.sMin !== undefined || vF.sMax !== undefined
}

function passCol(vCol, vF, v) {
  if (!isColActive(vF)) return true
  const x = vCol.get(v)
  if (vCol.sKind === 'list') return vF.aSel.includes(x)
  if (vCol.sKind === 'text') return String(x).toLowerCase().includes(vF.sText.toLowerCase())
  if (x === null) return false
  if (vF.sMin !== undefined && x < Number(vF.sMin)) return false
  if (vF.sMax !== undefined && x > Number(vF.sMax)) return false
  return true
}

// Baris yang lolos semua filter kecuali kolom sExcept (dipakai untuk daftar centang)
export function applyFilters(aItems, vCols, sExcept = null) {
  return aItems.filter((v) => aCOLUMNS.every((c) => c.sKey === sExcept || passCol(c, vCols[c.sKey], v)))
}

export function applySort(aItems, vSort) {
  if (!vSort) return aItems
  const vCol = aCOLUMNS.find((c) => c.sKey === vSort.sKey)
  const nDir = vSort.sDir === 'desc' ? -1 : 1
  return [...aItems].sort((a, b) => {
    const x = vCol.get(a)
    const y = vCol.get(b)
    if (x === null && y === null) return 0
    if (x === null) return 1 // kosong selalu di bawah
    if (y === null) return -1
    return (typeof x === 'number' ? x - y : String(x).localeCompare(String(y))) * nDir
  })
}

// Nilai unik untuk daftar centang: [[nilai, label]]
export function distinctValues(vCol, aRows) {
  const vCount = new Map()
  aRows.forEach((r) => vCount.set(vCol.get(r), (vCount.get(vCol.get(r)) || 0) + 1))
  const aVals = [...vCount.keys()]
  aVals.sort((a, b) => (vCol.sKey === 'date' ? b.localeCompare(a) : String(a).localeCompare(String(b))))
  return aVals.map((x) => [x, vCol.fmt ? vCol.fmt(x) : x, vCount.get(x)]) // [nilai, label, jumlah baris]
}
