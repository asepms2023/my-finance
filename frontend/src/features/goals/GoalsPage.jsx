// =========================
// MYFFAFIN008 - SAVINGS GOALS (personal & joint, Emergency Fund, Formula H)
// Smart Savings Analyzer (opsi target 50/60/80%) menyusul di modul Budgets & Expense Cap.
// =========================
import { useCallback, useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { apiFetch } from '../../shared/api.service.js'
import { Notice } from '../../shared/AuthCard.jsx'
import { Collapsible, PagedList } from '../../shared/Collapsible.jsx'
import { formatRp } from '../../shared/money.js'
import useFocusTarget from '../../shared/useFocusTarget.js'
import GoalCard from './GoalCard.jsx'
import GoalForm from './GoalForm.jsx'

function Card({ sLabel, nValue, sHint, sCls = 'text-primary' }) {
  return (
    <div className="rounded-2xl bg-white p-4 shadow-sm">
      <p className="text-xs text-slate-500">{sLabel}</p>
      <p className={`mt-1 text-lg font-bold ${sCls}`}>{formatRp(nValue)}</p>
      {sHint && <p className="text-xs text-slate-400">{sHint}</p>}
    </div>
  )
}

export default function GoalsPage() {
  const [vData, setData] = useState(null)
  const [sError, setError] = useState('')
  const [bClosed, setClosed] = useState(false)
  const [bAdding, setAdding] = useState(false)

  const load = useCallback(() => {
    apiFetch(`/goals?includeClosed=${bClosed}`).then(setData).catch((e) => setError(e.message))
  }, [bClosed])
  useEffect(load, [load])
  useFocusTarget(Boolean(vData))
  const [vParams] = useSearchParams()
  const sFocus = vParams.get('focus')

  if (sError) return <Notice>{sError}</Notice>
  if (!vData) return <p className="text-sm text-slate-500">Loading…</p>
  const s = vData.Summary
  // Kartu terpisah: personal saya, joint, personal pasangan (hanya lihat)
  const aGroups = [
    ['mine', 'My personal goals', '', vData.Goals.filter((g) => g.Scope === 'PERSONAL' && g.IsMine)],
    ['joint', 'Joint goals', '', vData.Goals.filter((g) => g.Scope === 'JOINT')],
  ]
  const aPartner = vData.Goals.filter((g) => g.Scope === 'PERSONAL' && !g.IsMine)
  if (aPartner.length) aGroups.push(['partner', `${vData.PartnerName}'s personal goals`, 'View only · ', aPartner])

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      {!vData.GoLive && (
        <Notice sType="warn">
          Set the go-live date first (<Link to="/settings" className="underline">Initial Setup</Link>).
        </Notice>
      )}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Card sLabel="Need to save / month (my part)" nValue={s.MinSavePerMonth} sHint="all active goals with a deadline" sCls="text-warning" />
        <Card sLabel="Saved this period" nValue={s.SavedThisPeriod} sHint="deposits − withdrawals" sCls="text-success" />
        <Card sLabel="My personal goals" nValue={s.MyGoals} />
        <Card sLabel="Joint goals" nValue={s.JointGoals} />
      </div>
      <p className="text-xs text-slate-500">
        A deposit moves money into the wallet where you keep the savings (e.g. BCA → Jago) and labels it for the goal. It is
        not an expense; only a withdrawal marked &quot;Spent&quot; becomes one. My share of Emergency Funds:{' '}
        <b>{formatRp(s.MyEmergencyFund)}</b>.
      </p>

      <div className="flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-1 text-sm text-slate-600">
          <input type="checkbox" checked={bClosed} onChange={(e) => setClosed(e.target.checked)} /> Show cancelled
        </label>
        {vData.GoLive && !bAdding && (
          <button type="button" onClick={() => setAdding(true)} className="ml-auto rounded-lg bg-accent px-3 py-1.5 text-sm font-semibold text-white">
            + New goal
          </button>
        )}
      </div>
      {bAdding && (
        <section className="rounded-2xl bg-white p-5 shadow-sm">
          <GoalForm
            sPartnerName={vData.PartnerName}
            bSetupDone={vData.SetupDone}
            sGoLive={vData.GoLive}
            aWallets={vData.Wallets}
            vEFSuggest={vData.EmergencySuggest}
            onSaved={() => (setAdding(false), load())}
            onCancel={() => setAdding(false)}
          />
        </section>
      )}

      {aGroups.map(([k, sTitle, sSub, aGoals]) => {
        const bHasFocus = aGoals.some((g) => `goal-${g.GoalId}` === sFocus)
        return (
          <Collapsible key={k} sTitle={sTitle} sSub={`${sSub}${aGoals.length} goal(s)`} bForceOpen={bHasFocus}>
            <PagedList
              aItems={aGoals}
              sEmpty="No goals yet."
              bStartAll={bHasFocus}
              className="space-y-3"
              renderItem={(g) => <GoalCard key={g.GoalId} vGoal={g} vData={vData} onChanged={load} />}
            />
          </Collapsible>
        )
      })}
    </div>
  )
}
