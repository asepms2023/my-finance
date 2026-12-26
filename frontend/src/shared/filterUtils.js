// Fungsi bantu filter daftar (dipakai FilterBar & halaman)
// textMatch: setiap kata harus ada di salah satu nilai (huruf besar/kecil diabaikan); angka dicocokkan persis ("128000" = 128.000)
const norm = (v) => String(v ?? '').toLowerCase()
const digits = (v) => String(v ?? '').replace(/[^\d]/g, '')

export function textMatch(sQuery, aValues) {
  const aWords = norm(sQuery).split(/\s+/).filter(Boolean)
  if (aWords.length === 0) return true
  const aText = aValues.map(norm)
  const aNums = aValues.map(digits).filter(Boolean)
  return aWords.every((w) => {
    const wNum = digits(w)
    return aText.some((t) => t.includes(w)) || (wNum && wNum === w.replace(/[.,]/g, '') && aNums.some((n) => n === wNum))
  })
}

// Pilihan unik dari daftar: [[nilai, label], ...] urut abjad
export function distinctOptions(aItems, fnValue, fnLabel = (v) => v) {
  const vSeen = new Map()
  aItems.forEach((it) => {
    const v = fnValue(it)
    if (v !== null && v !== undefined && v !== '' && !vSeen.has(v)) vSeen.set(v, fnLabel(v))
  })
  return [...vSeen.entries()].sort((a, b) => String(a[1]).localeCompare(String(b[1])))
}

// Filter pilihan ganda: kosong = semua
export const inSel = (aSel, v) => !aSel?.length || aSel.includes(v)

// Pilihan unik + jumlahnya: [[nilai, label, jumlah], ...] urut abjad label
export function countOptions(aItems, fnValue, fnLabel = (v) => v) {
  const vCount = new Map()
  aItems.forEach((it) => {
    const v = fnValue(it)
    if (v === null || v === undefined || v === '') return
    vCount.set(v, (vCount.get(v) || 0) + 1)
  })
  return [...vCount.entries()]
    .map(([v, n]) => [v, fnLabel(v), n])
    .sort((a, b) => String(a[1]).localeCompare(String(b[1])))
}

// Urutkan salinan daftar: vSorters = { kunci: (a, b) => angka }
export const sortWith = (aItems, vSorters, sKey) => (vSorters[sKey] ? [...aItems].sort(vSorters[sKey]) : aItems)
