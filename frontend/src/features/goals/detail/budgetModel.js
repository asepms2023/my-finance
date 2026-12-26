// =========================
// LOGIKA BERSAMA TAMPILAN ANGGARAN (Pohon · Kartu · Tabel)
// - Ditanggung: label & kunci filter dari SplitEff
// - Filter: daun dicocokkan (cari, status bayar, ditanggung, pos, jenis); induk ikut tampil kalau ada isi yang cocok
// - Urutkan: per tingkat (pos antar pos, item di dalam kelompoknya)
// - Baris tabel datar: satu baris per item (+ baris "belum dirinci" untuk sisa batas pos)
// =========================
import { inSel, textMatch } from '../../../shared/filterUtils.js'
import { t } from '../../../i18n/index.js'

// "Asep" (100%), "Anti" (100%), "50/50", "70/30" — urutan persen mengikuti urutan orang di goal
export function whoLabel(vData, v) {
  if (vData.Scope !== 'JOINT' || vData.People.length < 2) return null
  const [a, b] = vData.People
  const n = Number(v.SplitEff?.[String(a.UserId)] ?? a.DefaultPct)
  if (n >= 100) return a.Name
  if (n <= 0) return b.Name
  return `${n}/${100 - n}`
}

// kunci filter: 'u<id>' kalau ditanggung satu orang penuh, 'both' kalau dibagi
export function whoKey(vData, v) {
  if (vData.Scope !== 'JOINT' || vData.People.length < 2) return 'both'
  const [a, b] = vData.People
  const n = Number(v.SplitEff?.[String(a.UserId)] ?? a.DefaultPct)
  return n >= 100 ? `u${a.UserId}` : n <= 0 ? `u${b.UserId}` : 'both'
}

export function whoTone(vData, v) {
  const k = whoKey(vData, v)
  if (k === 'both') return 'bg-sunken text-body'
  return k === `u${vData.People[0]?.UserId}` ? 'bg-info-soft text-link' : 'bg-success-soft text-success'
}

export const aSORTS = [
  ['order', 'sortOrder'],
  ['name', 'sortName'],
  ['budget', 'sortBudgetDesc'],
  ['remaining', 'sortRemainingDesc'],
]
const vCMP = {
  name: (a, b) => a.Name.localeCompare(b.Name),
  budget: (a, b) => b.Budget - a.Budget,
  remaining: (a, b) => b.Remaining - a.Remaining,
}

// jenis yang berlaku: milik node, atau milik kelompok terdekat
export function effJenis(v, aAnc) {
  if (v.Jenis) return v.Jenis
  for (let i = aAnc.length - 1; i >= 0; i--) if (aAnc[i].Jenis) return aAnc[i].Jenis
  return ''
}

export function isFiltering(vF) {
  return Boolean(vF.sText || vF.aStatus.length || vF.aWho.length || vF.aPos.length || vF.aJenis.length)
}

// Saring + urutkan pohon. Mengembalikan salinan node (Children ikut tersaring).
export function shapeTree(vData, aNodes, vF, sSort, aAnc = []) {
  const bText = Boolean(vF.sText)
  const leafOk = (v, anc, bSkipText) =>
    statusOk(vF.aStatus, v) &&
    inSel(vF.aWho, whoKey(vData, v)) &&
    inSel(vF.aPos, String((anc[0] || v).ItemId)) &&
    inSel(vF.aJenis, effJenis(v, anc)) &&
    (bSkipText || !bText || textMatch(vF.sText, [v.Name, v.Jenis, v.Note, ...anc.map((x) => x.Name)]))
  const walk = (aList, anc, bSkipText) => {
    const aOut = []
    for (const v of aList) {
      if (v.Children.length) {
        // nama induk cocok dengan pencarian -> seluruh isinya tampil (filter lain tetap berlaku)
        const bSelf = bText && textMatch(vF.sText, [v.Name, v.Jenis])
        const aKids = walk(v.Children, [...anc, v], bSkipText || bSelf)
        if (aKids.length) aOut.push({ ...v, Children: aKids })
      } else if (leafOk(v, anc, bSkipText)) {
        aOut.push(v)
      }
    }
    return vCMP[sSort] ? aOut.sort(vCMP[sSort]) : aOut
  }
  return isFiltering(vF) || sSort !== 'order' ? walk(aNodes, aAnc, false) : aNodes
}

// daun hasil saring, lengkap dengan leluhurnya (untuk Kartu saat mencari, dan Tabel)
export function leaves(aNodes, aAnc = []) {
  return aNodes.flatMap((v) => (v.Children.length ? leaves(v.Children, [...aAnc, v]) : [{ v, aAnc }]))
}

// Baris tabel datar. aShaped = pohon yang sudah disaring; aFull = pohon asli (untuk baris "belum dirinci").
export function tableRows(vData, aShaped, aFull, vF) {
  const aRows = leaves(aShaped).map(({ v, aAnc }) => {
    const vPos = aAnc[0] || v
    const vGrp = [...aAnc].reverse().find((x) => x.Kind === 'GROUP') || (v.Kind === 'GROUP' ? v : null)
    return {
      sKey: `i${v.ItemId}`,
      v,
      sPos: vPos.Name,
      iPos: vPos.ItemId,
      sGroup: vGrp && vGrp !== v ? vGrp.Name : v.Kind === 'GROUP' ? v.Name : '',
      sJenis: effJenis(v, aAnc),
      sItem: v.Kind === 'ITEM' ? v.Name : '',
      sPath: [...aAnc.map((x) => x.Name), v.Name].join(' › '),
      aPosLinks: vPos !== v ? vPos.Links : [],
      aGroupLinks: vGrp && vGrp !== v ? vGrp.Links : [],
      sWho: whoLabel(vData, v),
      Budget: v.Budget,
      Estimate: v.Estimate,
      Actual: v.Actual,
      Diff: v.Diff,
      Paid: v.Paid,
      Remaining: v.Remaining,
      PayStatus: v.PayStatus,
    }
  })
  // sisa batas pos yang belum dirinci: satu baris kuning per induk (hanya saat tidak disaring status/cari)
  if (!vF.sText && !vF.aStatus.length) {
    const walk = (aList, aAnc) =>
      aList.forEach((v) => {
        if (!v.Children.length) return
        const anc = [...aAnc, v]
        const vPos = anc[0]
        if (v.Unallocated > 0 && inSel(vF.aPos, String(vPos.ItemId)) && inSel(vF.aWho, whoKey(vData, v)) && !vF.aJenis.length) {
          const sPath = anc.map((x) => x.Name).join(' › ')
          let iAt = aRows.length
          for (let i = aRows.length - 1; i >= 0; i--) if (aRows[i].sPath.startsWith(`${sPath} ›`)) { iAt = i + 1; break }
          aRows.splice(iAt, 0, {
            sKey: `u${v.ItemId}`,
            v,
            bUnalloc: true,
            sPos: vPos.Name,
            iPos: vPos.ItemId,
            sGroup: v.Kind === 'GROUP' ? v.Name : '',
            sJenis: '',
            sItem: '',
            sPath,
            sWho: whoLabel(vData, v),
            Budget: v.Unallocated,
            Estimate: null,
            Actual: null,
            Diff: null,
            Paid: 0,
            Remaining: v.Unallocated,
            PayStatus: 'None',
          })
        }
        walk(v.Children, anc)
      })
    walk(aFull, [])
  }
  return aRows
}

export const vPAY_LABEL = { None: 'payNone', Partial: 'payPartial', Paid: 'payPaid', NoProof: 'payNoProof', Cancelled: 'payCancelled' }
// 'NoProof' = Lunas tanpa pembayaran tertaut; tetap ikut terpilih di filter 'Lunas'
export const statusKeys = (v) => (v.NoProof ? [v.PayStatus, 'NoProof'] : [v.PayStatus])
export const statusOk = (aSel, v) => !aSel.length || statusKeys(v).some((k) => aSel.includes(k))
export const statusOptions = () => Object.entries(vPAY_LABEL).map(([k, s]) => [k, t(s)])
