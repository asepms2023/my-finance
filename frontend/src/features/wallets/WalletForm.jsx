// Form tambah / ubah dompet (nama, jenis, saldo awal, kartu kredit, dompet tabungan)
import { useState } from 'react'
import { apiFetch } from '../../shared/api.service.js'
import FormField from '../../shared/FormField.jsx'
import MoneyInput from '../../shared/MoneyInput.jsx'
import { useToast } from '../../shared/Toast.jsx'
import { t } from '../../i18n/index.js'
import { fmtDate } from '../../shared/dates.js'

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
      toast.success(iWalletId ? t('walletUpdated') : t('walletCreated'))
      onSaved(vData)
    } catch (vErr) {
      toast.error(vErr.message)
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} noValidate className="form-box space-y-3 rounded-xl border border-line bg-sunken p-4">
      <h4 className="form-title font-semibold text-heading">{iWalletId ? t('editWallet') : t('addWallet')}</h4>
      <FormField sLabel={t('name')} value={vForm.name} maxLength={40} onChange={set('name')} placeholder={t('eGBcaGopayCash')} />
      <label className="block">
        <span className="text-sm font-medium text-body">{t('type')}</span>
        <select
          value={vForm.type}
          onChange={set('type')}
          disabled={bHasActivity}
          className="mt-1 w-full input"
        >
          <option value="CASHLESS">{t('bankEWallet2')}</option>
          <option value="CASH">{t('cash')}</option>
          <option value="CREDIT">{t('creditCard')}</option>
        </select>
      </label>
      <MoneyInput
        sLabel={bCredit ? t('currentUnpaidBill') : t('initialBalance')}
        sValue={vForm.initialBalance}
        onChange={set('initialBalance')}
        sHint={
          bCredit
            ? t('totalCardBillNotYetPaid')
            : t('realBalanceOnTheOpenDate', { v1: bSetupDone ? '' : t('goLiveGolive', { goLive: fmtDate(sGoLive) }) })
        }
      />
      {bSetupDone && !bCredit && (
        <p className="-mt-2 text-xs text-muted">{t('initialBalanceAfterGoLiveNote')}</p>
      )}
      {bHasActivity && vForm.initialBalance !== vInitial.initialBalance && (
        <FormField
          sLabel={t('reasonForCorrectingTheInitialBalance')}
          value={vForm.reason || ''}
          maxLength={200}
          onChange={set('reason')}
          sHint={t('thisWalletAlreadyHasTransactionsEvery')}
        />
      )}
      {bSetupDone && !iWalletId && (
        <FormField sLabel={t('openDate')} type="date" value={vForm.openDate || ''} onChange={set('openDate')} />
      )}
      {bCredit && (
        <div className="grid grid-cols-2 gap-3">
          <MoneyInput sLabel={t('creditLimitOptional')} sValue={vForm.creditLimit} onChange={set('creditLimit')} />
          <FormField
            sLabel={t('paymentDueDay')}
            type="number"
            min={1}
            max={31}
            value={vForm.dueDay}
            onChange={set('dueDay')}
            placeholder={t('n131')}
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
            <span className="font-medium text-ink">{t('savingsWallet')}</span>
            <span className="block text-xs text-muted">
              {t('hiddenFromExpensesSplitBillsInstallments')}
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
          {bBusy ? t('saving') : t('save')}
        </button>
        <button type="button" onClick={onCancel} className="btn">
          {t('cancel')}
        </button>
      </div>
    </form>
  )
}
