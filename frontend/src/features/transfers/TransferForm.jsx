// Form transfer: SELF (antar-dompet sendiri), PARTNER (ke pasangan), SETTLE (pelunasan split bill)
import { useRef, useState } from 'react'
import { apiFetch } from '../../shared/api.service.js'
import { todayWib } from '../../shared/dates.js'
import FormField from '../../shared/FormField.jsx'
import MoneyInput from '../../shared/MoneyInput.jsx'
import { formatRp } from '../../shared/money.js'
import { useToast } from '../../shared/Toast.jsx'
import { useWalletCover } from '../../shared/WalletCover.jsx'
import { t } from '../../i18n/index.js'
import SmartSelect from '../../shared/SmartSelect.jsx'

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
      toast.success(t('transferSaved'))
      vRes.Warnings?.forEach((s) => toast.info(s))
      onSaved()
    } catch (vErr) {
      toast.error(vErr.message)
      bSending.current = false
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} noValidate className="form-box space-y-3 rounded-xl border border-line bg-sunken p-4">
      <div className="flex gap-2">
        {[
          ['SELF', t('betweenMyWallets')],
          ['PARTNER', t('calcToName', { name: vData.PartnerName || t('partnerWord') })],
          ['SETTLE', t('payBackSplitBill')],
        ].map(([k, s]) => (
          <button
            key={k}
            type="button"
            disabled={k !== 'SELF' && !vData.PartnerName}
            onClick={() => setForm((v) => ({ ...v, type: k, toWalletId: '' }))}
            className={`flex-1 rounded-lg py-2 text-sm font-semibold ${
              vForm.type === k ? 'sel' : 'border border-line-strong bg-panel text-muted'
            }`}
          >
            {s}
          </button>
        ))}
      </div>

      {vForm.type === 'PARTNER' && vBalance?.Direction === 'I_OWE' && (
        <p className="rounded-lg bg-warning-soft p-2 text-xs text-warning">
          {vBalance.Text} {t('fromSplitBillsIfThisMoney')}{' '}
          <button
            type="button"
            className="font-semibold underline"
            onClick={() => setForm((v) => ({ ...v, type: 'SETTLE', amount: v.amount || String(vBalance.Amount) }))}
          >
            {t('payBackSplitBill')}
          </button>{' '}
          {t('insteadANormalTransferDoesNot')}
        </p>
      )}
      {vForm.type === 'SETTLE' && (
        <p className="text-xs text-muted">
          {t('paysBackSplitBills')} {vData.PartnerName} {t('coveredForYouItIsNot')}
        </p>
      )}
      <MoneyInput sLabel={t('amount')} sValue={vForm.amount} onChange={set('amount')} autoFocus />

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block">
          <span className="text-sm font-medium text-body">{t('from')}</span>
          <SmartSelect
            value={vForm.fromWalletId}
            onChange={(e) => setForm((v) => ({ ...v, fromWalletId: e.target.value, toWalletId: '' }))}
            className="mt-1 w-full input"
          >
            {aSources.map((w) => (
              <option key={w.WalletId} value={w.WalletId}>
                {w.Name} ({formatRp(w.Balance)})
              </option>
            ))}
          </SmartSelect>
        </label>
        <label className="block">
          <span className="text-sm font-medium text-body">{t('to')}</span>
          <SmartSelect
            value={vForm.toWalletId}
            onChange={set('toWalletId')}
            className="mt-1 w-full input"
          >
            <option value="" disabled>{t('choose')}</option>
            {aTargets.map((w) => (
              <option key={w.WalletId} value={w.WalletId}>
                {w.Name}
                {w.Type === 'CREDIT' ? t('creditCard2') : ''}
                {w.Balance !== undefined ? ` (${formatRp(w.Balance)})` : ''}
              </option>
            ))}
          </SmartSelect>
        </label>
      </div>
      {vTarget?.Type === 'CREDIT' && vTarget.Balance < 0 && (
        <p className="text-xs text-muted">
          {t('cardBill')} <b>{formatRp(-vTarget.Balance)}</b>.{' '}
          <button
            type="button"
            className="text-link underline"
            onClick={() => setForm((v) => ({ ...v, amount: String(-vTarget.Balance) }))}
          >
            {t('payFullBill')}
          </button>
        </p>
      )}

      <div className="grid gap-3 sm:grid-cols-3">
        <MoneyInput sLabel={t('feeOptional')} sValue={vForm.fee} onChange={set('fee')} sHint={t('eGBiFast2500')} />
        <FormField sLabel={t('date')} type="date" value={vForm.date} max={todayWib()} onChange={set('date')} />
        <FormField sLabel={t('noteOptional')} value={vForm.note} maxLength={200} onChange={set('note')} />
      </div>

      {vCover.node}

      <div className="flex gap-2">
        {vCover.bOk && (
          <button
            type="submit"
            disabled={bBusy}
            className="btn btn-primary"
          >
            {bBusy ? t('saving') : t('save')}
          </button>
        )}
        <button type="button" onClick={onCancel} className="btn">
          {t('cancel')}
        </button>
      </div>
    </form>
  )
}
