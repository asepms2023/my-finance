// =========================
// DATA DASHBOARD GOAL (dihitung dari data yang sudah dimuat: Anggaran, Persiapan, Setoran; tanpa request baru)
// =========================
import { monthName, toDay } from '../agenda/agendaModel.js'

const flat = (aNodes) => aNodes.flatMap((n) => [n, ...flat(n.Children)])

// kartu kesiapan
export function readiness(vData, vAgenda, vSetor) {
  const S = vData.Summary
  const nToday = toDay(vData.Today)
  const nEvent = vData.EventDate ? toDay(vData.EventDate) : null
  const nStart = vData.Created ? toDay(vData.Created) : nToday
  const nTimePct = nEvent != null && nEvent > nStart ? Math.min(100, Math.max(0, ((nToday - nStart) / (nEvent - nStart)) * 100)) : null
  const nTotal = S.Paid + Math.max(0, S.Remaining)
  const aAg = (vAgenda?.Items || []).filter((a) => a.Kind === 'AGENDA')
  return {
    nDaysLeft: nEvent != null ? nEvent - nToday : null,
    nTimePct,
    nPaid: S.Paid,
    nTotal,
    nLeft: Math.max(0, S.Remaining),
    nPaidPct: nTotal > 0 ? (S.Paid / nTotal) * 100 : 0,
    nAgDone: aAg.filter((a) => a.Status === 'DONE').length,
    nAgAll: aAg.length,
    nAgLate: aAg.filter((a) => a.Late).length,
    bAgenda: Boolean(vAgenda),
    vWarn: vSetor?.Warning || null,
    bSetor: Boolean(vSetor),
  }
}

// anggaran per pos: progres bayar, tanda melebihi anggaran
export function posRows(vData) {
  return vData.Items.filter((n) => n.Status !== 'CANCELLED')
    .map((n) => {
      const nNeed = n.Paid + Math.max(0, n.Remaining)
      return {
        id: n.ItemId,
        sName: n.Name,
        nPaid: n.Paid,
        nNeed,
        nBudget: n.Budget,
        nPct: nNeed > 0 ? Math.min(100, (n.Paid / nNeed) * 100) : n.PayStatus === 'Paid' ? 100 : 0,
        nOver: n.Actual != null && n.Actual > n.Budget ? n.Actual - n.Budget : 0,
      }
    })
    .sort((a, b) => b.nNeed - a.nNeed)
}

// arus dana: kumulatif jatuh tempo vs kumulatif dana yang DIRENCANAKAN (sama dengan tab Setoran: kosong = Rp 0),
// plus garis pembanding "bila ikut saran" (periode kosong diisi saran)
export function flowRows(vSetor) {
  if (!vSetor) return []
  let nDue = 0
  let nFund = vSetor.Balance
  let nSug = vSetor.Balance
  const add = (i, n) => (i === 0 ? Math.max(0, n - vSetor.DoneThisPeriod) : n)
  return vSetor.Rows.map((r, i) => {
    nFund += add(i, r.Plan ?? 0)
    nSug += add(i, r.Plan ?? r.Suggest ?? 0)
    nDue += r.Due
    return { X: r.Label, Due: nDue, Fund: nFund, Sug: nSug, Short: Math.max(0, nDue - nFund) }
  })
}

// pembayaran yang sudah terjadi per periode: dari tabungan goal vs uang bulanan
export function payRows(vData) {
  const vSeen = new Set()
  const vBy = {}
  for (const n of flat(vData.Items)) {
    for (const p of n.Payments || []) {
      const k = `${p.Kind}${p.Id}`
      if (vSeen.has(k)) continue
      vSeen.add(k)
      const sP = p.Period || p.Date.slice(0, 7)
      vBy[sP] = vBy[sP] || { Code: sP, Goal: 0, Monthly: 0 }
      vBy[sP][p.FromGoal ? 'Goal' : 'Monthly'] += p.Amount
    }
  }
  return Object.values(vBy)
    .sort((a, b) => a.Code.localeCompare(b.Code))
    .map((r) => ({ ...r, X: monthName(r.Code, true) }))
}

// 30 hari ke depan + yang terlambat: agenda & termin bayar (dari Persiapan; tanpa Hari-H -> dari Jadwal bayar)
export function upcoming(vData, vAgenda) {
  const nToday = toDay(vData.Today)
  let aAll
  if (vAgenda) {
    aAll = vAgenda.Items.filter((a) => a.Status !== 'DONE').map((a) => ({
      sKind: a.Late ? 'late' : a.Kind === 'PAY' ? 'pay' : 'agenda',
      sTitle: a.Title,
      sDate: a.Target,
      nAmount: a.Kind === 'PAY' ? a.Remaining : null,
      a,
    }))
  } else {
    aAll = flat(vData.Items).flatMap((n) =>
      (n.Terms || [])
        .filter((x) => x.Status !== 'Paid' && x.Remaining > 0)
        .map((x) => ({ sKind: x.Late ? 'late' : 'pay', sTitle: `${x.Name} · ${n.Name}`, sDate: x.Due, nAmount: x.Remaining, iItem: n.ItemId })),
    )
  }
  return aAll
    .filter((x) => x.sKind === 'late' || toDay(x.sDate) - nToday <= 30)
    .sort((a, b) => (b.sKind === 'late') - (a.sKind === 'late') || a.sDate.localeCompare(b.sDate))
}
