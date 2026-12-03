// Rincian Formula E: dari pemasukan, sisihkan cicilan & tabungan → sisanya batas belanja
import { formatRp } from '../../shared/money.js'

function Line({ sLabel, nValue, sNote, bMinus, bTotal }) {
  return (
    <div className={`flex items-baseline gap-3 py-1 ${bTotal ? 'border-t border-slate-200 pt-2 font-semibold text-primary' : ''}`}>
      <span className="flex-1">
        {sLabel}
        {sNote && <span className="block text-xs font-normal text-slate-500">{sNote}</span>}
      </span>
      <span className="text-right">
        {bMinus ? '− ' : ''}
        {formatRp(nValue)}
      </span>
    </div>
  )
}

export default function CapBreakdown({ c, vPlan, bPenaltyOn }) {
  const sIncomeNote =
    c.ActualIncome > vPlan.ExpectedIncome
      ? `Actual income ${formatRp(c.ActualIncome)} is higher than planned, so actual is used`
      : `Planned ${formatRp(vPlan.ExpectedIncome)} · received so far ${formatRp(c.ActualIncome)}`
  const sPartnerNote =
    vPlan.PlannedPartner !== 0
      ? `From your plan · actual so far ${formatRp(c.ActualPartner, { bSign: true })}`
      : 'No plan, so actual transfers are used'
  return (
    <section className="px-5 pb-4 text-sm">
      <Line sLabel="Income" nValue={c.IncomeBasis} sNote={sIncomeNote} />
      <Line sLabel="Transfers with partner (+ received / − sent)" nValue={c.PartnerBasis} sNote={sPartnerNote} />
      <Line sLabel="Installment bills this period" nValue={c.DebtPlan} sNote="from Installments & Bills" bMinus />
      <Line sLabel="Savings target" nValue={c.SaveTarget} bMinus />
      {bPenaltyOn && (
        <Line
          sLabel="Overspent last period"
          nValue={c.Penalty}
          sNote={
            c.Penalty > 0
              ? 'Last period spent more than its limit; the shortfall is taken from this period until it is made up'
              : 'Only counted if last period had a saved plan'
          }
          bMinus
        />
      )}
      {c.CarryIn > 0 && (
        <Line sLabel="Leftover added from last period" nValue={c.CarryIn} sNote="Moved with Leftover from last period" />
      )}
      <Line sLabel="Expense Cap" nValue={c.Cap} bTotal />
    </section>
  )
}
