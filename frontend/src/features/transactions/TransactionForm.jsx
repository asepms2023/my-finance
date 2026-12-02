// Form tambah/ubah Income & Expense
import { useState } from 'react'
import { apiFetch } from '../../shared/api.service.js'
import { todayWib } from '../../shared/dates.js'
import FormField from '../../shared/FormField.jsx'
import MoneyInput from '../../shared/MoneyInput.jsx'
import { formatRp } from '../../shared/money.js'
import { useToast } from '../../shared/Toast.jsx'
import { useWalletCover } from '../../shared/WalletCover.jsx'

export default function TransactionForm({ vOptions, vItem, sDefaultDate, sDefaultType = 'EXPENSE', onSaved, onCancel }) {
  const toast = useToast()
  const [vForm, setForm] = useState(() =>
    vItem
      ? {
          type: vItem.Type,
          date: vItem.Date,
          walletId: String(vItem.WalletId),
          categoryId: String(vItem.CategoryId),
          amount: String(vItem.Amount),
          note: vItem.Note || '',
        }
      : {
          type: sDefaultType,
          date: sDefaultDate || todayWib(),
          walletId: vOptions.Wallets[0] ? String(vOptions.Wallets[0].WalletId) : '',
          categoryId: '',
          amount: '',
          note: '',
        },
  )
  const [bBusy, setBusy] = useState(false)
  const set = (sKey) => (vVal) => setForm((v) => ({ ...v, [sKey]: vVal?.target ? vVal.target.value : vVal }))
  const aCats = vOptions.Categories.filter((c) => c.Type === vForm.type)
  // Expense tidak boleh melebihi saldo dompet; sisanya boleh dari dompet lain (hanya saat tambah baru)
  const vCover = useWalletCover({
    aWallets: vOptions.Wallets,
    sMainId: vForm.walletId,
    nTotal: Number(vForm.amount || 0),
    nRelease: vItem && vItem.Type === 'EXPENSE' && String(vItem.WalletId) === vForm.walletId ? Number(vItem.Amount) : 0,
    bEnabled: vForm.type === 'EXPENSE',
    bAllowParts: !vItem,
  })

  async function submit(e) {
    e.preventDefault()
    setBusy(true)
    try {
      const vData = await apiFetch(vItem ? `/transactions/${vItem.TransId}` : '/transactions', {
        sMethod: vItem ? 'PUT' : 'POST',
        vBody: {
          type: vForm.type,
          date: vForm.date,
          walletId: Number(vForm.walletId) || null,
          categoryId: Number(vForm.categoryId) || null,
          amount: vForm.amount || '0',
          note: vForm.note,
          parts: vForm.type === 'EXPENSE' ? vCover.aPayload : [],
        },
      })
      toast.success(vItem ? 'Transaction updated' : 'Transaction saved')
      vData.Warnings?.forEach((s) => toast.info(s))
      onSaved()
    } catch (vErr) {
      toast.error(vErr.message)
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-3 rounded-xl border border-slate-200 bg-surface p-4">
      <div className="flex gap-2">
        {['EXPENSE', 'INCOME'].map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => setForm((v) => ({ ...v, type: s, categoryId: '' }))}
            className={`flex-1 rounded-lg py-2 text-sm font-semibold ${
              vForm.type === s
                ? s === 'EXPENSE'
                  ? 'bg-danger text-white'
                  : 'bg-success text-white'
                : 'border border-slate-300 bg-white text-slate-600'
            }`}
          >
            {s === 'EXPENSE' ? 'Expense' : 'Income'}
          </button>
        ))}
      </div>

      <MoneyInput sLabel="Amount" sValue={vForm.amount} onChange={set('amount')} autoFocus />

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block">
          <span className="text-sm font-medium text-slate-700">Category</span>
          <select
            value={vForm.categoryId}
            onChange={set('categoryId')}
            className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5"
          >
            <option value="">Choose…</option>
            {aCats.map((c) => (
              <option key={c.CategoryId} value={c.CategoryId}>
                {c.Name}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="text-sm font-medium text-slate-700">Wallet</span>
          <select
            value={vForm.walletId}
            onChange={set('walletId')}
            className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5"
          >
            {vOptions.Wallets.map((w) => (
              <option key={w.WalletId} value={w.WalletId}>
                {w.Name} ({formatRp(w.Balance)})
              </option>
            ))}
          </select>
        </label>
      </div>

      {vCover.node}

      <div className="grid gap-3 sm:grid-cols-2">
        <FormField sLabel="Date" type="date" value={vForm.date} max={todayWib()} onChange={set('date')} />
        <FormField sLabel="Note (optional)" value={vForm.note} maxLength={200} onChange={set('note')} />
      </div>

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
