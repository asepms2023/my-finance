// =========================
// BUDGETS & EXPENSE CAP (MYFFAFIN007) — rencana bulanan personal, Formula E + Savings Analyzer
// =========================
import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { apiFetch } from '../../shared/api.service.js'
import { Collapsible } from '../../shared/Collapsible.jsx'
import { fmtDate } from '../../shared/dates.js'
import { formatRp } from '../../shared/money.js'
import PeriodSelect from '../../shared/PeriodSelect.jsx'
import AllocationTable from './AllocationTable.jsx'
import BudgetVsActual from './BudgetVsActual.jsx'
import CapBreakdown from './CapBreakdown.jsx'
import CategoryBudgets from './CategoryBudgets.jsx'
import PlanForm from './PlanForm.jsx'
import { DepositTarget, MoveLeftover } from './SavingsActions.jsx'
import Segmented from '../../shared/Segmented.jsx'
import { lazy, t } from '../../i18n/index.js'
import { useSticky } from '../../shared/sticky.js'
import { useReloadOnLang } from '../../shared/events.js'

// "2026-11" → "Nov 26" (periode dinamai dari bulan awalnya)
const aMON = lazy(() => (['Jan', t('feb'), t('mar'), t('apr'), t('may'), t('jun'), t('jul'), t('aug'), t('sep'), t('oct'), t('nov'), t('dec')]))
function codeLabel(sCode) {
  const [sY, sM] = String(sCode).split('-')
  return aMON[Number(sM) - 1] ? `${aMON[Number(sM) - 1]} ${sY.slice(2)}` : sCode
}

export default function BudgetsPage() {
  const [sOwner, setOwner] = useSticky('bud.owner', 'me')
  const [sPeriod, setPeriod] = useSticky('bud.period', '')
  const [vData, setData] = useState(null)
  const [sError, setError] = useState('')
  const [nRev, setRev] = useState(0) // naik setiap data dimuat ulang -> kartu Leftover ikut membaca ulang

  const load = useCallback(() => {
    const sQ = new URLSearchParams({ owner: sOwner })
    if (sPeriod) sQ.set('period', sPeriod)
    apiFetch(`/budgets?${sQ}`)
      .then((d) => {
        setData(d)
        setError('')
        setRev((n) => n + 1)
      })
      .catch((e) => setError(e.message))
  }, [sOwner, sPeriod])
  useEffect(load, [load])
  useReloadOnLang(load)

  if (sError) return <p className="rounded-xl bg-danger-soft p-4 text-sm text-danger">{sError}</p>
  if (!vData) return <p className="text-sm text-muted">{t('loading')}</p>
  if (!vData.GoLive)
    return (
      <p className="rounded-xl bg-warning-soft p-4 text-sm text-warning">
        {t('setTheGoLiveDateFirst')}<Link to="/settings" className="underline">{t('initialSetup')}</Link>).
      </p>
    )

  const c = vData.Cap
  const bMine = vData.Owner === 'me'

  return (
    <div className="page">
      <div className="flex flex-wrap items-center gap-2">
        <PeriodSelect aPeriods={vData.Periods} sValue={vData.Period} onChange={setPeriod} sFutureLabel={t('planAhead')} />
        {vData.PartnerName && (
          <Segmented aOptions={[['me', t('me')], ['partner', vData.PartnerName]]} sValue={sOwner} onChange={(k) => setOwner(k)} />
        )}
        <span className="text-xs text-muted">
          {fmtDate(vData.PeriodInfo.Start)} – {fmtDate(vData.PeriodInfo.End)}
        </span>
      </div>

      {!bMine && <p className="text-sm text-muted">{t('possPlanView', { name: vData.OwnerName })}</p>}
      {bMine && !vData.Plan.Saved && (
        <p className="rounded-xl bg-warning-soft p-3 text-sm text-warning">
          {t('thisPeriodSPlanIsNot')}{' '}
          {vData.Plan.CopiedFrom
            ? t('savingsTargetPartnerTransferAndCategory', { v1: codeLabel(vData.Plan.CopiedFrom) })
            : t('theNumbersBelowUseSuggestionsCheck')}
        </p>
      )}
      {bMine && vData.IncomeShort && (
        <p className="rounded-xl bg-warning-soft p-3 text-sm text-warning">
          {t('incomeReceived')} {formatRp(vData.IncomeShort.Received)} {t('is')} {formatRp(vData.IncomeShort.Short)} {t('belowYourPlan')}{formatRp(vData.IncomeShort.Expected)}{t('theSpendingLimitStillUsesThe')}
        </p>
      )}
      {vData.Plan.SavingsTarget === null && (
        <p className="rounded-xl bg-warning-soft p-3 text-sm text-warning">
          {t('noSavingsTargetYetSoThe')}
        </p>
      )}

      {bMine && vData.CanEdit && vData.SetoranHint && <SetoranHint h={vData.SetoranHint} vData={vData} onDone={load} />}

      <AllocationTable vData={vData} />
      {bMine && vData.PeriodInfo.IsCurrent && (
        <>
          <MoveLeftover key={`lo-${vData.Period}-${c.CarryIn}-${c.Deposited}`} sPeriod={vData.Period} nRev={nRev} onDone={load} />
          <DepositTarget key={`dt-${vData.Period}-${c.Deposited}`} nTarget={Number(c.SaveTarget)} nDeposited={Number(c.Deposited)} onDone={load} />
        </>
      )}
      <Collapsible sTitle={t('howTheExpenseCapIsCalculated')} className="text-sm">
        <div className="-mx-5 -mb-4">
          <CapBreakdown c={c} vPlan={vData.Plan} bPenaltyOn={vData.PenaltyOn} />
        </div>
      </Collapsible>
      <PlanForm key={`${vData.Period}-${vData.Owner}`} vData={vData} onSaved={load} />
      <CategoryBudgets key={`cat-${vData.Period}-${vData.Owner}`} vData={vData} onSaved={load} />
      <BudgetVsActual key={`bva-${vData.Owner}`} sOwner={vData.Owner} />
    </div>
  )
}

// Rencana dana tab Setoran (bagian saya) lebih besar dari target setor rencana: tawarkan samakan.
// Target tidak diubah otomatis; Expense Cap baru berubah setelah tombol ini diklik.
function SetoranHint({ h, vData, onDone }) {
  const [bBusy, setBusy] = useState(false)
  const [sErr, setErr] = useState('')
  async function apply() {
    setBusy(true)
    setErr('')
    try {
      const p = vData.Plan
      await apiFetch(`/budgets/${vData.Period}/plan`, {
        sMethod: 'PUT',
        vBody: { expectedIncome: String(p.ExpectedIncome ?? 0), plannedPartner: String(p.PlannedPartner ?? 0), savingsTarget: String(h.Suggest), saveOption: 'CUSTOM' },
      })
      onDone()
    } catch (e) {
      setErr(e.message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-xl border border-warning/30 bg-warning-soft p-3 text-sm text-warning">
      <p className="min-w-0 basis-full sm:flex-1 sm:basis-0">
        {t('stHintBudget', { part: formatRp(h.Part), goals: h.Goals.map((g) => g.Name).join(', '), target: formatRp(h.Target) })}
        {h.Others > 0 && ` ${t('stHintOthers', { v1: formatRp(h.Others) })}`}
        <span className="mt-0.5 block text-xs">{t('stHintCap', { v1: formatRp(h.Suggest) })}</span>
        {sErr && <span className="mt-0.5 block text-xs text-danger">{sErr}</span>}
      </p>
      <button type="button" className="btn btn-sm" disabled={bBusy} onClick={apply}>{t('stHintApply', { v1: formatRp(h.Suggest) })}</button>
    </div>
  )
}

