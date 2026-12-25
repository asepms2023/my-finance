// Form tambah / ubah dompet (nama, jenis, saldo awal, kartu kredit, dompet tabungan)
import { useState } from 'react'
import { apiFetch } from '../../shared/api.service.js'
import FormField from '../../shared/FormField.jsx'
import MoneyInput from '../../shared/MoneyInput.jsx'
import { useToast } from '../../shared/Toast.jsx'

export default function WalletForm({ vInitial, iWalletId, bHasActivity, sGoLive, bSetupDone, onSaved, onCancel }) {
  const toast = useToast()
  const [vForm, setForm] = useState(vInitial)
  const [bBusy, setBusy] = useState(false)
  const bCredit = vForm.type === 'CREDIT'
  const set = (sKey) => (vVal) => setForm((v) => ({ ...v, [sKey]: vVal?.target ? vVal.target.value : vVal }))

  async function submit(e) {
    e.preventDefault()
    setBusy(true)
    let sInit = vForm.initialBalance || '0'
    // Kartu kredit: user mengisi tagihan berjalan sebagai angka positif, disimpan sebagai minus
    if (bCredit) sInit = String(-Math.abs(Number(sInit)))
    try {
      const vData = await apiFetch(iWalletId ? `/wallets/${iWalletId}` : '/wallets', {
        sMethod: iWalletId ? 'PUT' : 'POST',
        vBody: {
          name: vForm.name,
          type: vForm.type,
          initialBalance: sInit,
          creditLimit: bCredit && vForm.creditLimit ? vForm.creditLimit : null,
          dueDay: bCredit && vForm.dueDay ? Number(vForm.dueDay) : null,
          isSavings: !bCredit && Boolean(vForm.isSavings),
          openDate: vForm.openDate || null,
          reason: vForm.reason || null,
        },
      })
      toast.success(iWalletId ? 'Wallet updated' : 'Wallet created')
      onSaved(vData)
    } catch (vErr) {
      toast.error(vErr.message)
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-3 rounded-xl border border-line bg-sunken p-4">
      <h4 className="font-semibold text-heading">{iWalletId ? 'Edit wallet' : 'Add wallet'}</h4>
      <FormField sLabel="Name" value={vForm.name} maxLength={40} onChange={set('name')} placeholder="e.g. BCA, GoPay, Cash" />
      <label className="block">
        <span className="text-sm font-medium text-body">Type</span>
        <select
          value={vForm.type}
          onChange={set('type')}
          disabled={bHasActivity}
          className="mt-1 w-full input"
        >
          <option value="CASHLESS">Bank / E-wallet</option>
          <option value="CASH">Cash</option>
          <option value="CREDIT">Credit card</option>
        </select>
      </label>
      <MoneyInput
        sLabel={bCredit ? 'Current unpaid bill' : 'Initial balance'}
        sValue={vForm.initialBalance}
        onChange={set('initialBalance')}
        sHint={
          bCredit
            ? 'Total card bill not yet paid on the open date (0 if none). Stored as debt.'
            : `Real balance on the open date${bSetupDone ? '' : ` (go-live ${sGoLive})`} — check your bank / e-wallet app.`
        }
      />
      {bHasActivity && vForm.initialBalance !== vInitial.initialBalance && (
        <FormField
          sLabel="Reason for correcting the initial balance"
          value={vForm.reason || ''}
          maxLength={200}
          onChange={set('reason')}
          sHint="This wallet already has transactions; every balance since the open date will change."
        />
      )}
      {bSetupDone && !iWalletId && (
        <FormField sLabel="Open date" type="date" value={vForm.openDate || ''} onChange={set('openDate')} />
      )}
      {bCredit && (
        <div className="grid grid-cols-2 gap-3">
          <MoneyInput sLabel="Credit limit (optional)" sValue={vForm.creditLimit} onChange={set('creditLimit')} />
          <FormField
            sLabel="Payment due day"
            type="number"
            min={1}
            max={31}
            value={vForm.dueDay}
            onChange={set('dueDay')}
            placeholder="1-31"
          />
        </div>
      )}
      {!bCredit && (
        <label className="flex items-start gap-2 rounded-lg bg-sunken p-3 text-sm">
          <input
            type="checkbox"
            className="mt-0.5"
            checked={Boolean(vForm.isSavings)}
            onChange={(e) => setForm((v) => ({ ...v, isSavings: e.target.checked }))}
          />
          <span>
            <span className="font-medium text-ink">Savings wallet</span>
            <span className="block text-xs text-muted">
              Hidden from expenses, split bills, installments and recurring expenses. Income (interest) and Bank Fee
              (admin fee) can still be recorded. Spend savings from Savings Goals → Withdraw → Spent.
            </span>
          </span>
        </label>
      )}
      <div className="flex gap-2">
        <button
          type="submit"
          disabled={bBusy}
          className="btn btn-primary"
        >
          {bBusy ? 'Saving…' : 'Save'}
        </button>
        <button type="button" onClick={onCancel} className="btn">
          Cancel
        </button>
      </div>
    </form>
  )
}
