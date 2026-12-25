// Confirm (FLAT/ADJUSTMENT) & Record Payment untuk satu tagihan
import { useState } from 'react'
import { apiFetch } from '../../shared/api.service.js'
import { todayWib } from '../../shared/dates.js'
import FormField from '../../shared/FormField.jsx'
import MoneyInput from '../../shared/MoneyInput.jsx'
import { formatRp } from '../../shared/money.js'
import { useToast } from '../../shared/Toast.jsx'
import { useWalletCover } from '../../shared/WalletCover.jsx'
import { t } from '../../i18n/index.js'

const sBTN = 'btn btn-primary'
const sBTN2 = 'btn'

export function ConfirmForm({ vBill, onDone, onCancel }) {
  const toast = useToast()
  const [sMode, setMode] = useState(vBill.Mode)
  const [sAmount, setAmount] = useState(String(vBill.ConfirmedAmount ?? vBill.BaseAmount))
  const [sReason, setReason] = useState(vBill.AdjReason || '')
  const [bBusy, setBusy] = useState(false)
  const bDiff = sMode === 'ADJUSTMENT' && Number(sAmount) !== vBill.BaseAmount

  async function submit(e) {
    e.preventDefault()
    setBusy(true)
    try {
      await apiFetch(`/schedules/${vBill.ScheduleId}/confirm`, {
        sMethod: 'POST',
        vBody: { mode: sMode, actualAmount: sMode === 'ADJUSTMENT' ? sAmount || '0' : null, reason: sReason },
      })
      toast.success(t('billConfirmed'))
      onDone()
    } catch (vErr) {
      toast.error(vErr.message)
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} noValidate className="mt-2 space-y-3 rounded-xl border border-line bg-sunken p-3">
      <div className="flex gap-2">
        {[
          ['FLAT', t('sameAsUsualV1', { v1: formatRp(vBill.BaseAmount) })],
          ['ADJUSTMENT', t('differentAmount')],
        ].map(([k, s]) => (
          <button
            key={k}
            type="button"
            onClick={() => setMode(k)}
            className={`flex-1 rounded-lg px-2 py-2 text-sm font-semibold ${
              sMode === k ? 'bg-strong text-on-strong' : 'border border-line-strong bg-panel text-muted'
            }`}
          >
            {s}
          </button>
        ))}
      </div>
      {sMode === 'ADJUSTMENT' && (
        <>
          <MoneyInput sLabel={t('actualBillAmount')} sValue={sAmount} onChange={setAmount} />
          {bDiff && (
            <FormField
              sLabel={t('reasonForTheDifferenceV1', { v1: formatRp(Number(sAmount) - vBill.BaseAmount, { bSign: true }) })}
              value={sReason}
              maxLength={200}
              onChange={(e) => setReason(e.target.value)}
              placeholder={t('eGStampDutyLateFee')}
            />
          )}
        </>
      )}
      <p className="text-xs text-muted">
        {t('confirmSetsTheBillAmountE')}
      </p>
      <p className="text-xs font-semibold text-warning">
        {t('toPayInPartsKeepThe')}
      </p>
      <div className="flex gap-2">
        <button type="submit" disabled={bBusy} className={sBTN}>
          {bBusy ? t('saving') : t('confirm')}
        </button>
        <button type="button" onClick={onCancel} className={sBTN2}>
          {t('cancel')}
        </button>
      </div>
    </form>
  )
}

export function PayForm({ vBill, aWallets: aAll, onDone, onCancel }) {
  const toast = useToast()
  const aWallets = aAll.filter((w) => !w.IsSavings) // cicilan tidak dibayar dari dompet tabungan
  const nLeft = vBill.ConfStatus === 'CONFIRMED' ? vBill.Outstanding : vBill.BaseAmount
  const vFirst = aWallets.find((w) => Number(w.Balance) > 0) || aWallets[0] // default: dompet yang ada saldonya
  const [sWallet, setWallet] = useState(vFirst ? String(vFirst.WalletId) : '')
  const [sAmount, setAmount] = useState(String(nLeft))
  const [sDate, setDate] = useState(todayWib())
  const [sNote, setNote] = useState('')
  const [bBusy, setBusy] = useState(false)
  // saldo harus cukup; sisanya boleh dibayar dari dompet lain
  const vCover = useWalletCover({ aWallets, sMainId: sWallet, nTotal: Number(sAmount || 0) })

  async function submit(e) {
    e.preventDefault()
    setBusy(true)
    try {
      const vRes = await apiFetch(`/schedules/${vBill.ScheduleId}/pay`, {
        sMethod: 'POST',
        vBody: { walletId: Number(sWallet) || null, amount: sAmount || '0', date: sDate, note: sNote, parts: vCover.aPayload },
      })
      toast.success(vRes.AutoConfirmed ? t('billConfirmedAndPaymentRecorded') : t('paymentRecorded'))
      vRes.Warnings?.forEach((s) => toast.info(s))
      onDone()
    } catch (vErr) {
      toast.error(vErr.message)
      setBusy(false)
    }
  }

  if (aWallets.length === 0) {
    return <p className="mt-2 text-sm text-warning">{t('addACashOrBankE')}</p>
  }
  return (
    <form onSubmit={submit} noValidate className="mt-2 space-y-3 rounded-xl border border-line bg-sunken p-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <MoneyInput
          sLabel={t('amountRemainingV1', { v1: formatRp(nLeft) })}
          sValue={sAmount}
          onChange={setAmount}
          sHint={t('youCanPayPartOfIt')}
        />
        <label className="block">
          <span className="text-sm font-medium text-body">{t('payFrom')}</span>
          <select
            value={sWallet}
            onChange={(e) => setWallet(e.target.value)}
            className="mt-1 w-full input"
          >
            {aWallets.map((w) => (
              <option key={w.WalletId} value={w.WalletId}>
                {w.Name} ({formatRp(w.Balance)})
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <FormField sLabel={t('paymentDate')} type="date" value={sDate} max={todayWib()} onChange={(e) => setDate(e.target.value)} />
        <FormField sLabel={t('noteOptional')} value={sNote} maxLength={200} onChange={(e) => setNote(e.target.value)} />
      </div>
      {vCover.node}
      <div className="flex gap-2">
        {vCover.bOk && (
          <button type="submit" disabled={bBusy} className={sBTN}>
            {bBusy ? t('saving') : t('recordPayment')}
          </button>
        )}
        <button type="button" onClick={onCancel} className={sBTN2}>
          {t('cancel')}
        </button>
      </div>
    </form>
  )
}
