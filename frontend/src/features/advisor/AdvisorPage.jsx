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

const vSAVE_FROM = { plan: 'from your plan', 'current plan': "this period's plan", '60% of what is left after installments': '60% of what is left after installments (no plan yet)' }

function Card({ sLabel, nValue, sHint, sCls = 'text-primary' }) {
  return (
    <div className="rounded-2xl bg-white p-4 shadow-sm">
      <p className="text-xs text-slate-500">{sLabel}</p>
      <p className={`mt-1 text-lg font-bold ${sCls}`}>{fmt(nValue)}</p>
      {sHint && <p className="text-xs text-slate-500">{sHint}</p>}
    </div>
  )
}

// Forward timeline: 3 periode per halaman, Show more = semua
function TimelineTable({ aRows }) {
  const { aPage, footer } = usePaged(aRows, 3)
  return (
    <>
      {/* HP: satu kartu per periode (6 kolom tidak muat di layar sempit) */}
      <ul className="divide-y divide-slate-100 sm:hidden">
        {aPage.map((r) => (
          <li key={r.Period} className="py-2.5 text-sm">
            <div className="flex items-baseline justify-between gap-2">
              <span className="font-medium text-slate-700">{r.Label}</span>
              <span className={`shrink-0 font-semibold tabular-nums ${r.SafeLimit > 0 ? 'text-accent' : 'text-danger'}`}>
                <span className="mr-1 text-[11px] font-normal text-slate-500">Safe limit</span>
                {fmt(r.SafeLimit)}
              </span>
            </div>
            <div className="mt-1 grid grid-cols-3 gap-2 text-xs tabular-nums">
              <span>
                <span className="block text-slate-500">Savings{r.ReserveFrom === 'goals' ? ' (goals)' : ''}</span>
                {fmt(r.Reserve)}
              </span>
              <span>
                <span className="block text-slate-500">Installments</span>
                {fmt(r.DebtPlan)}
              </span>
              <span>
                <span className="block text-slate-500">Debt ceiling</span>
                {fmt(r.Ceiling)}
              </span>
            </div>
            {r.Ending.length > 0 && <p className="mt-1 text-xs text-success">✓ Paid off: {r.Ending.join(', ')}</p>}
          </li>
        ))}
      </ul>
      <div className="hidden overflow-x-auto sm:block">
        <table className="w-full text-sm">
          <thead className="text-xs text-slate-500">
            <tr>
              <th className="py-1 text-left font-normal">Period</th>
              <th className="text-right font-normal">Savings</th>
              <th className="text-right font-normal">Installments</th>
              <th className="text-right font-normal">Debt ceiling</th>
              <th className="text-right font-normal">Safe limit</th>
              <th className="pl-3 text-left font-normal">Paid off</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {aPage.map((r) => (
              <tr key={r.Period}>
                <td className="py-2">{r.Label}</td>
                <td className="text-right" title={r.ReserveFrom === 'goals' ? 'goal deposits needed' : 'savings target'}>
                  {fmt(r.Reserve)}
                  {r.ReserveFrom === 'goals' && <span className="ml-1 text-xs text-warning">goals</span>}
                </td>
                <td className="text-right whitespace-nowrap">{fmt(r.DebtPlan)}</td>
                <td className="text-right whitespace-nowrap">{fmt(r.Ceiling)}</td>
                <td className={`text-right font-semibold ${r.SafeLimit > 0 ? 'text-accent' : 'text-danger'}`}>{fmt(r.SafeLimit)}</td>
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
  useEffect(() => {
    apiFetch('/advisor').then(setData).catch((e) => setError(e.message))
  }, [])
  if (sError) return <p className="rounded-xl bg-red-50 p-4 text-sm text-danger">{sError}</p>
  if (!vData) return <p className="text-sm text-slate-500">Loading…</p>

  return (
    <div className="mx-auto max-w-4xl space-y-4">
      {!vData.HasData ? (
        <p className="rounded-xl bg-amber-50 p-4 text-sm text-warning">
          Not enough data yet. Fill in the 3 periods before go-live in{' '}
          <Link to="/settings" className="underline">
            Initial Setup
          </Link>
          , or wait until your first full period is recorded.
        </p>
      ) : (
        <>
          <p className="text-xs text-slate-500">
            Based on the average of {vData.Count} complete period{vData.Count > 1 ? 's' : ''} ({vData.Periods.join('; ')})
            {vData.Limited && <span className="ml-1 rounded bg-amber-50 px-1 text-warning">Limited data</span>}
          </p>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Card
              sLabel="Avg money in"
              nValue={vData.AvgIncome}
              sHint={
                vData.IncomeBasis?.From === 'expected'
                  ? 'your expected income (lower than your regular average) + partner'
                  : 'average regular income (salary) + partner'
              }
              sCls="text-success"
            />
            <Card sLabel="Avg routine expense" nValue={vData.AvgRoutine} sHint="without installments and one-off expenses" sCls="text-danger" />
            <Card sLabel="Avg surplus" nValue={vData.AvgSurplus} />
            <Card
              sLabel="Savings set aside"
              nValue={vData.Reserve}
              sHint={
                vData.ReserveFrom === 'goals'
                  ? `goals need this (target only ${fmt(vData.SaveTarget)})`
                  : `target, ${vSAVE_FROM[vData.SaveFrom]}${vData.GoalNeed > 0 ? ` · goals need ${fmt(vData.GoalNeed)}` : ''}`
              }
            />
            <Card sLabel="Debt ceiling" nValue={vData.Ceiling} sHint="surplus − savings: max installments / month" />
            <Card
              sLabel="Safe limit this period"
              nValue={vData.SafeLimitNow}
              sHint="room for a NEW installment"
              sCls={vData.SafeLimitNow > 0 ? 'text-accent' : 'text-danger'}
            />
            <Card sLabel="Best in 6 periods" nValue={vData.Best?.SafeLimit} sHint={vData.Best?.Label} sCls="text-accent" />
          </div>
        </>
      )}

      <MoneyNow m={vData.Money} nPlanLeft={vData.PlanLeft} />
      <EmergencyNote vEF={vData.Emergency} />

      {vData.HasData && (
        <Collapsible sTitle="Forward timeline" sSub={`${vData.Timeline.length} periods ahead · safe limit now ${fmt(vData.Timeline[0]?.SafeLimit)}`}>
          <p className="mb-2 text-xs text-slate-500">
            Per period: <b>Savings</b> set aside first · <b>Installments</b> you already have · <b>Debt ceiling</b> = avg surplus −
            savings (the most installments you can afford) · <b>Safe limit</b> = debt ceiling − existing installments (room for a new one).
          </p>
          {vData.Timeline.some((r) => r.DebtPlan > r.Ceiling) && (
            <p className="mb-2 rounded-lg bg-red-50 p-2 text-xs text-danger">
              Your existing installments are already above the debt ceiling in some periods (e.g. {fmt(vData.Timeline.find((r) => r.DebtPlan > r.Ceiling).DebtPlan)} vs{' '}
              {fmt(vData.Timeline.find((r) => r.DebtPlan > r.Ceiling).Ceiling)}). Based on your average, income does not cover routine spending +
              savings + these installments, so there is no room for a new one until some are paid off or spending goes down.
            </p>
          )}
          <TimelineTable aRows={vData.Timeline} />
          <p className="mt-2 text-xs text-slate-500">
            Safe limit = surplus − savings (target or what your goals need, whichever is higher) − existing installments
            {vData.Timeline[0]?.Penalty > 0 ? ' − overspending last period' : ''}. Goals stop counting after their deadline.
          </p>
        </Collapsible>
      )}

      <WhatIf vAdvisor={vData} />
    </div>
  )
}
