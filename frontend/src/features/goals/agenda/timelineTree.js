// =========================
// HIERARKI TIMELINE PERSIAPAN
// Agenda dikelompokkan menurut item yang ditautkan (ItemPath "Pos › Kelompok › Item").
// - summary: hanya tingkat Pos
// - detail : cabang lengkap Pos › Kelompok › Item, agenda di bawah item-nya
// Agenda tanpa item masuk kelompok "Umum" (paling bawah). Urutan kelompok: tanggal paling awal di dalamnya.
// =========================
import { toDay } from './agendaModel.js'

export const sUMUM = '__umum__'

function newNode(sKey, sName, nLevel) {
  return { sKey, sName, nLevel, vKids: new Map(), aRows: [], nMin: Infinity, nMax: -Infinity, nDone: 0, nAll: 0, aPic: new Set() }
}

function touch(n, a) {
  const nT = toDay(a.Target)
  n.nMin = Math.min(n.nMin, a.Start ? toDay(a.Start) : nT)
  n.nMax = Math.max(n.nMax, nT)
  n.nAll += 1
  if (a.Status === 'DONE') n.nDone += 1
  if (a.PicName) n.aPic.add(a.PicName)
}

export function buildTree(aItems, sMode) {
  const vRoot = newNode('', '', -1)
  for (const a of aItems) {
    const aPath = a.ItemPath ? a.ItemPath.split(' › ') : [sUMUM]
    const aUse = sMode === 'detail' ? aPath : aPath.slice(0, 1)
    let n = vRoot
    aUse.forEach((s, i) => {
      const sKey = aUse.slice(0, i + 1).join(' › ')
      if (!n.vKids.has(sKey)) n.vKids.set(sKey, newNode(sKey, s, i))
      n = n.vKids.get(sKey)
      touch(n, a)
    })
    n.aRows.push(a)
  }
  return vRoot
}

const sortKids = (n) =>
  [...n.vKids.values()].sort((x, y) => (x.sName === sUMUM) - (y.sName === sUMUM) || x.nMin - y.nMin || x.sName.localeCompare(y.sName))
const sortRows = (a) => [...a].sort((x, y) => toDay(x.Target) - toDay(y.Target) || String(x.Title).localeCompare(String(y.Title)))

// baris yang tampil: { kind: 'group', n } atau { kind: 'agenda', a, nLevel }
export function flatten(vRoot, vClosed) {
  const aOut = []
  const walk = (n) => {
    for (const k of sortKids(n)) {
      aOut.push({ kind: 'group', n: k })
      if (vClosed[k.sKey]) continue
      walk(k)
      for (const a of sortRows(k.aRows)) aOut.push({ kind: 'agenda', a, nLevel: k.nLevel + 1 })
    }
  }
  walk(vRoot)
  return aOut
}

export function allKeys(vRoot) {
  const a = []
  const walk = (n) => n.vKids.forEach((k) => (a.push(k.sKey), walk(k)))
  walk(vRoot)
  return a
}
