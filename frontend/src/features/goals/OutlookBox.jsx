// Rincian dana sebelum menabung: semua dompet − uang goal − tagihan − recurring = Free to save
import { formatRp } from '../../shared/money.js'
import { t } from '../../i18n/index.js'

function Row({ sLabel, nValue, bTotal }) {
  const sCls = bTotal ? 'border-t border-line pt-0.5 font-semibold text-ink' : ''
  return (
    <>
      <span className={sCls}>{sLabel}</span>
      <span className={`text-right ${sCls}`}>{formatRp(nValue)}</span>
    </>
  )
}

export default function OutlookBox({ vOutlook }) {
  const o = vOutlook
  if (!o) return null
  return (
    <div className="rounded-lg border border-line bg-panel p-3 text-xs text-muted">
      <p className="mb-1 font-semibold text-body">{t('beforeYouSaveThisPeriod')}</p>
      <div className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-0.5">
        <Row sLabel={t('allYourWalletsCashBankE')} nValue={o.TotalCash} />
        <Row sLabel={t('alreadyKeptForSavingsGoals')} nValue={o.Reserved} />
        <Row sLabel={t('installmentBillsNotPaidYet')} nValue={o.UnpaidBills} />
        <Row sLabel={t('recurringExpensesNotConfirmedYet')} nValue={o.PendingRecurring} />
        <Row sLabel={t('freeToSave')} nValue={o.FreeToSave} bTotal />
      </div>
      <p className="mt-1 text-muted">{t('incomeThatHasNotComeIn')}</p>
    </div>
  )
}
