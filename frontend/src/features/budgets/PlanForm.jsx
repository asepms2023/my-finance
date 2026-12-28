// Rencana bulanan: Expected Income, transfer ke/dari pasangan, target tabungan (Smart Savings Analyzer)
import { useState } from 'react'
import { apiFetch } from '../../shared/api.service.js'
import MoneyInput from '../../shared/MoneyInput.jsx'
import { formatRp } from '../../shared/money.js'
import { useToast } from '../../shared/Toast.jsx'
import { lazy, t } from '../../i18n/index.js'
import { Calc, InfoIcon, Note } from '../../shared/Explain.jsx'
import { periodLabel } from '../../shared/dates.js'

const vOPT_LABEL = lazy(() => ({ CONSERV: t('conservative'), RECOMM: t('recommended'), AGGRESS: t('aggressive'), CUSTOM: t('custom') }))
const vINCOME_FROM = lazy(() => ({
  plan: t('savedPlan'),
  'recurring income': t('suggestedFromYourRecurringIncome'),
  'last period': t('suggestedFromLastPeriodSIncome'),
  'previous plan': t('carriedOverFromYourLastSaved'),
  none: t('noDataYetEnterWhatYou'),
}))

// Smart Savings Analyzer: hasil (yang bisa ditabung) & opsi selalu tampil; rincian hitungan di balik ⓘ.
// Hasil minus tidak disembunyikan sebagai Rp 0: tampil sebagai peringatan "kurang Rp …".
function Analyzer({ a, sOpt, onPick, bDisabled }) {
  if (a.Count === 0) return <p className="text-xs text-muted">{t('notEnoughDataForSuggestionsYet')}</p>
  const nRaw = a.BaseRaw != null ? Number(a.BaseRaw) : Number(a.Base)
  const aPer = [...(a.Periods || [])].reverse()
  const calc = (
    <Calc
      sMeaning={t('calcMeanSave')}
      aRows={[
        {
          sLabel: t('calcIncome'),
          nValue: a.AvgIncome,
          sSub: a.IncomeFrom === 'expected' ? t('ssIncomeFromPlan', { v1: formatRp(a.AvgRegular) }) : t('ssIncomeFromAvg', { v1: formatRp(a.Expected) }),
        },
        Number(a.AvgPartner) < 0 && { sSign: '−', sLabel: t('calcToPartnerAvg'), nValue: -a.AvgPartner, sTo: '/transfers' },
        { sSign: '−', sLabel: t('calcRoutineAvg'), nValue: a.AvgRoutine, sTo: '/transactions' },
        {
          sSign: '−',
          sLabel: t('calcDebtTypical'),
          nValue: a.DebtPlan,
          sTo: '/installments',
          sSub: (a.Debt3 || []).map((x) => `${periodLabel(x.Period)} ${formatRp(x.Amount)}`).join(' · '),
        },
      ]}
      vTotal={{ sLabel: nRaw < 0 ? t('calcShortSave') : t('youCanSave'), nValue: nRaw, bWarn: nRaw < 0 }}
      aAvg={aPer.map((r) => ({ sLabel: periodLabel(r.Period), nValue: r.Routine }))}
      sAvgTitle={t('calcRoutinePerPeriod', { n: a.Count })}
      sAvgNote={t('calcAvgRule')}
      sNote={t('calcAnalyzerVsCap')}
      aUsed={[{ sLabel: t('calcSaveOptions') }, { sLabel: 'PayLater Advisor', sTo: '/paylater-advisor' }]}
    />
  )
  return (
    <div className="space-y-2">
      <p className="text-xs text-muted">
        {t('ssAverageOfN', { n: a.Count })}
        {a.Limited && <span className="ml-1 rounded bg-warning-soft px-1 text-warning">{t('limitedData')}</span>}
      </p>
      <p className="text-sm">
        = <b className={nRaw < 0 ? 'text-danger' : ''}>{formatRp(Math.max(0, nRaw))}</b> {t('youCanSave')}
        <InfoIcon sTitle={t('youCanSaveTitle')}>{calc}</InfoIcon>
        {nRaw < 0 && <span className="ml-1 text-xs font-semibold text-warning">· {t('calcShortV1', { v1: formatRp(-nRaw) })}</span>}
      </p>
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
  const nSave = Number(sSave || 0)
  const calc = (
    <Calc
      sMeaning={t('calcMeanCap')}
      sNote={t('capLumpyNote')}
      aRows={[
        { sLabel: bActual ? t('calcIncomeActual') : t('calcIncomePlan'), nValue: nIncome, sSub: bActual ? t('calcIncomeActualSub', { v1: formatRp(Number(sIncome || 0)) }) : null, sTo: bActual ? '/transactions' : null },
        nPartner !== 0 && { sSign: nPartner < 0 ? '−' : '+', sLabel: nPartner < 0 ? t('calcToName', { name: sWho }) : t('calcFromName', { name: sWho }), nValue: Math.abs(nPartner), sTo: '/transfers' },
        c.DebtPlan > 0 && { sSign: '−', sLabel: t('calcDebtThisPeriod'), nValue: c.DebtPlan, sTo: '/installments' },
        nSave > 0 && { sSign: '−', sLabel: t('savingsTarget2'), nValue: nSave },
        c.Penalty > 0 && { sSign: '−', sLabel: t('overspentLastPeriod'), nValue: c.Penalty, bWarn: true },
        nCarry > 0 && { sSign: '+', sLabel: t('leftoverAddedFromLastPeriod'), nValue: nCarry },
      ]}
      vTotal={{ sLabel: t('leftForEverydaySpending'), nValue: nLeft, bWarn: nLeft < 0 }}
      sNote={t('calcCapVsAnalyzer')}
      aUsed={[{ sLabel: t('expenseCap'), sTo: '/overview' }, { sLabel: t('calcCategoryBudgets') }]}
    />
  )
  return (
    <div className={`rounded-xl p-3 text-sm ${nLeft < 0 ? 'bg-danger-soft text-danger' : 'bg-sunken text-body'}`}>
      <p className="font-semibold">
        = {formatRp(nLeft)} {t('leftForEverydaySpending')}
        <InfoIcon sTitle={t('howCalculated')}>{calc}</InfoIcon>
      </p>
      {bActual && <p className="text-xs text-muted">{t('calcUsingActual', { v1: formatRp(nActual) })}</p>}
      {c.Penalty > 0 && <p className="text-xs text-warning">{t('calcPenaltyWarn', { v1: formatRp(c.Penalty) })}</p>}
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
      <h3 className="card-title">{t('planFor')} {vData.PeriodInfo.Label}</h3>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <MoneyInput
            sLabel={
              <>
                {t('expectedIncome')}
                <InfoIcon sTitle={t('expectedIncome')} aLines={[t('expectedIncomeFixedOnlyHint')]} />
              </>
            }
            sValue={sIncome}
            onChange={setIncome}
            disabled={!bEdit}
            sHint={vINCOME_FROM[p.IncomeFrom]}
          />
          <Note bIcon className="mt-1 block text-xs text-muted">
            {t('expectedIncomeFixedOnlyHint')}
          </Note>
        </div>
        <div>
          <span className="text-sm font-medium text-body">
            {t('transferWith')} {vData.Owner === 'me' ? vData.PartnerName || 'partner' : 'partner'} {t('automatic')}
            <InfoIcon sTitle={t('calcPartnerTitle')}>
              <Calc
                aAvg={[...(a.Periods || [])].reverse().map((r) => ({ sLabel: periodLabel(r.Period), nValue: r.Partner }))}
                sAvgTitle={t('calcPartnerPerPeriod')}
                sMeaning={t('capPartnerTip')}
                sAvgNote={t('calcAvgRule')}
                aFrom={[{ sLabel: 'Transfers', sTo: '/transfers' }]}
                aUsed={[{ sLabel: t('expenseCap') }]}
              />
            </InfoIcon>
          </span>
          <p className="mt-1 rounded-lg border border-line bg-sunken px-3 py-2.5 text-sm text-body">
            {nTrf < 0 ? t('youSend') : nTrf > 0 ? t('youReceive') : t('netTransfer')} ≈ <b>{formatRp(Math.abs(nTrf))}</b> {t('period3')}
          </p>
          <Note bIcon className="mt-1 block text-xs text-muted">
            {t('netAverageOfLast3Periods')} {nTrf < 0 ? t('setAsideFromTheStartOf') : t('moneyYouReceiveIsCountedOnly')}
          </Note>
          <span className="mt-1 block text-xs text-muted">
            {t('thisPeriodSoFar')} {Number(vData.Cap.ActualPartner) < 0 ? t('sentLower') : t('receivedLower')} {formatRp(Math.abs(Number(vData.Cap.ActualPartner || 0)))} {t('net')}
          </span>
        </div>
      </div>

      <div className="space-y-2 rounded-xl border border-line bg-sunken p-4">
        <p className="text-sm font-semibold text-body">{t('savingsTargetSmartSavingsAnalyzer')}</p>
        {nMinSave > 0 && (
          <p className={`text-xs ${nMinSave > Math.max(0, Number(a.BaseRaw ?? a.Base ?? 0)) && a.Count > 0 ? 'font-semibold text-warning' : 'text-muted'}`}>
            {nMinSave > Math.max(0, Number(a.BaseRaw ?? a.Base ?? 0)) && a.Count > 0
              ? t('calcGoalsNeedWarn', { v1: formatRp(nMinSave), v2: formatRp(Math.max(0, Number(a.BaseRaw ?? a.Base))) })
              : t('calcGoalsNeed', { v1: formatRp(nMinSave) })}
            <InfoIcon sTitle={t('calcGoalsNeedTitle')}>
              <Calc sMeaning={t('calcMeanGoalsNeed')} aFrom={[{ sLabel: 'Savings Goals › Setoran', sTo: '/savings' }]} aUsed={[{ sLabel: t('savingsTargetThisPeriod') }]} />
            </InfoIcon>
          </p>
        )}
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
