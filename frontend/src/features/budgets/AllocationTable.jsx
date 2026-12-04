// Rencana vs realisasi periode ini: uang yang bisa dipakai dibagi ke Cicilan, Goals, dan Belanja
import { Link } from 'react-router-dom'
import { formatRp } from '../../shared/money.js'

// Laptop: satu baris per pos (nama | Plan | Done | Left | aksi).
// HP: nama + aksi di baris pertama, lalu Plan / Done / Left sejajar di bawah satu header kolom (tidak ambigu).
function Row({ sLabel, sSub, nPlan, nDone, nLeft, sLeftCls, vAction, bTotal }) {
  const sBase = bTotal ? 'border-t-2 border-slate-200 pt-2 font-semibold text-primary' : 'border-t border-slate-100 pt-2'
  const vBtn = vAction && (
    <Link to={vAction.sPath} className="rounded-lg border border-accent px-2 py-1 text-xs font-normal text-accent hover:bg-blue-50">
      {vAction.sLabel}
    </Link>
  )
  return (
    <div className={`pb-2 sm:grid sm:grid-cols-[1.4fr_1fr_1fr_1fr_5.5rem] sm:items-center sm:gap-x-3 ${sBase}`}>
      <div className="flex min-w-0 items-start justify-between gap-2">
        <div className="min-w-0">
          <span className="text-sm">{sLabel}</span>
          {sSub && <span className="block text-xs font-normal text-slate-500">{sSub}</span>}
        </div>
        <span className="sm:hidden">{vBtn}</span>
      </div>
      <div className="mt-1 grid grid-cols-3 gap-x-2 text-right text-sm tabular-nums sm:contents">
        <span>{formatRp(nPlan)}</span>
        <span className="text-slate-600">{formatRp(nDone)}</span>
        <span className={sLeftCls || ''}>{formatRp(nLeft)}</span>
      </div>
      <span className="hidden text-right sm:block">{vBtn}</span>
    </div>
  )
}

export default function AllocationTable({ vData }) {
  const c = vData.Cap
  const bMine = vData.Owner === 'me'
  const nAvail = c.IncomeBasis + c.PartnerBasis
  // target tabungan dibandingkan dengan SETORAN saja; pemakaian tabungan sesuai rencana ditampilkan terpisah
  const nSaveLeft = Math.max(0, c.SaveTarget - c.Deposited)
  const nSpendDone = c.RoutineExpense
  const sDaily = c.OverBy > 0 ? 'over the cap: Rp 0/day' : `safe ${formatRp(c.DailySafe)}/day · ${c.DaysLeft} days`
  const nPlanTotal = c.DebtPlan + c.SaveTarget + c.Penalty + c.Cap
  const nDoneTotal = c.DebtPaid + c.Deposited + nSpendDone
  const nLeftTotal = c.DebtLeft + nSaveLeft + c.Remain
  const sPartner = vData.PartnerName || 'partner'

  return (
    <section className="rounded-2xl bg-white p-5 shadow-sm">
      <div className="mb-3 flex flex-wrap items-baseline gap-2">
        <h3 className="text-base font-semibold text-primary">This period: plan vs actual</h3>
        <span className="ml-auto text-sm text-slate-600">
          Money to use <b className="text-primary">{formatRp(nAvail)}</b>
          <span className="block text-right text-xs text-slate-500">
            income {formatRp(c.IncomeBasis)} · {c.PartnerBasis < 0 ? 'to' : 'from'} {sPartner} {formatRp(Math.abs(c.PartnerBasis))}
          </span>
        </span>
      </div>
      <div className="grid grid-cols-3 gap-x-2 pb-1 text-right text-xs text-slate-500 sm:grid-cols-[1.4fr_1fr_1fr_1fr_5.5rem] sm:gap-x-3">
        <span className="hidden sm:block" />
        <span>Plan</span>
        <span>Done</span>
        <span>Left</span>
        <span className="hidden sm:block" />
      </div>
      <Row
        sLabel="Installments"
        sSub="bills due this period"
        nPlan={c.DebtPlan}
        nDone={c.DebtPaid}
        nLeft={c.DebtLeft}
        vAction={bMine && c.DebtLeft > 0 ? { sPath: `/installments?period=${vData.Period}`, sLabel: 'Pay' } : null}
      />
      <Row
        sLabel="Savings goals"
        sSub={
          c.SaveTarget === 0
            ? 'no target yet'
            : c.UsedPlanned > 0
              ? `deposits this period · used as planned ${formatRp(c.UsedPlanned)}`
              : 'deposits this period'
        }
        nPlan={c.SaveTarget}
        nDone={c.Deposited}
        nLeft={nSaveLeft}
        sLeftCls={nSaveLeft > 0 ? 'text-warning' : 'text-success'}
        vAction={bMine && nSaveLeft > 0 ? { sPath: '/savings', sLabel: 'Deposit' } : null}
      />
      {c.Penalty > 0 && (
        <Row sLabel="Overspent last period" sSub="taken from this period" nPlan={c.Penalty} nDone={c.Penalty} nLeft={0} />
      )}
      <Row
        sLabel="Spending (Expense Cap)"
        sSub={sDaily}
        nPlan={c.Cap}
        nDone={nSpendDone}
        nLeft={c.Remain}
        sLeftCls={c.Remain < 0 ? 'text-danger' : 'text-success'}
        vAction={bMine ? { sPath: '/transactions', sLabel: 'Add' } : null}
      />
      <Row sLabel="Total" nPlan={nPlanTotal} nDone={nDoneTotal} nLeft={nLeftTotal} bTotal />
      {c.FromSavings > 0 && (
        <p className="mt-1 text-xs text-slate-500">Also spent directly from savings: {formatRp(c.FromSavings)} (not part of this plan).</p>
      )}
    </section>
  )
}
