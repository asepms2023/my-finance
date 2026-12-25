// Rincian Formula E: dari pemasukan, sisihkan cicilan & tabungan → sisanya batas belanja
import { formatRp } from '../../shared/money.js'
import { t } from '../../i18n/index.js'

function Line({ sLabel, nValue, sNote, bMinus, bTotal }) {
  return (
    <div className={`flex items-baseline gap-3 py-1 ${bTotal ? 'border-t border-line pt-2 font-semibold text-heading' : ''}`}>
      <span className="flex-1">
        {sLabel}
        {sNote && <span className="block text-xs font-normal text-muted">{sNote}</span>}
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
      ? t('actualIncomeV1IsHigherThan', { v1: formatRp(c.ActualIncome) })
      : t('plannedV1ReceivedSoFarV2', { v1: formatRp(vPlan.ExpectedIncome), v2: formatRp(c.ActualIncome) })
  const sPartnerNote =
    vPlan.PlannedPartner < 0
      ? t('youUsuallySendV1AvgOf', { v1: formatRp(-vPlan.PlannedPartner), v2: formatRp(c.ActualPartner, { bSign: true }) })
      : t('averageOf3PeriodsV1Money', { v1: formatRp(vPlan.PlannedPartner, { bSign: true }) })
  return (
    <section className="px-5 pb-4 text-sm">
      <Line sLabel={t('income2')} nValue={c.IncomeBasis} sNote={sIncomeNote} />
      <Line sLabel={t('transfersWithPartnerReceivedSent')} nValue={c.PartnerBasis} sNote={sPartnerNote} />
      <Line sLabel={t('installmentBillsThisPeriod')} nValue={c.DebtPlan} sNote={t('fromInstallmentsBills')} bMinus />
      <Line sLabel={t('savingsTarget2')} nValue={c.SaveTarget} bMinus />
      {bPenaltyOn && (
        <Line
          sLabel={t('overspentLastPeriod')}
          nValue={c.Penalty}
          sNote={
            c.Penalty > 0
              ? t('lastPeriodSpentMoreThanIts')
              : t('onlyCountedIfLastPeriodHad')
          }
          bMinus
        />
      )}
      {c.CarryIn > 0 && (
        <Line sLabel={t('leftoverAddedFromLastPeriod')} nValue={c.CarryIn} sNote={t('movedWithLeftoverFromLastPeriod')} />
      )}
      <Line sLabel={t('expenseCap')} nValue={c.Cap} bTotal />
    </section>
  )
}
