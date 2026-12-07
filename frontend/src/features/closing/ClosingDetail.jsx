// Detail satu periode: OPEN -> 3 langkah (cek item, cocokkan saldo, tutup); CLOSED -> angka tersimpan & Reopen
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { apiFetch } from '../../shared/api.service.js'
import { fmtDate } from '../../shared/dates.js'
import FormField from '../../shared/FormField.jsx'
import { formatRp } from '../../shared/money.js'
import { useToast } from '../../shared/Toast.jsx'
import ReconcileCard from './ReconcileCard.jsx'

function Step({ n, sTitle, sState, children }) {
  const sCls = { ok: 'bg-success text-white', warn: 'bg-warning text-white' }[sState] || 'bg-slate-200 text-slate-600'
  return (
    <section className="rounded-2xl bg-white p-5 shadow-sm">
      <div className="mb-3 flex items-center gap-2">
        <span className={`flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold ${sCls}`}>{sState === 'ok' ? '✓' : n}</span>
        <h3 className="font-semibold text-primary">{sTitle}</h3>
      </div>
      {children}
    </section>
  )
}

function Checklist({ c, sCode }) {
  const nAll = c.Recurring.length + c.Splits.length + c.Bills.length
  if (!nAll) return <p className="text-sm text-success">Nothing left to confirm in this period.</p>
  return (
    <div className="space-y-3 text-sm">
      {c.Recurring.length > 0 && (
        <div>
          <p className="font-medium text-slate-700">
            {c.Recurring.length} recurring item(s) not confirmed — <span className="text-warning">will be skipped</span>
          </p>
          {c.Recurring.map((r, i) => (
            <p key={i} className="text-slate-500">
              {r.Owner} · {r.Name} · {fmtDate(r.Due)} · {formatRp(r.Amount)}
            </p>
          ))}
          <Link to={`/transactions?period=${sCode}`} className="text-xs text-accent">Confirm them first →</Link>
        </div>
      )}
      {c.Splits.length > 0 && (
        <div>
          <p className="font-medium text-slate-700">
            {c.Splits.length} split bill share(s) not confirmed — <span className="text-warning">will be skipped</span>
          </p>
          {c.Splits.map((r, i) => (
            <p key={i} className="text-slate-500">
              {r.Owner}&apos;s share from {r.From} · {r.Category} · {fmtDate(r.Date)} · {formatRp(r.Amount)}
            </p>
          ))}
          <Link to={`/transactions?period=${sCode}&type=SPLIT`} className="text-xs text-accent">Open split bills →</Link>
        </div>
      )}
      {c.Bills.length > 0 && (
        <div>
          <p className="font-medium text-slate-700">{c.Bills.length} installment bill(s) due in this period not fully paid</p>
          {c.Bills.map((r, i) => (
            <p key={i} className="text-slate-500">
              {r.Owner} · {r.Provider} {r.Seq}/{r.Tenor} · due {fmtDate(r.Due)} · left {formatRp(r.Left)}
              {r.NeedConfirm && <span className="text-warning"> · amount not confirmed</span>}
            </p>
          ))}
          <p className="text-xs text-slate-500">They stay unpaid after closing and can still be paid in a later period.</p>
          <Link to={`/installments?period=${sCode}`} className="text-xs text-accent">Open bills →</Link>
        </div>
      )}
    </div>
  )
}

const nFmt = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 0 })

function Summary({ aRows, bSaved }) {
  const aCols = [
    ['Total', 'Total money'],
    ['Debt', 'Debt left'],
    ['Net', 'Net'],
    ['Income', 'Income'],
    ['Routine', 'Routine spending'],
    ['Cap', 'Expense cap'],
    ['Deposited', 'Put into savings'],
    ['UsedPlanned', 'Used from savings (planned)'],
  ]
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-xs sm:text-sm">
        <thead>
          <tr className="text-left text-xs text-slate-500">
            <th className="py-1 font-medium">At period end (Rp)</th>
            {aRows.map((r) => (
              <th key={r.UserId} className={`py-1 pl-3 text-right align-bottom font-medium ${r.UserId === 0 ? 'text-primary' : ''}`}>{r.UserId === 0 ? 'Kita' : r.Name}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {aCols.map(([k, s]) => (
            <tr key={k} className="border-t border-slate-100">
              <td className="py-1.5 pr-1 text-slate-600">{s}</td>
              {aRows.map((r) => (
                <td key={r.UserId} className={`py-1.5 pl-3 text-right whitespace-nowrap tabular-nums ${r.UserId === 0 ? 'font-semibold text-primary' : ''}`}>{nFmt.format(r[k] ?? 0)}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-2 text-xs text-slate-500">
        {bSaved ? 'Saved when the period was closed.' : 'Preview of what will be saved. Balances are counted up to the last day of the period.'}
      </p>
    </div>
  )
}

function CloseBox({ s, onDone }) {
  const toast = useToast()
  const [bAsk, setAsk] = useState(false)
  const [bBusy, setBusy] = useState(false)
  const c = s.Checklist
  const nSkip = c.Recurring.length + c.Splits.length
  const r = s.Reconcile
  async function close() {
    setBusy(true)
    try {
      await apiFetch(`/closing/${s.Code}/close`, { sMethod: 'POST' })
      toast.success(`${s.Label} closed`)
      onDone()
    } catch (e) {
      toast.error(e.message)
      setBusy(false)
    }
  }
  if (s.CloseBlock) return <p className="rounded-xl bg-surface p-3 text-sm text-slate-600">{s.CloseBlock}.</p>
  if (!bAsk)
    return (
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" onClick={() => setAsk(true)} className="rounded-lg bg-primary px-5 py-2.5 text-sm font-semibold text-white">
          Close {s.Label}
        </button>
        {s.AutoCloseOn && <span className="text-xs text-slate-500">If nobody closes it, it closes automatically on {fmtDate(s.AutoCloseOn)}.</span>}
      </div>
    )
  return (
    <div className="space-y-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm">
      <p className="font-semibold text-slate-800">Close {s.Label}?</p>
      <ul className="list-disc space-y-1 pl-5 text-slate-700">
        <li>All transactions, transfers, bill payments, goal moves and the plan dated in this period become read-only.</li>
        {nSkip > 0 && <li>{nSkip} unconfirmed item(s) will be skipped.</li>}
        {r.Checked < r.Total && <li className="text-warning">{r.Total - r.Checked} wallet(s) not checked against the real balance.</li>}
        {r.Mismatch > 0 && <li className="text-warning">{r.Mismatch} wallet(s) don&apos;t match the real balance.</li>}
        <li>You can reopen it later (up to 3 periods back) with a reason.</li>
      </ul>
      <div className="flex gap-2">
        <button type="button" onClick={close} disabled={bBusy} className="rounded-lg bg-primary px-4 py-2 font-semibold text-white disabled:opacity-50">
          {bBusy ? 'Closing…' : 'Yes, close it'}
        </button>
        <button type="button" onClick={() => setAsk(false)} className="rounded-lg border border-slate-300 bg-white px-4 py-2">
          Cancel
        </button>
      </div>
    </div>
  )
}

function ReopenBox({ s, onDone }) {
  const toast = useToast()
  const [bOpen, setOpen] = useState(false)
  const [sReason, setReason] = useState('')
  const [bBusy, setBusy] = useState(false)
  if (s.ReopenBlock) return <p className="text-sm text-slate-500">{s.ReopenBlock}.</p>
  async function reopen(e) {
    e.preventDefault()
    setBusy(true)
    try {
      const d = await apiFetch(`/closing/${s.Code}/reopen`, { sMethod: 'POST', vBody: { reason: sReason } })
      toast.success(`Reopened ${d.Reopened.length} period(s)`)
      onDone()
    } catch (e2) {
      toast.error(e2.message)
      setBusy(false)
    }
  }
  if (!bOpen)
    return (
      <button type="button" onClick={() => setOpen(true)} className="rounded-lg border border-slate-300 px-4 py-2 text-sm">
        Reopen to correct
      </button>
    )
  return (
    <form onSubmit={reopen} noValidate className="space-y-3 rounded-xl border border-slate-200 bg-surface p-4 text-sm">
      {s.WillReopen.length > 1 && (
        <p className="text-warning">
          These periods will be reopened too, because each starts from the one before: {s.WillReopen.map((p) => p.Label).join(', ')}.
        </p>
      )}
      <FormField sLabel="Reason" value={sReason} maxLength={200} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Forgot to record a receipt" required />
      <div className="flex gap-2">
        <button type="submit" disabled={bBusy} className="rounded-lg bg-accent px-4 py-2 font-semibold text-white disabled:opacity-50">
          {bBusy ? 'Reopening…' : 'Reopen'}
        </button>
        <button type="button" onClick={() => setOpen(false)} className="rounded-lg border border-slate-300 bg-white px-4 py-2">
          Cancel
        </button>
      </div>
    </form>
  )
}

export default function ClosingDetail({ s, onChanged }) {
  if (s.Status !== 'OPEN') {
    return (
      <section className="space-y-4 rounded-2xl bg-white p-5 shadow-sm">
        <div>
          <p className="text-sm font-medium text-slate-600">
            {s.Status === 'LOCKED' ? 'Locked permanently' : s.AutoClosed ? 'Closed automatically (balances not checked)' : 'Closed'}
            {s.ClosedBy && ` by ${s.ClosedBy}`}
            {s.Closed && ` on ${fmtDate(s.Closed.slice(0, 10))}`}
          </p>
        </div>
        <Summary aRows={s.Summary} bSaved={s.SummarySaved} />
        {s.Status === 'CLOSED' && <ReopenBox s={s} onDone={onChanged} />}
      </section>
    )
  }
  const c = s.Checklist
  const r = s.Reconcile
  const nOpen = c.Recurring.length + c.Splits.length + c.Bills.length
  return (
    <div className="space-y-4">
      {s.ReopenReason && (
        <p className="rounded-xl bg-amber-50 p-3 text-sm text-warning">
          Reopened by {s.ReopenedBy}: “{s.ReopenReason}”
        </p>
      )}
      <Step n={1} sTitle="Finish what's left" sState={nOpen ? 'warn' : 'ok'}>
        <Checklist c={c} sCode={s.Code} />
      </Step>
      <Step n={2} sTitle={`Check balances (${r.Checked}/${r.Total})`} sState={r.Checked === r.Total && !r.Mismatch ? 'ok' : r.Mismatch ? 'warn' : ''}>
        <ReconcileCard key={s.Code} sCode={s.Code} vRec={r} onSaved={onChanged} />
      </Step>
      <Step n={3} sTitle={`Close ${s.Label}`}>
        <Summary aRows={s.Summary} bSaved={false} />
        <div className="mt-4">
          <CloseBox s={s} onDone={onChanged} />
        </div>
      </Step>
    </div>
  )
}
