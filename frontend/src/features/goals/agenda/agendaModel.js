// =========================
// LOGIKA BERSAMA PERSIAPAN (Daftar · Timeline · Tabel)
// Tanggal disimpan 'YYYY-MM-DD' (WIB). Semua hitungan hari memakai UTC supaya tidak bergeser zona waktu.
// =========================
import { sLOCALE, t } from '../../../i18n/index.js'
import { inSel, textMatch } from '../../../shared/filterUtils.js'
import { formatRp } from '../../../shared/money.js'

export const toDay = (s) => Math.round(Date.parse(`${s}T00:00:00Z`) / 86400000)
export const fromDay = (n) => new Date(n * 86400000).toISOString().slice(0, 10)
export const monthKey = (s) => s.slice(0, 7)
export function monthName(sKey, bShort = false) {
  return new Date(`${sKey}-01T00:00:00Z`).toLocaleDateString(sLOCALE, { month: bShort ? 'short' : 'long', year: 'numeric', timeZone: 'UTC' })
}
export function dayMonth(s) {
  return new Date(`${s}T00:00:00Z`).toLocaleDateString(sLOCALE, { day: 'numeric', month: 'short', timeZone: 'UTC' })
}
export const hLabel = (n) => (n == null ? '' : n >= 0 ? `H-${n}` : `H+${-n}`)

// status untuk filter & warna: done / late / soon (≤ 7 hari) / open
export function stateOf(a) {
  if (a.Status === 'DONE') return 'done'
  if (a.Late) return 'late'
  if (a.DaysLeft <= 7) return 'soon'
  return 'open'
}
export const vSTATE = {
  done: ['bg-success-soft text-success', 'agDone'],
  late: ['bg-danger-soft text-danger', 'agLate'],
  soon: ['bg-warning-soft text-warning', 'agSoon'],
  open: ['bg-sunken text-muted', 'agOpen'],
}
export const vSTATE_COLOR = { done: '#16a34a', late: '#dc2626', soon: '#f59e0b', open: 'var(--color-accent, #047857)' }

export function stateText(a) {
  const s = stateOf(a)
  if (a.Kind === 'PAY' && s === 'done') return t('payPaid')
  if (a.Kind === 'PAY' && s === 'open') return a.PayStatus === 'Partial' ? t('payPartial') : t('agUnpaid')
  if (s === 'late') return -a.DaysLeft === 1 ? t('agLateOne') : t('agLateN', { n: -a.DaysLeft })
  if (s === 'soon') return a.DaysLeft === 0 ? t('agToday') : a.DaysLeft === 1 ? t('agTomorrow') : t('agInN', { n: a.DaysLeft })
  return t(vSTATE[s][1])
}

export const picKey = (a) => a.Pic || 'none'

// status filter: open = semua yang belum selesai (termasuk terlambat), late, soon (≤ 7 hari), done
const statusOk = (aSel, a) => !aSel.length || aSel.some((k) => (k === 'open' ? a.Status !== 'DONE' : k === stateOf(a)))
export const aSTATUS_OPTS = [['open', 'agOpenAll'], ['late', 'agLate'], ['soon', 'agSoon'], ['done', 'agDone']]

export function filterAgenda(aItems, vF) {
  return aItems.filter(
    (a) =>
      statusOk(vF.aStatus, a) &&
      inSel(vF.aKind || [], a.Kind) &&
      inSel(vF.aPic, picKey(a)) &&
      inSel(vF.aMonth, monthKey(a.Target)) &&
      textMatch(vF.sText, [a.Title, a.Note, a.ItemPath, a.PicName]),
  )
}

// ringkasan 4 kotak
export function summarize(aItems, sToday) {
  const nToday = toDay(sToday)
  const sMonth = monthKey(sToday)
  const aOpen = aItems.filter((a) => a.Status !== 'DONE')
  const aLate = aOpen.filter((a) => a.Late)
  const aNext = aOpen.filter((a) => !a.Late && toDay(a.Target) - nToday <= 7)
  const aMonth = aItems.filter((a) => monthKey(a.Target) === sMonth)
  return {
    nTotal: aItems.length,
    nDone: aItems.length - aOpen.length,
    aLate,
    aNext,
    nMonth: aMonth.length,
    nMonthDone: aMonth.filter((a) => a.Status === 'DONE').length,
  }
}

// n = penanda klik, supaya tautan ke item yang sama tetap berpindah tab & menyorot lagi
export const payLink = (vList, a) => `/savings/${vList.GoalId}?focus=item-${a.ItemId}&n=${Date.now()}`

export function groupByMonth(aItems) {
  const vG = new Map()
  for (const a of aItems) {
    const k = monthKey(a.Target)
    if (!vG.has(k)) vG.set(k, [])
    vG.get(k).push(a)
  }
  return [...vG.entries()]
}

// keterangan kecil di bawah judul: catatan · item · diundur · selesai lebih awal
export function subBits(a) {
  const aOut = []
  if (a.Kind === 'PAY') {
    aOut.push(`${formatRp(a.Amount)} · ${t('termOfN', { n: a.TermNo, total: a.TermCount })}`)
    if (a.Paid > 0 && a.Status !== 'DONE') aOut.push(t('termsPaidSoFar', { amount: formatRp(a.Paid) }))
    return aOut
  }
  if (a.Status === 'DONE' && a.DoneDate) {
    aOut.push(a.DoneDate < a.Target ? t('agDoneEarly', { date: dayMonth(a.DoneDate) }) : t('agDoneOn', { date: dayMonth(a.DoneDate) }))
  }
  if (a.Moves) aOut.push(t('agMovedN', { n: a.Moves }))
  if (a.Note) aOut.push(a.Note)
  return aOut
}
