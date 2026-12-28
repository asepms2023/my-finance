// Rencana vs realisasi periode ini: uang yang bisa dipakai dibagi ke Cicilan, Goals, dan Belanja
import { Link } from 'react-router-dom'
import { formatRp } from '../../shared/money.js'
import { t } from '../../i18n/index.js'
import { Calc, InfoIcon } from '../../shared/Explain.jsx'

// Laptop: satu baris per pos (nama | Plan | Done | Left | aksi).
// HP: nama + aksi di baris pertama, lalu Plan / Done / Left sejajar di bawah satu header kolom (tidak ambigu).
function Row({ sLabel, sSub, tip, nPlan, nDone, nLeft, sLeftCls, vAction, bTotal }) {
  const sBase = bTotal ? 'border-t-2 border-line pt-2 font-semibold text-heading' : 'border-t border-line pt-2'
  const vBtn = vAction && (
    <Link to={vAction.sPath} className="btn btn-outline btn-sm">
      {vAction.sLabel}
    </Link>
  )
  return (
    <div className={`pb-2 sm:grid sm:grid-cols-[1.4fr_1fr_1fr_1fr_5.5rem] sm:items-center sm:gap-x-3 ${sBase}`}>
      <div className="flex min-w-0 items-start justify-between gap-2">
        <div className="min-w-0">
          <span className="text-sm font-semibold text-ink">
            {sLabel}
            {tip}
          </span>
          {sSub && <span className="block text-xs font-normal text-muted">{sSub}</span>}
        </div>
        <span className="sm:hidden">{vBtn}</span>
      </div>
      <div className="mt-1 grid grid-cols-3 gap-x-2 text-right text-sm tabular-nums sm:contents">
        <span>{formatRp(nPlan)}</span>
        <span className="text-muted">{nDone == null ? '–' : formatRp(nDone)}</span>
        <span className={sLeftCls || ''}>{nLeft == null ? '–' : formatRp(nLeft)}</span>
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
  // bayar item goal dari uang bulanan = setoran goal; bagian di atas target setor ikut memakai Cap (GoalOver)
  const nOver = c.GoalOver || 0
  const nSpendDone = c.RoutineExpense + nOver
  const sDaily = c.OverBy > 0 ? t('overTheCapRp0Day') : t('safeV1DayDaysleftDays', { v1: formatRp(c.DailySafe), daysLeft: c.DaysLeft })
  const nPlanTotal = c.DebtPlan + c.SaveTarget + c.Penalty + c.Cap
  const nDoneTotal = c.DebtPaid + c.Deposited + nSpendDone - nOver
  const nLeftTotal = c.DebtLeft + nSaveLeft + c.Remain
  const sPartner = vData.PartnerName || 'partner'

  return (
    <section className="card p-5">
      <div className="mb-3 flex flex-wrap items-baseline gap-2 border-b border-line pb-2">
        <h3 className="card-title">{t('thisPeriodPlanVsActual')}</h3>
        <span className="ml-auto text-sm text-muted">
          {t('moneyToUse')} <b className="text-heading">{formatRp(nAvail)}</b>
          <span className="block text-right text-xs text-muted">
            {t('income')} {formatRp(c.IncomeBasis)} · {c.PartnerBasis < 0 ? t('toLower') : t('fromLower')} {sPartner} {formatRp(Math.abs(c.PartnerBasis))}
          </span>
        </span>
      </div>
      <div className="thead-acc grid grid-cols-3 gap-x-2 rounded-lg px-2 py-1.5 text-right text-xs sm:grid-cols-[1.4fr_1fr_1fr_1fr_5.5rem] sm:gap-x-3">
        <span className="hidden sm:block" />
        <span>{t('plan')}</span>
        <span>{t('allocSoFar')}</span>
        <span>{t('left')}</span>
        <span className="hidden sm:block" />
      </div>
      <Row
        sLabel={t('installments')}
        sSub={t('billsDueThisPeriod')}
        nPlan={c.DebtPlan}
        nDone={c.DebtPaid}
        nLeft={c.DebtLeft}
        vAction={bMine && c.DebtLeft > 0 ? { sPath: `/installments?period=${vData.Period}`, sLabel: t('pay') } : null}
      />
      <Row
        sLabel={t('savingsGoals2')}
        sSub={
          c.SaveTarget === 0
            ? t('noTargetYet')
            : [
                c.GoalDirect > 0
                  ? t('savedAndPaidDirect', { saved: formatRp(c.SavedToGoal), paid: formatRp(c.GoalDirect) })
                  : t('depositsThisPeriod'),
                c.UsedPlanned > 0 ? t('usedAsPlannedV1', { v1: formatRp(c.UsedPlanned) }) : null,
              ].filter(Boolean).join(' · ')
        }
        nPlan={c.SaveTarget}
        nDone={c.Deposited}
        nLeft={nSaveLeft}
        sLeftCls={nSaveLeft > 0 ? 'text-warning' : 'text-success'}
        vAction={bMine && nSaveLeft > 0 ? { sPath: '/savings', sLabel: t('deposit') } : null}
      />
      {c.Penalty > 0 && (
        <Row
          sLabel={t('overspentLastPeriod')}
          sSub={t('takenFromThisPeriodNotSpent')}
          tip={
            <InfoIcon sTitle={t('overspentLastPeriod')}>
              <Calc sMeaning={t('penaltyMeaningRow')} />
            </InfoIcon>
          }
          nPlan={c.Penalty}
          nDone={null}
          nLeft={null}
        />
      )}
      <Row
        sLabel={t('spendingExpenseCap')}
        sSub={nOver > 0 ? `${sDaily} · ${t('inclGoalOver', { v1: formatRp(nOver) })}` : sDaily}
        tip={
          <InfoIcon sTitle={t('spendingExpenseCap')}>
            <Calc
              sMeaning={t('calcMeanDaily')}
              aRows={[
                { sLabel: t('expenseCap'), nValue: c.Cap },
                { sSign: '−', sLabel: t('spentSoFar'), nValue: nSpendDone, sTo: '/transactions' },
              ]}
              vTotal={{ sLabel: t('calcRemainLeft'), nValue: c.Remain, bWarn: c.Remain < 0 }}
              sAvgNote={null}
            />
            {c.DaysLeft > 0 && c.Remain > 0 && <p className="mt-2 text-xs text-muted">{t('calcDailySafe', { v1: formatRp(c.Remain), n: c.DaysLeft, v2: formatRp(c.DailySafe) })}</p>}
          </InfoIcon>
        }
        nPlan={c.Cap}
        nDone={nSpendDone}
        nLeft={c.Remain}
        sLeftCls={c.Remain < 0 ? 'text-danger' : 'text-success'}
        vAction={bMine ? { sPath: '/transactions', sLabel: t('add') } : null}
      />
      <Row sLabel={t('total')} sSub={nOver > 0 ? t('allocTotalOverlap', { v1: formatRp(nOver) }) : undefined} nPlan={nPlanTotal} nDone={nDoneTotal} nLeft={nLeftTotal} bTotal />
      {c.FromSavings > 0 && (
        <p className="mt-1 text-xs text-muted">{t('alsoSpentDirectlyFromSavings')} {formatRp(c.FromSavings)} {t('notPartOfThisPlan')}</p>
      )}
    </section>
  )
}
