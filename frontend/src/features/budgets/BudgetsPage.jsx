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

// "2026-11" → "Nov 26" (periode dinamai dari bulan awalnya)
const aMON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
function codeLabel(sCode) {
  const [sY, sM] = String(sCode).split('-')
  return aMON[Number(sM) - 1] ? `${aMON[Number(sM) - 1]} ${sY.slice(2)}` : sCode
}

export default function BudgetsPage() {
  const [sOwner, setOwner] = useState('me')
  const [sPeriod, setPeriod] = useState('')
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

  if (sError) return <p className="rounded-xl bg-danger-soft p-4 text-sm text-danger">{sError}</p>
  if (!vData) return <p className="text-sm text-muted">Loading…</p>
  if (!vData.GoLive)
    return (
      <p className="rounded-xl bg-warning-soft p-4 text-sm text-warning">
        Set the go-live date first (<Link to="/settings" className="underline">Initial Setup</Link>).
      </p>
    )

  const c = vData.Cap
  const bMine = vData.Owner === 'me'

  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <PeriodSelect aPeriods={vData.Periods} sValue={vData.Period} onChange={setPeriod} sFutureLabel="plan ahead" />
        {vData.PartnerName && (
          <div className="flex overflow-hidden rounded-lg border border-line-strong text-sm">
            {[
              ['me', 'Me'],
              ['partner', vData.PartnerName],
            ].map(([k, s]) => (
              <button
                key={k}
                type="button"
                onClick={() => setOwner(k)}
                className={`px-3 py-2 ${sOwner === k ? 'bg-strong text-on-strong' : 'bg-panel text-muted'}`}
              >
                {s}
              </button>
            ))}
          </div>
        )}
        <span className="text-xs text-muted">
          {fmtDate(vData.PeriodInfo.Start)} – {fmtDate(vData.PeriodInfo.End)}
        </span>
      </div>

      {!bMine && <p className="text-sm text-muted">{vData.OwnerName}&apos;s plan (view only).</p>}
      {bMine && !vData.Plan.Saved && (
        <p className="rounded-xl bg-warning-soft p-3 text-sm text-warning">
          This period&apos;s plan is not saved yet.{' '}
          {vData.Plan.CopiedFrom
            ? `Savings target, partner transfer and category budgets are carried over from your last saved plan (${codeLabel(vData.Plan.CopiedFrom)}). Check them and press Save plan.`
            : 'The numbers below use suggestions; check them and press Save plan.'}
        </p>
      )}
      {bMine && vData.IncomeShort && (
        <p className="rounded-xl bg-warning-soft p-3 text-sm text-warning">
          Income received {formatRp(vData.IncomeShort.Received)} is {formatRp(vData.IncomeShort.Short)} below your
          plan ({formatRp(vData.IncomeShort.Expected)}). The spending limit still uses the plan. If no more income is
          coming this period, lower Expected income below and press Save plan.
        </p>
      )}
      {vData.Plan.SavingsTarget === null && (
        <p className="rounded-xl bg-warning-soft p-3 text-sm text-warning">
          No savings target yet, so the Expense Cap assumes you save nothing. Pick one in the plan below.
        </p>
      )}

      <AllocationTable vData={vData} />
      {bMine && vData.PeriodInfo.IsCurrent && (
        <>
          <MoveLeftover key={`lo-${vData.Period}-${c.CarryIn}-${c.Deposited}`} sPeriod={vData.Period} nRev={nRev} onDone={load} />
          <DepositTarget key={`dt-${vData.Period}-${c.Deposited}`} nTarget={Number(c.SaveTarget)} nDeposited={Number(c.Deposited)} onDone={load} />
        </>
      )}
      <Collapsible sTitle="How the Expense Cap is calculated" className="text-sm">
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
