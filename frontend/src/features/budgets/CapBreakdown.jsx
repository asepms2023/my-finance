// Rincian Formula E: dari pemasukan, sisihkan cicilan & tabungan → sisanya batas belanja
import { formatRp } from '../../shared/money.js'
import { t } from '../../i18n/index.js'
import { Calc, InfoIcon, Note } from '../../shared/Explain.jsx'

// sData = data / peringatan (selalu tampil) · sTip = penjelasan (ikon ⓘ, atau teks di mode Teks lengkap)
function Line({ sLabel, nValue, sData, sTip, tip, bWarn, bMinus, bTotal }) {
  return (
    <div className={`flex items-baseline gap-3 py-1 ${bTotal ? 'border-t border-line pt-2 font-semibold text-heading' : ''}`}>
      <span className="flex-1">
        {sLabel}
        {tip}
        {sTip && <InfoIcon sTitle={sLabel} aLines={[sTip]} />}
        {sData && <span className={`block text-xs font-normal ${bWarn ? 'font-semibold text-warning' : 'text-muted'}`}>{sData}</span>}
        {sTip && (
          <Note bIcon className="block text-xs font-normal text-muted">
            {sTip}
          </Note>
        )}
      </span>
      <span className="text-right">
        {bMinus ? '− ' : ''}
        {formatRp(nValue)}
      </span>
    </div>
  )
}

export default function CapBreakdown({ c, vPlan, bPenaltyOn }) {
  const bActual = c.ActualIncome > vPlan.ExpectedIncome
  return (
    <section className="px-5 pb-4 text-sm">
      <Line
        sLabel={t('income2')}
        nValue={c.IncomeBasis}
        sData={bActual ? t('capIncomeActualData', { v1: formatRp(c.ActualIncome) }) : t('plannedV1ReceivedSoFarV2', { v1: formatRp(vPlan.ExpectedIncome), v2: formatRp(c.ActualIncome) })}
        sTip={t('capIncomeTip')}
      />
      <Line
        sLabel={t('transfersWithPartnerReceivedSent')}
        nValue={c.PartnerBasis}
        sData={t('capPartnerData', { v1: formatRp(vPlan.PlannedPartner, { bSign: true }), v2: formatRp(c.ActualPartner, { bSign: true }) })}
        sTip={t('capPartnerTip')}
      />
      <Line
        sLabel={t('installmentBillsThisPeriod')}
        tip={
          <InfoIcon sTitle={t('installmentBillsThisPeriod')}>
            <Calc sMeaning={t('capDebtMeaning')} aFrom={[{ sLabel: 'Installments & Bills', sTo: '/installments' }]} aUsed={[{ sLabel: t('expenseCap') }]} />
          </InfoIcon>
        }
        nValue={c.DebtPlan}
        bMinus
      />
      <Line sLabel={t('savingsTarget2')} nValue={c.SaveTarget} bMinus />
      {bPenaltyOn && (
        <Line
          sLabel={t('overspentLastPeriod')}
          nValue={c.Penalty}
          sData={c.Penalty > 0 ? t('capPenaltyWarn', { v1: formatRp(c.Penalty) }) : null}
          bWarn={c.Penalty > 0}
          sTip={t('onlyCountedIfLastPeriodHad')}
          bMinus
        />
      )}
      {c.CarryIn > 0 && <Line sLabel={t('leftoverAddedFromLastPeriod')} nValue={c.CarryIn} sTip={t('movedWithLeftoverFromLastPeriod')} />}
      <Line sLabel={t('expenseCap')} nValue={c.Cap} bTotal />
    </section>
  )
}
