// Form transfer: SELF (antar-dompet sendiri), PARTNER (ke pasangan), SETTLE (pelunasan split bill)
import { useRef, useState } from 'react'
import { apiFetch } from '../../shared/api.service.js'
import { todayWib } from '../../shared/dates.js'
import FormField from '../../shared/FormField.jsx'
import MoneyInput from '../../shared/MoneyInput.jsx'
import { formatRp } from '../../shared/money.js'
import { useToast } from '../../shared/Toast.jsx'
import { useWalletCover } from '../../shared/WalletCover.jsx'

export default function TransferForm({ vData, sDefaultDate, vInit, vBalance, onSaved, onCancel }) {
  const toast = useToast()
  const aSources = vData.MyWallets.filter((w) => w.Type !== 'CREDIT')
  const [vForm, setForm] = useState({
    type: vInit?.type || 'SELF',
    // default: dompet pertama yang ada saldonya
    fromWalletId: (aSources.find((w) => Number(w.Balance) > 0) || aSources[0]) ? String((aSources.find((w) => Number(w.Balance) > 0) || aSources[0]).WalletId) : '',
    toWalletId: vInit?.type === 'SETTLE' && vData.PartnerWallets.length === 1 ? String(vData.PartnerWallets[0].WalletId) : '',
    amount: vInit?.amount ? String(vInit.amount) : '',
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

  // Saldo asal harus cukup (nominal + biaya); sisanya boleh dari dompet lain (bukan dompet tujuan)
  const vCover = useWalletCover({
    aWallets: aSources.filter((w) => String(w.WalletId) !== vForm.toWalletId),
    sMainId: vForm.fromWalletId,
    nTotal: Number(vForm.amount || 0) + Number(vForm.fee || 0),
  })

  const bSending = useRef(false) // cegah klik ganda menyimpan 2 transfer

  async function submit(e) {
    e.preventDefault()
    if (bSending.current) return
    bSending.current = true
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
          parts: vCover.aPayload,
        },
      })
      toast.success('Transfer saved')
      vRes.Warnings?.forEach((s) => toast.info(s))
      onSaved()
    } catch (vErr) {
      toast.error(vErr.message)
      bSending.current = false
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-3 rounded-xl border border-slate-200 bg-surface p-4">
      <div className="flex gap-2">
        {[
          ['SELF', 'Between my wallets'],
          ['PARTNER', `To ${vData.PartnerName || 'partner'}`],
          ['SETTLE', 'Pay back split bill'],
        ].map(([k, s]) => (
          <button
            key={k}
            type="button"
            disabled={k !== 'SELF' && !vData.PartnerName}
            onClick={() => setForm((v) => ({ ...v, type: k, toWalletId: '' }))}
            className={`flex-1 rounded-lg py-2 text-sm font-semibold ${
              vForm.type === k ? 'bg-primary text-white' : 'border border-slate-300 bg-white text-slate-600'
            }`}
          >
            {s}
          </button>
        ))}
      </div>

      {vForm.type === 'PARTNER' && vBalance?.Direction === 'I_OWE' && (
        <p className="rounded-lg bg-amber-50 p-2 text-xs text-warning">
          {vBalance.Text} from split bills. If this money is to pay that back, choose{' '}
          <button
            type="button"
            className="font-semibold underline"
            onClick={() => setForm((v) => ({ ...v, type: 'SETTLE', amount: v.amount || String(vBalance.Amount) }))}
          >
            Pay back split bill
          </button>{' '}
          instead; a normal transfer does not reduce what you owe.
        </p>
      )}
      {vForm.type === 'SETTLE' && (
        <p className="text-xs text-slate-600">
          Pays back split bills {vData.PartnerName} covered for you. It is not counted as a transfer to your partner, and
          the expense was already recorded when the bill was split.
        </p>
      )}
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
            <option value="" disabled>Choose…</option>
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

      {vCover.node}

      <div className="flex gap-2">
        {vCover.bOk && (
          <button
            type="submit"
            disabled={bBusy}
            className="rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
          >
            {bBusy ? 'Saving…' : 'Save'}
          </button>
        )}
        <button type="button" onClick={onCancel} className="rounded-lg border border-slate-300 px-4 py-2 text-sm">
          Cancel
        </button>
      </div>
    </form>
  )
}
