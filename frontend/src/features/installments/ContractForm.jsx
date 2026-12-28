// Form kontrak cicilan (baru / ubah). Mendukung cicilan yang sudah berjalan sebelum go-live.
import { useEffect, useState } from 'react'
import { useConfirm } from '../../shared/useConfirm.jsx'
import { WhereToPut, confirmNoDouble, looksNotDebt } from '../../shared/placeGuide.jsx'
import { apiFetch } from '../../shared/api.service.js'
import FormField from '../../shared/FormField.jsx'
import MoneyInput from '../../shared/MoneyInput.jsx'
import { formatRp } from '../../shared/money.js'
import { useToast } from '../../shared/Toast.jsx'
import { lazy, t } from '../../i18n/index.js'
import SmartSelect from '../../shared/SmartSelect.jsx'
import { fmtDate } from '../../shared/dates.js'

const vLIAB = lazy(() => ({ PAYLATER: t('paylater'), CREDITCARD: t('creditCardInstallment'), LOAN: t('loan'), OTHER: t('other') }))

export default function ContractForm({ vOptions, vContract, onSaved, onCancel }) {
  const toast = useToast()
  const bEdit = !!vContract
  const bLocked = !!vContract?.Locked
  const [vF, setF] = useState(() =>
    vContract
      ? {
          provider: vContract.Provider,
          liabType: vContract.LiabType,
          baseAmount: String(vContract.BaseAmount),
          defaultMode: vContract.DefaultMode,
          dueDay: String(vContract.DueDay),
          firstDueMonth: vContract.FirstDue.slice(0, 7),
          tenor: String(vContract.Tenor),
          principal: vContract.Principal !== null ? String(vContract.Principal) : '',
          histPaidCount: String(vContract.HistPaidCount ?? ''),
          histPaidAmount: vContract.HistPaidAmount !== null ? String(vContract.HistPaidAmount) : '',
          note: vContract.Note || '',
          cardWalletId: vContract.CardWalletId ? String(vContract.CardWalletId) : '',
        }
      : {
          provider: '',
          liabType: 'PAYLATER',
          baseAmount: '',
          defaultMode: 'FLAT',
          dueDay: '',
          firstDueMonth: '',
          tenor: '',
          principal: '',
          histPaidCount: '',
          histPaidAmount: '',
          note: '',
          cardWalletId: vOptions.Cards?.length === 1 ? String(vOptions.Cards[0].WalletId) : '',
        },
  )
  const [nBefore, setBefore] = useState(0)
  const [bBusy, setBusy] = useState(false)
  const [ask, confirmNode] = useConfirm()
  const set = (k) => (v) => setF((o) => ({ ...o, [k]: v?.target ? v.target.value : v }))

  // Jumlah jadwal yang jatuh tempo sebelum go-live -> saran "sudah dibayar berapa kali"
  useEffect(() => {
    if (bLocked || !/^\d{4}-\d{2}$/.test(vF.firstDueMonth) || !Number(vF.tenor) || !Number(vF.dueDay)) {
      setBefore(0)
      return
    }
    const sQ = new URLSearchParams({ firstDueMonth: vF.firstDueMonth, tenor: vF.tenor, dueDay: vF.dueDay })
    apiFetch(`/installments/hist-count?${sQ}`)
      .then((d) => {
        setBefore(d.DueBeforeGoLive)
        setF((o) => (o.histPaidCount === '' || Number(o.histPaidCount) > d.DueBeforeGoLive
          ? { ...o, histPaidCount: String(d.DueBeforeGoLive) }
          : o))
      })
      .catch(() => {})
  }, [vF.firstDueMonth, vF.tenor, vF.dueDay, bLocked])

  const nBase = Number(vF.baseAmount) || 0
  const nTenor = Number(vF.tenor) || 0
  const nPrincipal = Number(vF.principal) || 0
  const nInterest = nPrincipal && nTenor ? nBase * nTenor - nPrincipal : null

  async function submit(e) {
    e.preventDefault()
    const bGo = await confirmNoDouble(ask, {
      kind: 'INSTALL', name: vF.provider, amount: vF.baseAmount || '0', day: Number(vF.dueDay) || null, excludeId: vContract?.InstallmentId,
    })
    if (!bGo) return
    setBusy(true)
    try {
      const vRes = await apiFetch(bEdit ? `/installments/${vContract.InstallmentId}` : '/installments', {
        sMethod: bEdit ? 'PUT' : 'POST',
        vBody: {
          provider: vF.provider,
          liabType: vF.liabType,
          baseAmount: vF.baseAmount || '0',
          defaultMode: vF.defaultMode,
          dueDay: Number(vF.dueDay) || null,
          firstDueMonth: vF.firstDueMonth,
          tenor: Number(vF.tenor) || null,
          principal: vF.principal || null,
          histPaidCount: nBefore > 0 && vF.histPaidCount !== '' ? Number(vF.histPaidCount) : null,
          histPaidAmount: nBefore > 0 && vF.histPaidAmount ? vF.histPaidAmount : null,
          note: vF.note,
          cardWalletId: vF.liabType === 'CREDITCARD' && vF.cardWalletId ? Number(vF.cardWalletId) : null,
        },
      })
      toast.success(bEdit ? t('installmentUpdated') : t('installmentCreated'))
      vRes.Warnings?.forEach((s) => toast.info(s))
      onSaved()
    } catch (vErr) {
      toast.error(vErr.message)
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} noValidate className="form-box space-y-3 rounded-xl border border-line bg-sunken p-4">
      <h4 className="form-title font-semibold text-heading">{bEdit ? t('editInstallment') : t('addInstallment')}</h4>
      {bLocked && (
        <p className="text-xs text-warning">
          {t('billsWereAlreadyConfirmedOrPaid')}
        </p>
      )}
      {looksNotDebt(vF.provider) && (
        <p className="rounded-lg bg-warning-soft px-3 py-2 text-xs text-warning">{t('notDebtHint')}</p>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        <FormField sLabel={t('providerName')} value={vF.provider} maxLength={50} onChange={set('provider')} placeholder={t('eGKredivoHp')} />
        <label className="block">
          <span className="text-sm font-medium text-body">{t('type')}</span>
          <SmartSelect
            value={vF.liabType}
            disabled={bLocked}
            onChange={set('liabType')}
            className="mt-1 w-full input"
          >
            {Object.entries(vLIAB).map(([k, s]) => (
              <option key={k} value={k}>
                {s}
              </option>
            ))}
          </SmartSelect>
        </label>
      </div>
      {vF.liabType === 'CREDITCARD' && (
        <label className="block">
          <span className="text-sm font-medium text-body">{t('installCardLabel')}</span>
          <SmartSelect value={vF.cardWalletId} onChange={set('cardWalletId')} className="mt-1 w-full input">
            <option value="" disabled>{t('choose')}</option>
            {(vOptions.Cards || []).map((w) => (
              <option key={w.WalletId} value={w.WalletId}>{w.Name}</option>
            ))}
          </SmartSelect>
          <span className="mt-1 block text-xs text-muted">
            {(vOptions.Cards || []).length ? t('installCardHint') : t('installCardNone')}
          </span>
        </label>
      )}

      <div className="grid items-end gap-3 sm:grid-cols-3">
        <MoneyInput sLabel={t('monthlyInstallment')} sValue={vF.baseAmount} onChange={set('baseAmount')} disabled={bLocked} />
        <FormField sLabel={t('tenorMonths')} type="number" min={1} max={vOptions.MaxTenor} value={vF.tenor} onChange={set('tenor')} disabled={bLocked} />
        <FormField sLabel={t('dueDay131')} type="number" min={1} max={31} value={vF.dueDay} onChange={set('dueDay')} disabled={bLocked} />
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <FormField
          sLabel={t('firstDueMonth')}
          type="month"
          value={vF.firstDueMonth}
          onChange={set('firstDueMonth')}
          disabled={bLocked}
          sHint={t('monthOfThe1stInstallmentEven')}
        />
        <label className="block">
          <span className="text-sm font-medium text-body">{t('monthlyAmount')}</span>
          <SmartSelect
            value={vF.defaultMode}
            onChange={set('defaultMode')}
            className="mt-1 w-full input"
          >
            <option value="FLAT">{t('fixedEveryMonthFlat')}</option>
            <option value="ADJUSTMENT">{t('canChangeConfirmEachMonthAdjustment')}</option>
          </SmartSelect>
        </label>
      </div>

      <MoneyInput
        sLabel={t('totalLoanItemPriceOptional')}
        sValue={vF.principal}
        onChange={set('principal')}
        disabled={bLocked}
        sHint={
          nInterest !== null
            ? t('totalInterestV1V2TotalTo', { v1: formatRp(nInterest), v2: ((nInterest / nPrincipal) * 100).toFixed(2), v3: formatRp(nBase * nTenor) })
            : t('theAmountBorrowedOrTheItem')
        }
      />
      {nPrincipal > 0 && nBase > 0 && nPrincipal <= nBase && nTenor > 1 && (
        <p className="-mt-2 text-xs font-semibold text-danger">
          {t('totalLoanIsNotLargerThan')}
        </p>
      )}
      {nPrincipal > nBase && nInterest !== null && nInterest > nPrincipal && (
        <p className="-mt-2 text-xs font-semibold text-danger">{t('interestIsOver100CheckThe')}</p>
      )}
      {nPrincipal > 0 && nInterest !== null && nInterest < 0 && (
        <p className="-mt-2 text-xs font-semibold text-danger">
          {t('installmentTenorIsLessThanThe')}
        </p>
      )}

      {nBefore > 0 && !bLocked && (
        <div className="space-y-3 rounded-lg border border-warning/40 bg-warning-soft p-3">
          <p className="text-sm text-body">
            <b>{nBefore}</b> {t('installmentSWereDueBeforeGo')}{fmtDate(vOptions.GoLive)}{t('howManyWereAlreadyPaid')}
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            <FormField
              sLabel={t('alreadyPaidTimes')}
              type="number"
              min={0}
              max={nBefore}
              value={vF.histPaidCount}
              onChange={set('histPaidCount')}
              sHint={t('unpaidOnesWillShowAsOverdue')}
            />
            <div>
              <MoneyInput
                sLabel={t('totalAlreadyPaidOptional')}
                sValue={vF.histPaidAmount}
                onChange={set('histPaidAmount')}
                sHint={t('leaveEmptyUnlessYouPaidFees')}
              />
              {Number(vF.histPaidAmount) > 0 &&
                nBase > 0 &&
                Number(vF.histPaidAmount) < Number(vF.histPaidCount || 0) * nBase && (
                  <p className="mt-1 text-xs font-semibold text-danger">
                    {t('lessThan')} {vF.histPaidCount} × {formatRp(nBase)} = {formatRp(Number(vF.histPaidCount) * nBase)}{t('leaveEmptyUnlessYouPaidExtra')}
                  </p>
                )}
            </div>
          </div>
        </div>
      )}

      <FormField sLabel={t('noteOptional')} value={vF.note} maxLength={200} onChange={set('note')} />

      <WhereToPut sHere="INSTALL" />
      <div className="flex gap-2">
        <button type="submit" disabled={bBusy} className="btn btn-primary">
          {bBusy ? t('saving') : t('save')}
        </button>
        <button type="button" onClick={onCancel} className="btn">
          {t('cancel')}
        </button>
      </div>
      {confirmNode}
    </form>
  )
}
