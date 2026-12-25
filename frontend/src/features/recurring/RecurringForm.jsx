// Form template transaksi berulang (tambah / ubah)
import { useState } from 'react'
import { apiFetch } from '../../shared/api.service.js'
import { todayWib } from '../../shared/dates.js'
import FormField from '../../shared/FormField.jsx'
import MoneyInput from '../../shared/MoneyInput.jsx'
import { useToast } from '../../shared/Toast.jsx'

const sSEL = 'mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5'

export default function RecurringForm({ vOptions, vTpl, onSaved, onCancel }) {
  const toast = useToast()
  const aMy = vOptions.MyWallets
  const [vF, setF] = useState(() =>
    vTpl
      ? {
          type: vTpl.Type,
          trfType: vTpl.TrfType || 'SELF',
          categoryId: String(vTpl.CategoryId ?? ''),
          walletId: String(vTpl.WalletId),
          toWalletId: String(vTpl.ToWalletId ?? ''),
          amount: String(vTpl.Amount),
          mode: vTpl.Mode,
          dayOfMonth: String(vTpl.DayOfMonth),
          startDate: vTpl.StartDate,
          endDate: vTpl.EndDate || '',
          note: vTpl.Note || '',
        }
      : {
          type: 'EXPENSE',
          trfType: 'SELF',
          categoryId: '',
          walletId: aMy[0] ? String(aMy[0].WalletId) : '',
          toWalletId: '',
          amount: '',
          mode: 'FLAT',
          dayOfMonth: '',
          startDate: todayWib(),
          endDate: '',
          note: '',
        },
  )
  const [bBusy, setBusy] = useState(false)
  const set = (k) => (v) => setF((o) => ({ ...o, [k]: v?.target ? v.target.value : v }))
  const bTrf = vF.type === 'TRANSFER'
  const aFrom = bTrf ? aMy.filter((w) => w.Type !== 'CREDIT') : aMy
  // Recurring expense dari dompet tabungan hanya untuk Bank Fee (mis. biaya admin bulanan)
  const bFee = vOptions.Categories.find((c) => String(c.CategoryId) === String(vF.categoryId))?.Name === 'Bank Fee'
  const aTxnW = vF.type === 'EXPENSE' ? aMy.filter((w) => !w.IsSavings || bFee || String(w.WalletId) === String(vF.walletId)) : aMy
  const aTo = vF.trfType === 'SELF' ? aMy.filter((w) => String(w.WalletId) !== vF.walletId) : vOptions.PartnerWallets

  async function submit(e) {
    e.preventDefault()
    setBusy(true)
    try {
      await apiFetch(vTpl ? `/recurring/${vTpl.RecurringId}` : '/recurring', {
        sMethod: vTpl ? 'PUT' : 'POST',
        vBody: {
          type: vF.type,
          trfType: bTrf ? vF.trfType : null,
          categoryId: bTrf ? null : Number(vF.categoryId) || null,
          walletId: Number(vF.walletId) || null,
          toWalletId: bTrf ? Number(vF.toWalletId) || null : null,
          amount: vF.amount || '0',
          mode: vF.mode,
          dayOfMonth: Number(vF.dayOfMonth) || null,
          startDate: vF.startDate || null,
          endDate: vF.endDate || null,
          note: vF.note,
        },
      })
      toast.success(vTpl ? 'Saved. Changes apply from the next period' : 'Recurring item created')
      onSaved()
    } catch (vErr) {
      toast.error(vErr.message)
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-3 rounded-xl border border-slate-200 bg-surface p-4">
      <h4 className="font-semibold text-primary">{vTpl ? 'Edit recurring item' : 'New recurring item'}</h4>
      <div className="flex gap-2">
        {[
          ['EXPENSE', 'Expense'],
          ['INCOME', 'Income'],
          ['TRANSFER', 'Transfer'],
        ].map(([k, s]) => (
          <button
            key={k}
            type="button"
            onClick={() => setF((o) => ({ ...o, type: k, categoryId: '', toWalletId: '' }))}
            className={`flex-1 rounded-lg py-2 text-sm font-semibold ${
              vF.type === k ? 'bg-primary text-white' : 'border border-slate-300 bg-white text-slate-600'
            }`}
          >
            {s}
          </button>
        ))}
      </div>

      <FormField sLabel="Name" value={vF.note} maxLength={200} onChange={set('note')} placeholder="e.g. Salary, Electricity, WiFi" />

      <div className="grid gap-3 sm:grid-cols-3">
        <MoneyInput sLabel="Amount" sValue={vF.amount} onChange={set('amount')} />
        <FormField sLabel="Day each month (1-31)" type="number" min={1} max={31} value={vF.dayOfMonth} onChange={set('dayOfMonth')} />
        <label className="block">
          <span className="text-sm font-medium text-slate-700">Amount each month</span>
          <select value={vF.mode} onChange={set('mode')} className={sSEL}>
            <option value="FLAT">Fixed (FLAT)</option>
            <option value="ADJUSTMENT">Varies, enter when confirming (ADJUSTMENT)</option>
          </select>
        </label>
      </div>

      {bTrf ? (
        <>
          <div className="flex gap-2">
            {[
              ['SELF', 'Between my wallets'],
              ['PARTNER', `To ${vOptions.PartnerName || 'partner'}`],
            ].map(([k, s]) => (
              <button
                key={k}
                type="button"
                disabled={k === 'PARTNER' && !vOptions.PartnerName}
                onClick={() => setF((o) => ({ ...o, trfType: k, toWalletId: '' }))}
                className={`flex-1 rounded-lg py-2 text-sm ${
                  vF.trfType === k ? 'bg-accent font-semibold text-white' : 'border border-slate-300 bg-white text-slate-600'
                }`}
              >
                {s}
              </button>
            ))}
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block">
              <span className="text-sm font-medium text-slate-700">From</span>
              <select value={vF.walletId} onChange={set('walletId')} className={sSEL}>
                {aFrom.map((w) => (
                  <option key={w.WalletId} value={w.WalletId}>
                    {w.Name}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="text-sm font-medium text-slate-700">To</span>
              <select value={vF.toWalletId} onChange={set('toWalletId')} className={sSEL}>
                <option value="" disabled>Choose…</option>
                {aTo.map((w) => (
                  <option key={w.WalletId} value={w.WalletId}>
                    {w.Name}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block">
            <span className="text-sm font-medium text-slate-700">Category</span>
            <select value={vF.categoryId} onChange={set('categoryId')} className={sSEL}>
              <option value="" disabled>Choose…</option>
              {vOptions.Categories.filter((c) => c.Type === vF.type).map((c) => (
                <option key={c.CategoryId} value={c.CategoryId}>
                  {c.Name}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="text-sm font-medium text-slate-700">Wallet</span>
            <select value={vF.walletId} onChange={set('walletId')} className={sSEL}>
              {aTxnW.map((w) => (
                <option key={w.WalletId} value={w.WalletId}>
                  {w.Name}
                </option>
              ))}
            </select>
          </label>
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-2">
        <FormField sLabel="Start date" type="date" value={vF.startDate} onChange={set('startDate')} />
        <FormField sLabel="End date (optional)" type="date" value={vF.endDate} onChange={set('endDate')} />
      </div>

      <div className="flex gap-2">
        <button type="submit" disabled={bBusy} className="rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">
          {bBusy ? 'Saving…' : 'Save'}
        </button>
        <button type="button" onClick={onCancel} className="rounded-lg border border-slate-300 px-4 py-2 text-sm">
          Cancel
        </button>
      </div>
    </form>
  )
}
