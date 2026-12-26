// Rencana bulanan: Expected Income, transfer ke/dari pasangan, target tabungan (Smart Savings Analyzer)
import { useState } from 'react'
import { apiFetch } from '../../shared/api.service.js'
import MoneyInput from '../../shared/MoneyInput.jsx'
import { formatRp } from '../../shared/money.js'
import { useToast } from '../../shared/Toast.jsx'
import { lazy, t } from '../../i18n/index.js'

const vOPT_LABEL = lazy(() => ({ CONSERV: t('conservative'), RECOMM: t('recommended'), AGGRESS: t('aggressive'), CUSTOM: t('custom') }))
const vINCOME_FROM = lazy(() => ({
  plan: t('savedPlan'),
  'recurring income': t('suggestedFromYourRecurringIncome'),
  'last period': t('suggestedFromLastPeriodSIncome'),
  'previous plan': t('carriedOverFromYourLastSaved'),
  none: t('noDataYetEnterWhatYou'),
}))

function Analyzer({ a, sOpt, onPick, bDisabled }) {
  if (a.Count === 0)
    return (
      <p className="text-xs text-muted">
        {t('notEnoughDataForSuggestionsYet')}
      </p>
    )
  return (
    <div className="space-y-2">
      <div className="space-y-0.5 text-xs text-muted">
        <p>
          {t('ssAverageOfN', { n: a.Count })}
          {a.Limited && <span className="ml-1 rounded bg-warning-soft px-1 text-warning">{t('limitedData')}</span>}
        </p>
        <p>
          {t('ssIncomeV1', { v1: formatRp(a.AvgIncome) })}{' '}
          <span className="text-faint">
            {a.IncomeFrom === 'expected'
              ? t('ssIncomeFromPlan', { v1: formatRp(a.AvgRegular) })
              : t('ssIncomeFromAvg', { v1: formatRp(a.Expected) })}
          </span>
        </p>
        {Number(a.AvgPartner) < 0 && <p>{t('ssPartnerV1', { v1: formatRp(-a.AvgPartner) })}</p>}
        <p>{t('ssRoutineV1', { v1: formatRp(a.AvgRoutine) })}</p>
        <p>
          {t('ssDebtV1', { v1: formatRp(a.DebtPlan) })}{' '}
          <span className="text-faint">({(a.Debt3 || []).map((x) => `${x.Period} ${formatRp(x.Amount)}`).join(' · ')})</span>
        </p>
        <p>
          = <b>{formatRp(a.Base)}</b> {t('youCanSave')}
        </p>
      </div>
      <div className="grid gap-2 sm:grid-cols-3">
        {a.Options.map((o) => (
          <button
            key={o.Key}
            type="button"
            disabled={bDisabled}
            onClick={() => onPick(o.Key, o.Amount)}
            className={`rounded-xl border p-3 text-left text-sm disabled:opacity-60 ${
              sOpt === o.Key ? 'border-accent bg-info-soft' : 'border-line bg-panel hover:border-accent'
            }`}
          >
            <span className="block text-xs text-muted">
              {vOPT_LABEL[o.Key]} · {o.Pct}{t('ofWhatIsLeft')}
            </span>
            <span className="block font-semibold text-heading">{formatRp(o.Amount)}</span>
            {o.BelowGoals && <span className="block text-xs text-warning">{t('belowWhatYourGoalsNeed')}</span>}
          </button>
        ))}
      </div>
    </div>
  )
}

// Hitungan langsung saat mengetik: pemasukan ± pasangan − cicilan − tabungan − kekurangan periode lalu
// (+ sisa periode lalu yang dibawa) = jatah belanja. Minus = peringatan (tidak diblokir; kadang memang disengaja).
function PlanCheck({ vData, sIncome, sSave }) {
  const c = vData.Cap
  const nPartner = Number(c.PartnerBasis || 0) // otomatis: rata-rata 3 periode (kirim) / aktual (terima)
  const nCarry = Number(c.CarryIn || 0)
  // Batas belanja memakai pemasukan yang LEBIH BESAR: rencana atau yang sudah benar-benar masuk periode ini
  const nActual = Number(c.ActualIncome || 0)
  const bActual = !vData.PeriodInfo?.IsFuture && nActual > Number(sIncome || 0)
  const nIncome = bActual ? nActual : Number(sIncome || 0)
  const nLeft = nIncome + nPartner - c.DebtPlan - Number(sSave || 0) - c.Penalty + nCarry
  const sWho = vData.PartnerName || 'partner'
  const aParts = [
    bActual ? t('incomeActualV1', { v1: formatRp(nActual) }) : t('incomeV1', { v1: formatRp(nIncome) }),
    nPartner !== 0 && `${nPartner < 0 ? t('to2') : t('from2')} ${sWho} ${formatRp(Math.abs(nPartner))}`,
    c.DebtPlan > 0 && t('installmentsV1', { v1: formatRp(c.DebtPlan) }),
    Number(sSave || 0) > 0 && t('savingsV1', { v1: formatRp(Number(sSave)) }),
    c.Penalty > 0 && t('overspentLastPeriodV1', { v1: formatRp(c.Penalty) }),
    nCarry > 0 && t('leftoverCarriedV1', { v1: formatRp(nCarry) }),
  ].filter(Boolean)
  return (
    <div className={`rounded-xl p-3 text-sm ${nLeft < 0 ? 'bg-danger-soft text-danger' : 'bg-sunken text-body'}`}>
      <p className="text-xs text-muted">{aParts.join(' ')}</p>
      <p className="font-semibold">
        = {formatRp(nLeft)} {t('leftForEverydaySpending')}
      </p>
      {nLeft < 0 && (
        <p className="mt-1 text-xs">
          {t('yourPlanIs')} {formatRp(-nLeft)} {t('moreThanYourIncomeLowerThe')}
        </p>
      )}
    </div>
  )
}

export default function PlanForm({ vData, onSaved }) {
  const toast = useToast()
  const p = vData.Plan
  const a = vData.Analyzer
  const nTrf = Number(p.PlannedPartner)
  const [sIncome, setIncome] = useState(String(p.ExpectedIncome ?? ''))
  const [sOpt, setOpt] = useState(p.SaveOption || 'CUSTOM')
  const [sSave, setSave] = useState(p.SavingsTarget != null ? String(p.SavingsTarget) : '')
  const [bBusy, setBusy] = useState(false)
  const bEdit = vData.CanEdit
  const nMinSave = Number(a.MinSave)

  async function submit(e) {
    e.preventDefault()
    setBusy(true)
    try {
      await apiFetch(`/budgets/${vData.Period}/plan`, {
        sMethod: 'PUT',
        vBody: {
          expectedIncome: sIncome || '0',
          plannedPartner: String(nTrf), // tidak dipakai lagi: partner dihitung otomatis dari rata-rata 3 periode
          savingsTarget: sSave || '0',
          saveOption: sOpt,
        },
      })
      toast.success(t('planSaved'))
      onSaved()
    } catch (vErr) {
      toast.error(vErr.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} noValidate className="card space-y-4 p-5">
      <h3 className="text-base font-semibold text-heading">{t('planFor')} {vData.PeriodInfo.Label}</h3>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <MoneyInput sLabel={t('expectedIncome')} sValue={sIncome} onChange={setIncome} disabled={!bEdit} sHint={vINCOME_FROM[p.IncomeFrom]} />
          <span className="mt-1 block text-xs text-muted">{t('expectedIncomeFixedOnlyHint')}</span>
        </div>
        <div>
          <span className="text-sm font-medium text-body">
            {t('transferWith')} {vData.Owner === 'me' ? vData.PartnerName || 'partner' : 'partner'} {t('automatic')}
          </span>
          <p className="mt-1 rounded-lg border border-line bg-sunken px-3 py-2.5 text-sm text-body">
            {nTrf < 0 ? t('youSend') : nTrf > 0 ? t('youReceive') : t('netTransfer')} ≈ <b>{formatRp(Math.abs(nTrf))}</b> {t('period3')}
          </p>
          <span className="mt-1 block text-xs text-muted">
            {t('netAverageOfLast3Periods')}{' '}
            {nTrf < 0
              ? t('setAsideFromTheStartOf')
              : t('moneyYouReceiveIsCountedOnly')}{' '}
            {t('thisPeriodSoFar')} {Number(vData.Cap.ActualPartner) < 0 ? t('sentLower') : t('receivedLower')} {formatRp(Math.abs(Number(vData.Cap.ActualPartner || 0)))} {t('net')}
          </span>
        </div>
      </div>

      <div className="space-y-2 rounded-xl border border-line bg-sunken p-4">
        <p className="text-sm font-semibold text-body">{t('savingsTargetSmartSavingsAnalyzer')}</p>
        <p className="text-xs text-muted">
          {t('yourGoalsNeed')} <b>{formatRp(nMinSave)}</b> {t('thisPeriodYourPartAllGoals')}
        </p>
        <Analyzer a={a} sOpt={sOpt} bDisabled={!bEdit} onPick={(k, n) => (setOpt(k), setSave(String(n)))} />
        <div className="grid gap-2 sm:grid-cols-2">
          <MoneyInput
            sLabel={t('savingsTargetThisPeriod')}
            sValue={sSave}
            disabled={!bEdit}
            onChange={(v) => (setSave(v), setOpt('CUSTOM'))}
            sHint={sOpt === 'CUSTOM' ? t('customAmount') : t('v1Option', { v1: vOPT_LABEL[sOpt] })}
          />
          {nMinSave > 0 && Number(sSave || 0) < nMinSave && (
            <p className="self-center text-xs text-warning">
              {formatRp(nMinSave - Number(sSave || 0))} {t('lessThanYourGoalsNeedSome')}
            </p>
          )}
        </div>
      </div>

      <PlanCheck vData={vData} sIncome={sIncome} sSave={sSave} />

      {bEdit && (
        <button type="submit" disabled={bBusy} className="btn btn-primary">
          {bBusy ? t('saving') : t('savePlan')}
        </button>
      )}
    </form>
  )
}
