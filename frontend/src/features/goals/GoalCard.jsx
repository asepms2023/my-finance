// Satu goal: progres, kebutuhan per bulan (Formula H), setor / tarik, riwayat
import { useEffect, useState } from 'react'
import { useSticky } from '../../shared/sticky.js'
import { fetchFresh, peek } from '../../shared/swr.js'
import { Link } from 'react-router-dom'
import { apiFetch } from '../../shared/api.service.js'
import { fmtDate } from '../../shared/dates.js'
import { formatRp } from '../../shared/money.js'
import { useToast } from '../../shared/Toast.jsx'
import VoidAction from '../../shared/VoidAction.jsx'
import GoalForm from './GoalForm.jsx'
import GoalMoveForm from './GoalMoveForm.jsx'
import NoteText from '../../shared/NoteText.jsx'
import { t, pl } from '../../i18n/index.js'
import Sheet from '../../shared/Sheet.jsx'

function moveLabel(x) {
  const sHold = x.HoldWallet || '?'
  if (x.Direction === 'IN') return x.Wallet ? `${x.Wallet} → ${sHold}` : t('keptInHold', { hold: sHold })
  if (x.Mode === 'SPENT') return t('spentFromHoldV2', { hold: sHold, v2: x.Category ? ` (${x.Category})` : '' })
  if (x.Mode === 'KEEP') return t('releasedStaysInHold', { hold: sHold })
  return x.HoldWallet ? `${sHold} → ${x.Wallet}` : t('toWallet', { wallet: x.Wallet })
}

// [judul, isi, tombol] konfirmasi ubah status goal
const vCONFIRM = {
  CANCELLED: ['confirmCancelGoalT', 'confirmCancelGoalB', 'cancelGoal'],
  DONE: ['confirmDoneGoalT', 'confirmDoneGoalB', 'markDone'],
  ACTIVE: ['confirmReactGoalT', 'confirmReactGoalB', 'reactivate'],
}

export default function GoalCard({ vGoal, vData, onChanged }) {
  const toast = useToast()
  const [sMode, setMode] = useState('') // '' | 'deposit' | 'withdraw' | 'edit'
  const g = vGoal
  const sHistPath = `/goals/${g.GoalId}/history`
  // riwayat terbuka/tertutup diingat selama aplikasi terbuka; isinya tampil langsung dari data terakhir
  const [bHist, setHistOpen] = useSticky(`goal.hist.${g.GoalId}`, false)
  const [aHist, setHist] = useState(() => peek(sHistPath)?.Entries ?? null)
  useEffect(() => {
    if (bHist) fetchFresh(sHistPath, (d) => setHist(d.Entries), () => setHist((a) => a ?? []))
  }, [bHist, sHistPath])
  const [sConfirm, setConfirm] = useState('')

  const done = () => {
    setMode('')
    if (bHist) fetchFresh(sHistPath, (d) => setHist(d.Entries))
    onChanged()
  }
  const openHistory = () => setHistOpen(!bHist)
  async function setStatus(sStatus) {
    try {
      await apiFetch(`/goals/${g.GoalId}/status`, { sMethod: 'POST', vBody: { status: sStatus } })
      toast.success(t('goalV1', { v1: sStatus === 'ACTIVE' ? t('goalReactivated') : sStatus === 'DONE' ? t('goalDone') : t('goalCancelled') }))
      done()
    } catch (vErr) {
      toast.error(vErr.message)
    }
  }

  return (
    <div id={`goal-${g.GoalId}`} className={`rounded-xl border border-line p-4 ${g.Status !== 'ACTIVE' ? 'opacity-60' : ''}`}>
      <div className="flex flex-wrap items-start gap-2">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold text-ink">{g.Name}</span>
            <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${g.Scope === 'JOINT' ? 'bg-info-soft text-link' : 'bg-sunken text-muted'}`}>
              {g.Scope === 'JOINT' ? t('joint') : t('personalOwner', { owner: g.Owner })}
            </span>
            {g.Emergency && <span className="rounded-full bg-warning-soft px-2 py-0.5 text-xs font-semibold text-warning">{t('emergencyFund3')}</span>}
            {g.Status !== 'ACTIVE' && <span className="rounded-full bg-sunken px-2 py-0.5 text-xs text-muted">{g.Status}</span>}
          </div>
          <p className="text-xs text-muted">
            {g.HasItems ? `${t('totalBudget')} ${formatRp(g.Target)} · ${t('targetStart')} ${formatRp(g.TargetStart)}` : `${t('target')} ${formatRp(g.Target)}`}
            {g.Deadline && t('byDeadlineMonthsleftMonthV3Left', { deadline: g.Deadline, monthsLeft: g.MonthsLeft, v3: pl(g.MonthsLeft) })}
            {g.Scope === 'JOINT' && ` · ${g.Shares.map((s) => `${s.Name} ${s.Pct}%`).join(' / ')}`}
          </p>
        </div>
        <div className="text-right">
          <p className="font-bold text-heading">{formatRp(g.Balance)}</p>
          <p className="text-xs text-muted">{g.Pct}%</p>
        </div>
      </div>
      <div className="mt-2 h-2 overflow-hidden rounded-full bg-sunken">
        <div className="h-full bg-success" style={{ width: `${g.Pct}%` }} />
      </div>
      {g.NeedPerMonth !== null && g.Status === 'ACTIVE' && (
        <p className="mt-1 text-xs text-muted">
          {t('save')} {formatRp(g.NeedPerMonth)}{t('monthToReachIt')}
          {g.Scope === 'JOINT' && t('yourPartV1', { v1: formatRp(g.MyNeedPerMonth) })}
        </p>
      )}

      {g.Holdings.length > 0 && (
        <p className="mt-1 text-xs text-muted">
          {t('keptIn')} {g.Holdings.map((h) => `${h.Wallet}${g.Scope === 'JOINT' ? ` (${h.Owner})` : ''} ${formatRp(h.Amount)}`).join(' · ')}
        </p>
      )}

      <div className="mt-2 flex flex-wrap items-center gap-3 text-sm">
        <Link to={`/savings/${g.GoalId}`} className="font-semibold text-link hover:underline">
          {g.HasItems ? t('openBudgetDetail') : t('addCostItems')} →
        </Link>
        <button type="button" onClick={openHistory} className="text-link hover:underline">
          {bHist ? t('hideHistory') : t('history')}
        </button>
        {g.CanEdit && g.Status === 'CANCELLED' && (
          <button type="button" onClick={() => setConfirm('ACTIVE')} className="text-link hover:underline">{t('reactivate')}</button>
        )}
        {g.CanEdit && g.Status !== 'CANCELLED' && (
          <>
            <button type="button" onClick={() => setMode('edit')} className="text-link hover:underline">{t('edit')}</button>
            {g.Status === 'ACTIVE' ? (
              <button type="button" onClick={() => setConfirm('DONE')} className="text-muted hover:underline">{t('markDone')}</button>
            ) : (
              <button type="button" onClick={() => setStatus('ACTIVE')} className="text-muted hover:underline">{t('reactivate')}</button>
            )}
            <button type="button" onClick={() => setConfirm('CANCELLED')} className="text-muted hover:underline">{t('cancelGoal')}</button>
            <span className="ml-auto flex gap-2">
              <button type="button" onClick={() => setMode('withdraw')} className="btn btn-sm">
                {t('withdraw')}
              </button>
              <button type="button" onClick={() => setMode('deposit')} className="btn btn-success btn-sm">
                {t('deposit')}
              </button>
            </span>
          </>
        )}
      </div>

      {sMode === 'edit' && (
        <Sheet sTitle={t('sheetEditGoal')} onClose={() => setMode('')} sWidth="sm:max-w-xl" bStatic>
          <GoalForm vGoal={g} sPartnerName={vData.PartnerName} bSetupDone vEFSuggest={vData.EmergencySuggest} onSaved={done} onCancel={() => setMode('')} />
        </Sheet>
      )}
      {sConfirm && (
        <Sheet sTitle={t(vCONFIRM[sConfirm][0])} onClose={() => setConfirm('')} sWidth="sm:max-w-sm">
          <p className="text-sm text-muted">{t(vCONFIRM[sConfirm][1], { name: g.Name })}</p>
          <div className="mt-4 flex justify-end gap-2">
            <button type="button" className="btn" onClick={() => setConfirm('')}>{t('cancel')}</button>
            <button
              type="button"
              className={`btn ${sConfirm === 'CANCELLED' ? 'btn-danger' : 'btn-primary'}`}
              onClick={() => {
                const s = sConfirm
                setConfirm('')
                setStatus(s)
              }}
            >
              {t(vCONFIRM[sConfirm][2])}
            </button>
          </div>
        </Sheet>
      )}
      {(sMode === 'deposit' || sMode === 'withdraw') && (
        <Sheet sTitle={`${sMode === 'deposit' ? t('deposit') : t('withdraw')} · ${g.Name}`} onClose={() => setMode('')}>
          <GoalMoveForm vGoal={g} sDir={sMode} aWallets={vData.Wallets} aCategories={vData.Categories} vOutlook={vData.Outlook} onDone={done} onCancel={() => setMode('')} />
        </Sheet>
      )}
      {bHist && (
        <ul className="mt-2 space-y-1 border-l-2 border-line pl-3 text-xs text-muted">
          {!aHist && <li>{t('loading')}</li>}
          {aHist?.length === 0 && <li>{t('noDepositsYet')}</li>}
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
                {x.Historic && t('beforeGoLive')}
                {x.Status === 'VOID' && ' · VOID'}
                <NoteText sText={x.Note} bBlock />
                {x.Status === 'VOID' && <NoteText sText={x.VoidReason} sLabel={t('voidReason')} bBlock />}
              </span>
              {x.CanVoid && (
                <span className="ml-auto">
                  <VoidAction sPath={`/goals/entries/${x.TrxId}/void`} sSuccess={t('entryVoided')} onDone={done} />
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
