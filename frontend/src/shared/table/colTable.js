// =========================
// MESIN SORT + FILTER JUDUL KOLOM (dipakai semua tabel)
// Kolom: { sKey, sLabel, sKind, get(row), fmt?(nilai), bRight?, sSort? }
//   sKind 'list' : centang nilai (seperti AutoFilter Excel); daftar nilai mengikuti filter kolom lain
//   sKind 'text' : "berisi" (langsung saat mengetik)
//   sKind 'num'  : rentang min–max; baris tanpa nilai ikut tersaring
//   sKind null   : hanya bisa diurutkan
//   sSort 'date' : nilai ISO tanggal (urut tanggal, label Terlama/Terbaru)
// State: { vCols: { [sKey]: filter }, vSort: { sKey, sDir: 'asc'|'desc' } | null }
// =========================
import { formatRp } from '../money.js'

export const vEMPTY_COL_FILTER = { vCols: {}, vSort: null }

export function isColActive(vF) {
  if (!vF) return false
  return Boolean(vF.aSel) || Boolean(vF.sText) || vF.sMin !== undefined || vF.sMax !== undefined
}

function passCol(vCol, vF, row) {
  if (!isColActive(vF)) return true
  const x = vCol.get(row)
  if (vCol.sKind === 'list') return vF.aSel.includes(x)
  if (vCol.sKind === 'text') return String(x ?? '').toLowerCase().includes(vF.sText.toLowerCase())
  if (x === null || x === undefined) return false
  if (vF.sMin !== undefined && x < Number(vF.sMin)) return false
  if (vF.sMax !== undefined && x > Number(vF.sMax)) return false
  return true
}

// Baris yang lolos semua filter kecuali kolom sExcept (dipakai untuk daftar centang)
export function applyColFilters(aRows, aCols, vCols, sExcept = null) {
  const aOn = aCols.filter((c) => c.sKey !== sExcept && isColActive(vCols?.[c.sKey]))
  if (!aOn.length) return aRows
  return aRows.filter((r) => aOn.every((c) => passCol(c, vCols[c.sKey], r)))
}

export function applyColSort(aRows, aCols, vSort) {
  const vCol = vSort && aCols.find((c) => c.sKey === vSort.sKey)
  if (!vCol) return aRows
  const nDir = vSort.sDir === 'desc' ? -1 : 1
  return [...aRows].sort((a, b) => {
    const x = vCol.get(a)
    const y = vCol.get(b)
    const bX = x === null || x === undefined || x === ''
    const bY = y === null || y === undefined || y === ''
    if (bX && bY) return 0
    if (bX) return 1 // kosong selalu di bawah
    if (bY) return -1
    return (typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), undefined, { numeric: true })) * nDir
  })
}

// Nilai unik untuk daftar centang: [[nilai, label, jumlah baris]]
export function distinctValues(vCol, aRows) {
  const vCount = new Map()
  aRows.forEach((r) => {
    const x = vCol.get(r)
    vCount.set(x, (vCount.get(x) || 0) + 1)
  })
  const aVals = [...vCount.keys()]
  aVals.sort((a, b) => (vCol.sSort === 'date' ? String(b).localeCompare(String(a)) : String(a ?? '').localeCompare(String(b ?? ''))))
  return aVals.map((x) => [x, vCol.fmt ? vCol.fmt(x) : (x ?? '–'), vCount.get(x)])
}

// Teks chip untuk filter satu kolom
export function chipText(vCol, vF) {
  if (vF.aSel) return vF.aSel.map((x) => (vCol.fmt ? vCol.fmt(x) : x ?? '–')).join(', ')
  if (vF.sText) return `"${vF.sText}"`
  return [vF.sMin && `≥ ${formatRp(vF.sMin)}`, vF.sMax && `≤ ${formatRp(vF.sMax)}`].filter(Boolean).join(' ')
}
