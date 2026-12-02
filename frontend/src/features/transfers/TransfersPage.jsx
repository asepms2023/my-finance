// =========================
// MYFFAFIN003 - TRANSFERS
// SELF (antar-dompet sendiri, tarik tunai, bayar kartu kredit) & PARTNER (ke dompet pasangan)
// Transfer tidak diedit: Void lalu buat ulang. Penerima transfer PARTNER juga bisa Void.
// =========================
import { useCallback, useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { apiFetch } from '../../shared/api.service.js'
import { Notice } from '../../shared/AuthCard.jsx'
import { fmtDate, todayWib } from '../../shared/dates.js'
import FormField from '../../shared/FormField.jsx'
import MoneyInput from '../../shared/MoneyInput.jsx'
import { formatRp } from '../../shared/money.js'
import PeriodSelect from '../../shared/PeriodSelect.jsx'
import useFocusTarget from '../../shared/useFocusTarget.js'
import { useToast } from '../../shared/Toast.jsx'
import VoidAction from '../../shared/VoidAction.jsx'

function TransferForm({ vData, sDefaultDate, onSaved, onCancel }) {
  const toast = useToast()
  const aSources = vData.MyWallets.filter((w) => w.Type !== 'CREDIT')
  const [vForm, setForm] = useState({
    type: 'SELF',
    fromWalletId: aSources[0] ? String(aSources[0].WalletId) : '',
    toWalletId: '',
    amount: '',
    fee: '',
    date: sDefaultDate,
    note: '',
  })
  const [bBusy, setBusy] = useState(false)
  const set = (sKey) => (vVal) => setForm((v) => ({ ...v, [sKey]: vVal?.target ? vVal.target.value : vVal }))

  const aTargets =
    vForm.type === 'SELF'
      ? vData.MyWallets.filter((w) => String(w.WalletId) !== vForm.fromWalletId)
      : vData.PartnerWallets
  const vTarget = aTargets.find((w) => String(w.WalletId) === vForm.toWalletId)

  async function submit(e) {
    e.preventDefault()
    setBusy(true)
    try {
      const vRes = await apiFetch('/transfers', {
        sMethod: 'POST',
        vBody: {
          type: vForm.type,
          fromWalletId: Number(vForm.fromWalletId) || null,
          toWalletId: Number(vForm.toWalletId) || null,
          amount: vForm.amount || '0',
          fee: vForm.fee || '0',
          date: vForm.date,
          note: vForm.note,
        },
      })
      toast.success('Transfer saved')
      vRes.Warnings?.forEach((s) => toast.info(s))
      onSaved()
    } catch (vErr) {
      toast.error(vErr.message)
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-3 rounded-xl border border-slate-200 bg-surface p-4">
      <div className="flex gap-2">
        {[
          ['SELF', 'Between my wallets'],
          ['PARTNER', `To ${vData.PartnerName || 'partner'}`],
        ].map(([k, s]) => (
          <button
            key={k}
            type="button"
            disabled={k === 'PARTNER' && !vData.PartnerName}
            onClick={() => setForm((v) => ({ ...v, type: k, toWalletId: '' }))}
            className={`flex-1 rounded-lg py-2 text-sm font-semibold ${
              vForm.type === k ? 'bg-primary text-white' : 'border border-slate-300 bg-white text-slate-600'
            }`}
          >
            {s}
          </button>
        ))}
      </div>

      <MoneyInput sLabel="Amount" sValue={vForm.amount} onChange={set('amount')} autoFocus />

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block">
          <span className="text-sm font-medium text-slate-700">From</span>
          <select
            value={vForm.fromWalletId}
            onChange={(e) => setForm((v) => ({ ...v, fromWalletId: e.target.value, toWalletId: '' }))}
            className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5"
          >
            {aSources.map((w) => (
              <option key={w.WalletId} value={w.WalletId}>
                {w.Name} ({formatRp(w.Balance)})
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="text-sm font-medium text-slate-700">To</span>
          <select
            value={vForm.toWalletId}
            onChange={set('toWalletId')}
            className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5"
          >
            <option value="">Choose…</option>
            {aTargets.map((w) => (
              <option key={w.WalletId} value={w.WalletId}>
                {w.Name}
                {w.Type === 'CREDIT' ? ' (credit card)' : ''}
                {w.Balance !== undefined ? ` (${formatRp(w.Balance)})` : ''}
              </option>
            ))}
          </select>
        </label>
      </div>
      {vTarget?.Type === 'CREDIT' && vTarget.Balance < 0 && (
        <p className="text-xs text-slate-600">
          Card bill: <b>{formatRp(-vTarget.Balance)}</b>.{' '}
          <button
            type="button"
            className="text-accent underline"
            onClick={() => setForm((v) => ({ ...v, amount: String(-vTarget.Balance) }))}
          >
            Pay full bill
          </button>
        </p>
      )}

      <div className="grid gap-3 sm:grid-cols-3">
        <MoneyInput sLabel="Fee (optional)" sValue={vForm.fee} onChange={set('fee')} sHint="e.g. BI-FAST 2.500" />
        <FormField sLabel="Date" type="date" value={vForm.date} max={todayWib()} onChange={set('date')} />
        <FormField sLabel="Note (optional)" value={vForm.note} maxLength={200} onChange={set('note')} />
      </div>

      <div className="flex gap-2">
        <button
          type="submit"
          disabled={bBusy}
          className="rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
        >
          {bBusy ? 'Saving…' : 'Save'}
        </button>
        <button type="button" onClick={onCancel} className="rounded-lg border border-slate-300 px-4 py-2 text-sm">
          Cancel
        </button>
      </div>
    </form>
  )
}

const vTYPE = {
  SELF: 'bg-slate-100 text-slate-600',
  PARTNER: 'bg-blue-50 text-accent',
  SETTLE: 'bg-amber-50 text-warning',
}

export default function TransfersPage() {
  const [vParams] = useSearchParams()
  const [sPeriod, setPeriod] = useState(vParams.get('period') || '')
  const [bVoid, setVoid] = useState(false)
  const [vData, setData] = useState(null)
  const [sError, setError] = useState('')
  const [bAdding, setAdding] = useState(false)

  const load = useCallback(() => {
    const sQ = new URLSearchParams({ includeVoid: bVoid })
    if (sPeriod) sQ.set('period', sPeriod)
    apiFetch(`/transfers?${sQ}`)
      .then((d) => {
        setData(d)
        setError('')
      })
      .catch((e) => setError(e.message))
  }, [sPeriod, bVoid])

  useEffect(load, [load])
  useFocusTarget(Boolean(vData))

  if (sError) return <Notice>{sError}</Notice>
  if (!vData) return <p className="text-sm text-slate-500">Loading…</p>

  const sDefaultDate = vData.PeriodInfo && todayWib() > vData.PeriodInfo.End ? vData.PeriodInfo.End : todayWib()

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      {(!vData.GoLive || vData.MyWallets.length === 0) && (
        <Notice sType="warn">
          Set the go-live date and add wallets first (
          <Link to="/settings" className="underline">
            Initial Setup
          </Link>
          ).
        </Notice>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <PeriodSelect aPeriods={vData.Periods} sValue={vData.Period} onChange={setPeriod} />
        <label className="flex items-center gap-1 text-sm text-slate-600">
          <input type="checkbox" checked={bVoid} onChange={(e) => setVoid(e.target.checked)} /> Show void
        </label>
      </div>

      {vData.PartnerName && (
        <div className="grid grid-cols-3 gap-3">
          <div className="rounded-2xl bg-white p-4 shadow-sm">
            <p className="text-xs text-slate-500">Sent to {vData.PartnerName}</p>
            <p className="mt-1 font-bold text-danger">{formatRp(vData.Summary.SentToPartner)}</p>
          </div>
          <div className="rounded-2xl bg-white p-4 shadow-sm">
            <p className="text-xs text-slate-500">Received from {vData.PartnerName}</p>
            <p className="mt-1 font-bold text-success">{formatRp(vData.Summary.ReceivedFromPartner)}</p>
          </div>
          <div className="rounded-2xl bg-white p-4 shadow-sm">
            <p className="text-xs text-slate-500">Net with {vData.PartnerName} (received − sent)</p>
            <p className="mt-1 font-bold text-primary">{formatRp(vData.Summary.PartnerNet, { bSign: true })}</p>
          </div>
        </div>
      )}

      <section className="rounded-2xl bg-white p-5 shadow-sm">
        <div className="flex items-center gap-3">
          <h3 className="text-base font-semibold text-primary">Transfers</h3>
          {vData.CanAdd && vData.MyWallets.some((w) => w.Type !== 'CREDIT') && !bAdding && (
            <button
              type="button"
              onClick={() => setAdding(true)}
              className="ml-auto rounded-lg bg-accent px-3 py-1.5 text-sm font-semibold text-white"
            >
              + New transfer
            </button>
          )}
        </div>
        {vData.StartsOn && (
          <p className="mt-2 text-sm text-warning">Recording starts on {fmtDate(vData.StartsOn)} (go-live).</p>
        )}
        <p className="mt-1 text-xs text-slate-500">
          Pay a credit card = transfer from your bank to the card. Transfers cannot be edited: void and create again.
        </p>

        {bAdding && (
          <div className="mt-3">
            <TransferForm
              vData={vData}
              sDefaultDate={sDefaultDate}
              onSaved={() => (setAdding(false), load())}
              onCancel={() => setAdding(false)}
            />
          </div>
        )}

        {vData.Items.length === 0 && <p className="mt-4 text-sm text-slate-500">No transfers in this period.</p>}
        <ul className="mt-2 divide-y divide-slate-100">
          {vData.Items.map((v) => (
            <li key={v.TransferId} id={`trf-${v.TransferId}`} className={`py-3 ${v.Status === 'VOID' ? 'opacity-50' : ''}`}>
              <div className="flex items-start gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium text-slate-800">
                      {v.From} → {v.To}
                    </span>
                    <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${vTYPE[v.Type]}`}>{v.Type}</span>
                    {v.Status === 'VOID' && (
                      <span className="rounded-full bg-red-50 px-2 py-0.5 text-xs text-danger">VOID</span>
                    )}
                  </div>
                  <p className="text-xs text-slate-500">
                    {fmtDate(v.Date)} · {v.Sender}
                    {v.Type !== 'SELF' && ` → ${v.Receiver}`}
                    {v.Fee > 0 && ` · fee ${formatRp(v.Fee)}`}
                    {v.Note && ` · ${v.Note}`}
                    {v.Status === 'VOID' && v.VoidReason && ` · void: ${v.VoidReason}`}
                  </p>
                </div>
                <span
                  className={`font-semibold whitespace-nowrap ${
                    v.Direction === 'IN' ? 'text-success' : v.Direction === 'OUT' && v.Type !== 'SELF' ? 'text-danger' : 'text-slate-800'
                  }`}
                >
                  {formatRp(v.Amount)}
                </span>
              </div>
              {v.CanVoid && (
                <div className="mt-1 flex justify-end text-sm">
                  <VoidAction sPath={`/transfers/${v.TransferId}/void`} onDone={load} />
                </div>
              )}
            </li>
          ))}
        </ul>
      </section>
    </div>
  )
}
