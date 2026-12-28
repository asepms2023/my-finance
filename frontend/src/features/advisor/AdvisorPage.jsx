// =========================
// MYFFAFIN005 - PAYLATER ADVISOR (Formula F & J) + What-If Simulator (Formula G)
// =========================
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { apiFetch } from '../../shared/api.service.js'
import { Collapsible, usePaged } from '../../shared/Collapsible.jsx'
import { formatRp } from '../../shared/money.js'

// tampilan dibulatkan ke Rupiah penuh (perhitungan tetap presisi di backend)
const fmt = (n, o) => formatRp(n == null ? n : Math.round(Number(n)), o)
import EmergencyNote from './EmergencyNote.jsx'
import MoneyNow from './MoneyNow.jsx'
import WhatIf from './WhatIf.jsx'
import { lazy, t, pl } from '../../i18n/index.js'
import { useReloadOnLang } from '../../shared/events.js'
import { Calc, InfoIcon, Note } from '../../shared/Explain.jsx'

const vSAVE_FROM = lazy(() => ({ plan: t('fromYourPlan'), 'current plan': t('thisPeriodSPlan'), '60% of what is left after installments': t('n60OfWhatIsLeftAfter') }))

// sHint = penjelasan (ikut pengaturan ⓘ); sSub = data yang selalu tampil (mis. nama periode)
// calc = isi panel ⓘ dengan penjelasan + contoh hitungan (menggantikan ⓘ penjelasan singkat)
function Card({ sLabel, nValue, sHint, sSub, calc, sCls = 'text-heading' }) {
  return (
    <div className="card p-4">
      <p className="text-xs text-muted">
        {sLabel}
        {calc ? <InfoIcon sTitle={sLabel}>{calc}</InfoIcon> : sHint && <InfoIcon sTitle={sLabel} aLines={[sHint]} />}
      </p>
      <p className={`mt-1 text-lg font-bold ${sCls}`}>{fmt(nValue)}</p>
      {sSub && <p className="text-xs text-muted">{sSub}</p>}
      {sHint && (
        <Note bIcon className="text-xs text-muted">
          {sHint}
        </Note>
      )}
    </div>
  )
}

// Forward timeline: 3 periode per halaman, Show more = semua
function TimelineTable({ aRows }) {
  const { aPage, footer } = usePaged(aRows, 3, '', { sKey: 'timeline' })
  return (
    <>
      {/* HP: satu kartu per periode (6 kolom tidak muat di layar sempit) */}
      <ul className="divide-y divide-line sm:hidden">
        {aPage.map((r) => (
          <li key={r.Period} className="py-2.5 text-sm">
            <div className="flex items-baseline justify-between gap-2">
              <span className="font-medium text-body">{r.Label}</span>
              <span className={`shrink-0 font-semibold tabular-nums ${r.SafeLimit > 0 ? 'text-link' : 'text-danger'}`}>
                <span className="mr-1 text-[11px] font-normal text-muted">{t('safeLimit')}</span>
                {fmt(r.SafeLimit)}
              </span>
            </div>
            <div className="mt-1 grid grid-cols-3 gap-2 text-xs tabular-nums">
              <span>
                <span className="block text-muted">{t('savings')}{r.ReserveFrom === 'goals' ? ' (goals)' : ''}</span>
                {fmt(r.Reserve)}
              </span>
              <span>
                <span className="block text-muted">{t('installments')}</span>
                {fmt(r.DebtPlan)}
              </span>
              <span>
                <span className="block text-muted">{t('debtCeiling')}</span>
                {fmt(r.Ceiling)}
              </span>
            </div>
            {r.Ending.length > 0 && <p className="mt-1 text-xs text-success">{t('paidOff')} {r.Ending.join(', ')}</p>}
          </li>
        ))}
      </ul>
      <div className="tbl-scroll hidden sm:block">
        <table className="w-full text-sm">
          <thead className="thead-acc text-xs">
            <tr>
              <th className="py-1 text-left font-normal">{t('period')}</th>
              <th className="text-right font-normal">{t('savings')}</th>
              <th className="text-right font-normal">{t('installments')}</th>
              <th className="text-right font-normal">{t('debtCeiling')}</th>
              <th className="text-right font-normal">{t('safeLimit')}</th>
              <th className="pl-3 text-left font-normal">{t('paidOff2')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {aPage.map((r) => (
              <tr key={r.Period}>
                <td className="py-2">{r.Label}</td>
                <td className="text-right" title={r.ReserveFrom === 'goals' ? t('goalDepositsNeeded') : t('savingsTarget')}>
                  {fmt(r.Reserve)}
                  {r.ReserveFrom === 'goals' && <span className="ml-1 text-xs text-warning">{t('goals')}</span>}
                </td>
                <td className="text-right whitespace-nowrap">{fmt(r.DebtPlan)}</td>
                <td className="text-right whitespace-nowrap">{fmt(r.Ceiling)}</td>
                <td className={`text-right font-semibold ${r.SafeLimit > 0 ? 'text-link' : 'text-danger'}`}>{fmt(r.SafeLimit)}</td>
                <td className="pl-3 text-xs text-success">{r.Ending.length ? `✓ ${r.Ending.join(', ')}` : ''}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {footer}
    </>
  )
}

export default function AdvisorPage() {
  const [vData, setData] = useState(null)
  const [sError, setError] = useState('')
  useReloadOnLang(() => apiFetch('/advisor').then(setData).catch(() => {}))
  useEffect(() => {
    apiFetch('/advisor').then(setData).catch((e) => setError(e.message))
  }, [])
  if (sError) return <p className="rounded-xl bg-danger-soft p-4 text-sm text-danger">{sError}</p>
  if (!vData) return <p className="text-sm text-muted">{t('loading')}</p>
  const vB = vData.IncomeBasis || {}
  const aPer = [...(vData.PerPeriod || [])].reverse() // periode terlama dulu

  return (
    <div className="page">
      {!vData.HasData ? (
        <p className="rounded-xl bg-warning-soft p-4 text-sm text-warning">
          {t('notEnoughDataYetFillIn')}{' '}
          <Link to="/settings" className="underline">
            {t('initialSetup')}
          </Link>
          {t('orWaitUntilYourFirstFull')}
        </p>
      ) : (
        <>
          <p className="text-xs text-muted">
            {t('basedOnTheAverageOf')} {vData.Count} {t('completePeriod')}{pl(vData.Count)} ({vData.Periods.join('; ')})
            {vData.Limited && <span className="ml-1 rounded bg-warning-soft px-1 text-warning">{t('limitedData')}</span>}
          </p>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Card
              sLabel={t('avgMoneyIn')}
              nValue={vData.AvgIncome}
              sHint={vData.IncomeBasis?.From === 'expected' ? t('yourExpectedIncomeLowerThanYour') : t('averageRegularIncomeSalaryPartner')}
              sCls="text-success"
              calc={
                <Calc
                  sMeaning={t('advIncomeMeaning')}
                  aRows={[
                    { sLabel: t('advRegularAvg'), nValue: vB.AvgRegular, sTo: '/transactions' },
                    Number(vB.Expected) > 0 && { sLabel: t('advExpectedPlan'), nValue: vB.Expected, sTo: '/budgets' },
                    { sLabel: t('advIncomeUsed'), nValue: vB.Used, sSub: vB.From === 'expected' ? t('advUsedPlan') : t('advUsedAvg') },
                    Number(vB.PartnerUsed) !== 0 && { sSign: Number(vB.PartnerUsed) < 0 ? '−' : '+', sLabel: t('advPartner'), nValue: Math.abs(Number(vB.PartnerUsed)), sTo: '/transfers' },
                  ]}
                  vTotal={{ sLabel: t('avgMoneyIn'), nValue: vData.AvgIncome }}
                  aAvg={aPer.map((r) => ({ sLabel: r.Label, nValue: r.Regular }))}
                  sAvgTitle={t('advRegularPerPeriod')}
                  sAvgNote={t('calcAvgRule')}
                />
              }
            />
            <Card
              sLabel={t('avgRoutineExpense')}
              nValue={vData.AvgRoutine}
              sHint={t('withoutInstallmentsAndOneOffExpenses')}
              sCls="text-danger"
              calc={
                <Calc
                  sMeaning={t('advRoutineMeaning')}
                  sNote={t('avgSpreadNote')}
                  aFrom={[{ sLabel: 'Income & Expense', sTo: '/transactions' }]}
                  aAvg={aPer.map((r) => ({ sLabel: r.Label, nValue: r.Routine }))}
                  sAvgTitle={t('calcRoutinePerPeriod', { n: aPer.length })}
                  sAvgNote={t('calcAvgRule')}
                />
              }
            />
            <Card
              sLabel={t('avgSurplus')}
              nValue={vData.AvgSurplus}
              calc={
                <Calc
                  sMeaning={t('advSurplusMeaning')}
                  aRows={[
                    { sLabel: t('avgMoneyIn'), nValue: vData.AvgIncome },
                    { sSign: '−', sLabel: t('avgRoutineExpense'), nValue: vData.AvgRoutine },
                  ]}
                  vTotal={{ sLabel: t('avgSurplus'), nValue: vData.AvgSurplus, bWarn: Number(vData.AvgSurplus) < 0 }}
                />
              }
            />
            <Card
              sLabel={t('savingsSetAside')}
              nValue={vData.Reserve}
              sHint={
                vData.ReserveFrom === 'goals'
                  ? t('goalsNeedThisTargetOnlyV1', { v1: fmt(vData.SaveTarget) })
                  : t('targetV1V2', { v1: vSAVE_FROM[vData.SaveFrom], v2: vData.GoalNeed > 0 ? t('goalsNeedV1', { v1: fmt(vData.GoalNeed) }) : '' })
              }
              calc={
                <Calc
                  sMeaning={t('advReserveMeaning')}
                  aRows={[
                    { sLabel: t('savingsTarget2'), nValue: vData.SaveTarget, sTo: '/budgets' },
                    { sLabel: t('advGoalNeed'), nValue: vData.GoalNeed, sTo: '/savings' },
                  ]}
                  vTotal={{ sLabel: t('advReserveUsed'), nValue: vData.Reserve }}
                  aUsed={[{ sLabel: t('debtCeiling') }]}
                />
              }
            />
            <Card
              sLabel={t('debtCeiling')}
              nValue={vData.Ceiling}
              sHint={t('surplusSavingsMaxInstallmentsMonth')}
              calc={
                <Calc
                  sMeaning={t('advCeilingMeaning')}
                  aRows={[
                    { sLabel: t('avgSurplus'), nValue: vData.AvgSurplus },
                    { sSign: '−', sLabel: t('savingsSetAside'), nValue: vData.Reserve },
                  ]}
                  vTotal={{ sLabel: t('debtCeiling'), nValue: Math.max(0, Number(vData.AvgSurplus) - Number(vData.Reserve)) }}
                  sNote={Number(vData.AvgSurplus) - Number(vData.Reserve) < 0 ? t('advMinusIsZero') : null}
                />
              }
            />
            <Card
              sLabel={t('safeLimitThisPeriod')}
              nValue={vData.SafeLimitNow}
              sHint={t('roomForANewInstallment')}
              sCls={vData.SafeLimitNow > 0 ? 'text-link' : 'text-danger'}
              calc={
                <Calc
                  sMeaning={t('advSafeMeaning')}
                  sNote={t('advSafeExample')}
                  aRows={[
                    { sLabel: t('debtCeiling'), nValue: vData.Ceiling },
                    { sSign: '−', sLabel: t('advDebtNow'), nValue: vData.DebtNow, sTo: '/installments' },
                    Number(vData.PenaltyNow) > 0 && { sSign: '−', sLabel: t('overspentLastPeriod'), nValue: vData.PenaltyNow, bWarn: true, sTo: '/budgets' },
                  ]}
                  vTotal={{ sLabel: t('safeLimitThisPeriod'), nValue: vData.SafeLimitNow }}
                  aUsed={[{ sLabel: t('advWhatIf') }, { sLabel: t('advTimeline') }]}
                />
              }
            />
            <Card sLabel={t('bestIn6Periods')} nValue={vData.Best?.SafeLimit} sSub={vData.Best?.Label} sCls="text-link" />
          </div>
          {Number(vData.SafeLimitNow) <= 0 && (
            <p className="rounded-xl bg-warning-soft px-4 py-3 text-sm text-warning">
              {Number(vData.AvgSurplus) - Number(vData.Reserve) <= 0
                ? t(vData.ReserveFrom === 'goals' ? 'advZeroGoals' : 'advZeroSave', { left: formatRp(vData.AvgSurplus), save: formatRp(vData.Reserve) })
                : t('advZeroDebt', { debt: formatRp(vData.DebtNow), max: formatRp(vData.Ceiling) })}
            </p>
          )}
        </>
      )}

      <MoneyNow m={vData.Money} nPlanLeft={vData.PlanLeft} />
      <EmergencyNote vEF={vData.Emergency} />

      {vData.HasData && (
        <Collapsible sTitle={t('forwardTimeline')} sSub={t('lengthPeriodsAheadSafeLimitNow', { length: vData.Timeline.length, v2: fmt(vData.Timeline[0]?.SafeLimit) })}>
          <Note className="mb-2 text-xs text-muted">
            {t('perPeriod')} <b>{t('savings')}</b> {t('setAsideFirst')} <b>{t('installments')}</b> {t('youAlreadyHave')} <b>{t('debtCeiling')}</b> {t('avgSurplusSavingsTheMostInstallments')} <b>{t('safeLimit')}</b> {t('debtCeilingExistingInstallmentsRoomFor')}
          </Note>
          {vData.Timeline.some((r) => r.DebtPlan > r.Ceiling) && (
            <p className="mb-2 rounded-lg bg-danger-soft p-2 text-xs text-danger">
              {t('yourExistingInstallmentsAreAlreadyAbove')} {fmt(vData.Timeline.find((r) => r.DebtPlan > r.Ceiling).DebtPlan)} {t('vs')}{' '}
              {fmt(vData.Timeline.find((r) => r.DebtPlan > r.Ceiling).Ceiling)}{t('basedOnYourAverageIncomeDoes')}
            </p>
          )}
          <TimelineTable aRows={vData.Timeline} />
          <Note
            sTitle={t('howCalculated')}
            className="mt-2 text-xs text-muted"
            ex={
              vData.Timeline[0] && (
                <Calc
                  aRows={[
                    { sLabel: `${t('avgSurplus')}`, nValue: vData.AvgSurplus },
                    { sSign: '−', sLabel: t('savingsSetAside'), nValue: vData.Timeline[0].Reserve },
                    { sLabel: t('debtCeiling'), nValue: vData.Timeline[0].Ceiling, sSub: Number(vData.AvgSurplus) - Number(vData.Timeline[0].Reserve) < 0 ? t('advMinusIsZero') : null },
                    { sSign: '−', sLabel: t('advDebtNow'), nValue: vData.Timeline[0].DebtPlan, sTo: '/installments' },
                    Number(vData.Timeline[0].Penalty) > 0 && { sSign: '−', sLabel: t('overspentLastPeriod'), nValue: vData.Timeline[0].Penalty, bWarn: true },
                  ]}
                  vTotal={{ sLabel: `${t('safeLimit')} · ${vData.Timeline[0].Label}`, nValue: vData.Timeline[0].SafeLimit }}
                />
              )
            }
          >
            {t('safeLimitSurplusSavingsTargetOr')}
            {vData.Timeline[0]?.Penalty > 0 ? t('overspendingLastPeriod') : ''}{t('goalsStopCountingAfterTheirDeadline')}
          </Note>
        </Collapsible>
      )}

      <WhatIf vAdvisor={vData} />
    </div>
  )
}
