// Satu goal: progres, kebutuhan per bulan (Formula H), setor / tarik, riwayat
import { useState } from 'react'
import { apiFetch } from '../../shared/api.service.js'
import { fmtDate } from '../../shared/dates.js'
import { formatRp } from '../../shared/money.js'
import { useToast } from '../../shared/Toast.jsx'
import VoidAction from '../../shared/VoidAction.jsx'
import GoalForm from './GoalForm.jsx'
import GoalMoveForm from './GoalMoveForm.jsx'
import NoteText from '../../shared/NoteText.jsx'

function moveLabel(x) {
  const sHold = x.HoldWallet || '?'
  if (x.Direction === 'IN') return x.Wallet ? `${x.Wallet} → ${sHold}` : `kept in ${sHold}`
  if (x.Mode === 'SPENT') return `spent from ${sHold}${x.Category ? ` (${x.Category})` : ''}`
  if (x.Mode === 'KEEP') return `released, stays in ${sHold}`
  return x.HoldWallet ? `${sHold} → ${x.Wallet}` : `to ${x.Wallet}`
}

export default function GoalCard({ vGoal, vData, onChanged }) {
  const toast = useToast()
  const [sMode, setMode] = useState('') // '' | 'deposit' | 'withdraw' | 'edit' | 'history'
  const [aHist, setHist] = useState(null)
  const g = vGoal

  const done = () => {
    setMode('')
    setHist(null)
    onChanged()
  }
  const openHistory = () => {
    if (sMode === 'history') return setMode('')
    setMode('history')
    apiFetch(`/goals/${g.GoalId}/history`).then((d) => setHist(d.Entries)).catch(() => setHist([]))
  }
  async function setStatus(sStatus) {
    try {
      await apiFetch(`/goals/${g.GoalId}/status`, { sMethod: 'POST', vBody: { status: sStatus } })
      toast.success(`Goal ${sStatus === 'ACTIVE' ? 'reactivated' : sStatus.toLowerCase()}`)
      done()
    } catch (vErr) {
      toast.error(vErr.message)
    }
  }

  if (sMode === 'edit') {
    return (
      <GoalForm vGoal={g} sPartnerName={vData.PartnerName} bSetupDone vEFSuggest={vData.EmergencySuggest} onSaved={done} onCancel={() => setMode('')} />
    )
  }

  return (
    <div id={`goal-${g.GoalId}`} className={`rounded-xl border border-slate-200 p-4 ${g.Status !== 'ACTIVE' ? 'opacity-60' : ''}`}>
      <div className="flex flex-wrap items-start gap-2">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold text-slate-800">{g.Name}</span>
            <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${g.Scope === 'JOINT' ? 'bg-blue-50 text-accent' : 'bg-slate-100 text-slate-600'}`}>
              {g.Scope === 'JOINT' ? 'Joint' : `Personal · ${g.Owner}`}
            </span>
            {g.Emergency && <span className="rounded-full bg-amber-50 px-2 py-0.5 text-xs font-semibold text-warning">Emergency Fund</span>}
            {g.Status !== 'ACTIVE' && <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600">{g.Status}</span>}
          </div>
          <p className="text-xs text-slate-500">
            Target {formatRp(g.Target)}
            {g.Deadline && ` · by ${g.Deadline} (${g.MonthsLeft} month${g.MonthsLeft > 1 ? 's' : ''} left)`}
            {g.Scope === 'JOINT' && ` · ${g.Shares.map((s) => `${s.Name} ${s.Pct}%`).join(' / ')}`}
          </p>
        </div>
        <div className="text-right">
          <p className="font-bold text-primary">{formatRp(g.Balance)}</p>
          <p className="text-xs text-slate-500">{g.Pct}%</p>
        </div>
      </div>
      <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-100">
        <div className="h-full bg-success" style={{ width: `${g.Pct}%` }} />
      </div>
      {g.NeedPerMonth !== null && g.Status === 'ACTIVE' && (
        <p className="mt-1 text-xs text-slate-600">
          Save {formatRp(g.NeedPerMonth)}/month to reach it
          {g.Scope === 'JOINT' && ` · your part ${formatRp(g.MyNeedPerMonth)}`}
        </p>
      )}

      {g.Holdings.length > 0 && (
        <p className="mt-1 text-xs text-slate-500">
          Kept in: {g.Holdings.map((h) => `${h.Wallet}${g.Scope === 'JOINT' ? ` (${h.Owner})` : ''} ${formatRp(h.Amount)}`).join(' · ')}
        </p>
      )}

      <div className="mt-2 flex flex-wrap items-center gap-3 text-sm">
        <button type="button" onClick={openHistory} className="text-accent hover:underline">
          {sMode === 'history' ? 'Hide history' : 'History'}
        </button>
        {g.CanEdit && g.Status !== 'CANCELLED' && (
          <>
            <button type="button" onClick={() => setMode('edit')} className="text-accent hover:underline">Edit</button>
            {g.Status === 'ACTIVE' ? (
              <button type="button" onClick={() => setStatus('DONE')} className="text-slate-500 hover:underline">Mark done</button>
            ) : (
              <button type="button" onClick={() => setStatus('ACTIVE')} className="text-slate-500 hover:underline">Reactivate</button>
            )}
            <button type="button" onClick={() => setStatus('CANCELLED')} className="text-slate-500 hover:underline">Cancel goal</button>
            <span className="ml-auto flex gap-2">
              <button type="button" onClick={() => setMode('withdraw')} className="rounded-lg border border-slate-300 px-3 py-1 text-slate-700">
                Withdraw
              </button>
              <button type="button" onClick={() => setMode('deposit')} className="rounded-lg bg-success px-3 py-1 font-semibold text-white">
                Deposit
              </button>
            </span>
          </>
        )}
      </div>

      {(sMode === 'deposit' || sMode === 'withdraw') && (
        <GoalMoveForm vGoal={g} sDir={sMode} aWallets={vData.Wallets} aCategories={vData.Categories} vOutlook={vData.Outlook} onDone={done} onCancel={() => setMode('')} />
      )}
      {sMode === 'history' && (
        <ul className="mt-2 space-y-1 border-l-2 border-slate-100 pl-3 text-xs text-slate-600">
          {!aHist && <li>Loading…</li>}
          {aHist?.length === 0 && <li>No deposits yet.</li>}
          {aHist?.map((x) => (
            <li key={x.TrxId} className={`flex flex-wrap items-center gap-2 ${x.Status === 'VOID' ? 'opacity-50' : ''}`}>
              <span className={x.Direction === 'IN' ? 'text-success' : 'text-danger'}>
                {x.Direction === 'IN' ? '+' : '−'}
                {formatRp(x.Amount)}
              </span>
              <span>
                {fmtDate(x.Date)} · {x.By}
                {' · '}
                {moveLabel(x)}
                {x.Historic && ' · before go-live'}
                {x.Status === 'VOID' && ' · VOID'}
                <NoteText sText={x.Note} bBlock />
                {x.Status === 'VOID' && <NoteText sText={x.VoidReason} sLabel="Void reason" bBlock />}
              </span>
              {x.CanVoid && (
                <span className="ml-auto">
                  <VoidAction sPath={`/goals/entries/${x.TrxId}/void`} sSuccess="Entry voided" onDone={done} />
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
