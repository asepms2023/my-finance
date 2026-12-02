// Split bill di halaman Income & Expense:
// - Kotak masuk: porsi dari pasangan yang menunggu Confirm (pilih dompet) / Reject
// - Saldo antar pasangan + Settle up
// - Daftar split periode ini (Edit / Void oleh pembuat, Reject oleh pasangan)
import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { apiFetch } from '../../shared/api.service.js'
import { fmtDate } from '../../shared/dates.js'
import { formatRp } from '../../shared/money.js'
import { useToast } from '../../shared/Toast.jsx'
import VoidAction from '../../shared/VoidAction.jsx'
import SplitBalanceBanner from './SplitBalanceBanner.jsx'
import SplitForm from './SplitForm.jsx'

const vSTATE_CLS = {
  WAITING: 'bg-amber-50 text-warning',
  UNPAID: 'bg-amber-50 text-warning',
  DONE: 'bg-green-50 text-success',
  REJECTED: 'bg-red-50 text-danger',
  VOID: 'bg-slate-100 text-slate-500',
}
const aFILTERS = [
  ['ALL', 'All'],
  ['ACTION', 'Needs action'],
  ['DONE', 'Settled'],
  ['REJECTED', 'Rejected'],
  ['VOID', 'Void'],
]

function stateLabel(v) {
  const sOther = v.IsMine ? v.Partner : v.Creator
  if (v.State === 'WAITING') return v.IsMine ? `waiting for ${v.Partner} to confirm` : 'waiting for you to confirm'
  if (v.State === 'UNPAID') return v.IsMine ? `${v.Partner} hasn't paid back ${formatRp(v.Unpaid)}` : `you haven't paid back ${formatRp(v.Unpaid)}`
  if (v.State === 'REJECTED') return v.IsMine ? `rejected by ${v.Partner}` : 'rejected by you'
  if (v.State === 'VOID') return 'void'
  return v.Mode === 'ONEPAYS' ? 'paid back' : `confirmed by ${v.IsMine ? sOther : 'you'}`
}

const fmtTime = (s) => new Date(s).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' })

function ReminderButton({ vRem, sPartner, onDone }) {
  const toast = useToast()
  const [bBusy, setBusy] = useState(false)
  if (!vRem || (vRem.Pending === 0 && !(vRem.Owed > 0))) return null
  async function send() {
    setBusy(true)
    try {
      await apiFetch('/splits/remind', { sMethod: 'POST' })
      toast.success(`Reminder emailed to ${sPartner}`)
      onDone()
    } catch (vErr) {
      toast.error(vErr.message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="flex flex-wrap items-center justify-end gap-2 text-xs text-slate-500">
      {vRem.LastSent && (
        <span>
          Last reminder {fmtTime(vRem.LastSent)} · {vRem.SentRecently}/{vRem.Max} in the last 6 hours
        </span>
      )}
      <button
        type="button"
        disabled={!vRem.CanRemind || bBusy}
        title={vRem.Reason || ''}
        onClick={send}
        className="rounded-lg border border-accent px-3 py-1.5 font-semibold text-accent disabled:border-slate-300 disabled:text-slate-400"
      >
        ✉ {bBusy ? 'Sending…' : `Remind ${sPartner} by email`}
      </button>
      {!vRem.CanRemind && vRem.Reason && (
        <span className="w-full text-right">
          {vRem.NextAt ? `Limit reached (${vRem.Max} emails in 6 hours). You can send again at ${fmtTime(vRem.NextAt)}.` : vRem.Reason}
        </span>
      )}
    </div>
  )
}

function InboxRow({ v, aWallets, onDone }) {
  const toast = useToast()
  const [sWallet, setWallet] = useState(aWallets[0] ? String(aWallets[0].WalletId) : '')
  const [bBusy, setBusy] = useState(false)
  async function confirm() {
    setBusy(true)
    try {
      await apiFetch(`/splits/${v.SplitId}/confirm`, { sMethod: 'POST', vBody: { walletId: Number(sWallet) || null } })
      toast.success('Share confirmed')
      onDone()
    } catch (vErr) {
      toast.error(vErr.message)
      setBusy(false)
    }
  }
  return (
    <li className="py-3">
      <div className="flex flex-wrap items-baseline gap-2">
        <span className="font-medium text-danger">{v.Category}</span>
        <span className="text-xs text-slate-500">
          {fmtDate(v.Date)} · from {v.Creator} · total {formatRp(v.Total)}
          {v.Note && ` · ${v.Note}`}
        </span>
        <span className="ml-auto font-semibold text-danger">−{formatRp(v.MyShare)}</span>
      </div>
      <div className="mt-2 flex flex-wrap items-center justify-end gap-2 text-sm">
        <select value={sWallet} onChange={(e) => setWallet(e.target.value)} className="rounded-lg border border-slate-300 bg-white px-2 py-1.5">
          {aWallets.map((w) => (
            <option key={w.WalletId} value={w.WalletId}>
              {w.Name} ({formatRp(w.Balance)})
            </option>
          ))}
        </select>
        <VoidAction sPath={`/splits/${v.SplitId}/reject`} sLabel="Reject" sConfirm="Confirm reject" sSuccess="Share rejected" onDone={onDone} />
        <button type="button" disabled={bBusy} onClick={confirm} className="rounded-lg bg-accent px-3 py-1.5 font-semibold text-white disabled:opacity-50">
          Confirm
        </button>
      </div>
    </li>
  )
}

function SplitRow({ v, vOptions, onDone }) {
  const [bEdit, setEdit] = useState(false)
  if (bEdit) return <li className="py-3"><SplitForm vOptions={vOptions} sPartner={v.Partner} vItem={v} onSaved={() => (setEdit(false), onDone())} onCancel={() => setEdit(false)} /></li>
  return (
    <li id={`split-${v.SplitId}`} className={`py-3 ${v.Status === 'VOID' ? 'opacity-50' : ''}`}>
      <div className="flex flex-wrap items-baseline gap-2">
        <span className="font-medium text-slate-800">{v.Category}</span>
        <span className={`rounded-full px-2 py-0.5 text-xs ${vSTATE_CLS[v.State] || ''}`}>{stateLabel(v)}</span>
        <span className="ml-auto font-semibold text-slate-800">{formatRp(v.Total)}</span>
      </div>
      <p className="text-xs text-slate-500">
        {fmtDate(v.Date)} · {v.Mode === 'ONEPAYS' ? `${v.Creator} paid in full` : 'each pays own share'} · {v.Creator}{' '}
        {formatRp(v.CreatorShare)} / {v.Partner} {formatRp(v.PartnerShare)}
        {v.Wallet && ` · from ${v.Wallet}`}
        {v.RejectReason && ` · rejected: ${v.RejectReason}`}
        {v.Note && ` · ${v.Note}`}
      </p>
      {(v.CanEdit || v.CanReject) && (
        <div className="mt-1 flex justify-end gap-3 text-sm">
          {v.CanEdit && (
            <>
              <button type="button" onClick={() => setEdit(true)} className="text-accent hover:underline">
                Edit
              </button>
              <VoidAction sPath={`/splits/${v.SplitId}/void`} sSuccess="Split bill voided" onDone={onDone} />
            </>
          )}
          {v.CanReject && <VoidAction sPath={`/splits/${v.SplitId}/reject`} sLabel="Reject" sConfirm="Confirm reject" sSuccess="Share rejected" onDone={onDone} />}
        </div>
      )}
    </li>
  )
}

export default function SplitSection({ sPeriod, vOptions, nVersion, onChanged }) {
  const [vParams] = useSearchParams()
  const [vData, setData] = useState(null)
  const [nLocal, setLocal] = useState(0)
  const [sOwnPeriod, setOwnPeriod] = useState('') // '' = ikuti periode halaman
  const [sState, setState] = useState('ALL')
  const sUse = sOwnPeriod || sPeriod
  useEffect(() => {
    if (!sUse) return
    apiFetch(`/splits?period=${sUse}&state=${sState}`).then(setData).catch(() => setData(null))
  }, [sUse, sState, nVersion, nLocal])
  if (!vData) return null
  const bAnySplit = vData.Items.length > 0 || sState !== 'ALL' || sOwnPeriod !== '' || vData.Balance.Direction !== 'SETTLED'
  const done = () => (setLocal((n) => n + 1), onChanged())
  const aWallets = vOptions?.Wallets || []

  return (
    <>
      {vData.Inbox.length > 0 && (
        <section className="rounded-2xl bg-white p-5 shadow-sm">
          <h3 className="text-base font-semibold text-primary">
            Split bills to confirm <span className="ml-1 rounded-full bg-warning px-2 text-xs text-white">{vData.Inbox.length}</span>
          </h3>
          <p className="text-xs text-slate-500">Your share of bills your partner recorded. Your wallet changes only after you confirm.</p>
          <ul className="divide-y divide-slate-100">
            {vData.Inbox.map((v) => (
              <InboxRow key={v.SplitId} v={v} aWallets={aWallets} onDone={done} />
            ))}
          </ul>
        </section>
      )}
      <SplitBalanceBanner vBalance={vData.Balance} onChanged={done} />
      {bAnySplit && (
        <details className="rounded-2xl bg-white shadow-sm" open={vParams.get('splits') === '1' || vData.Reminder?.Pending > 0}>
          <summary className="cursor-pointer px-5 py-3 text-sm">
            <span className="font-semibold text-primary">Split bills</span>
            <span className="ml-2 text-xs text-slate-500">{vData.Items.length}</span>
          </summary>
          <div className="space-y-2 px-5">
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={sOwnPeriod || sPeriod}
                onChange={(e) => setOwnPeriod(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm"
                aria-label="Split bill period"
              >
                <option value="ALL">All periods</option>
                {vData.Periods.map((p) => (
                  <option key={p.Code} value={p.Code}>
                    {p.Label}
                    {p.IsCurrent ? ' (current)' : ''}
                  </option>
                ))}
              </select>
              <div className="flex flex-wrap gap-1">
                {aFILTERS.map(([k, s]) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setState(k)}
                    className={`rounded-full px-3 py-1 text-xs ${sState === k ? 'bg-primary text-white' : 'border border-slate-300 bg-white text-slate-600'}`}
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>
            <ReminderButton vRem={vData.Reminder} sPartner={vData.Balance.PartnerName} onDone={done} />
            {vData.Items.length === 0 && <p className="py-2 text-sm text-slate-500">No split bills match this filter.</p>}
          </div>
          <ul className="divide-y divide-slate-100 px-5 pb-3">
            {vData.Items.map((v) => (
              <SplitRow key={v.SplitId} v={v} vOptions={vOptions} onDone={done} />
            ))}
          </ul>
        </details>
      )}
    </>
  )
}
