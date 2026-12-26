// Satu baris tagihan + aksi Confirm / Pay / riwayat pembayaran
import { useState } from 'react'
import { fmtDate } from '../../shared/dates.js'
import { formatRp } from '../../shared/money.js'
import NoteText from '../../shared/NoteText.jsx'
import VoidAction from '../../shared/VoidAction.jsx'
import { ConfirmForm, PayForm } from './BillActions.jsx'
import { t, pl } from '../../i18n/index.js'
import Sheet from '../../shared/Sheet.jsx'

function Badge({ sCls, children, sTitle }) {
  return (
    <span title={sTitle} className={`rounded-full px-2 py-0.5 text-xs font-semibold ${sCls}`}>
      {children}
    </span>
  )
}

export default function BillRow({ vBill, aWallets, onChanged, bShowProvider = true }) {
  const [sOpen, setOpen] = useState('') // '' | 'confirm' | 'pay'
  const v = vBill
  const nAmount = v.ConfirmedAmount ?? v.BaseAmount
  // pembayaran yang di-void disembunyikan dulu agar riwayat tidak membingungkan
  const [bShowVoid, setShowVoid] = useState(false)
  const nVoidPay = v.Payments.filter((p) => p.Status === 'VOID').length
  const aShownPay = bShowVoid ? v.Payments : v.Payments.filter((p) => p.Status !== 'VOID')
  const done = () => {
    setOpen('')
    onChanged()
  }

  return (
    <li id={`sched-${v.ScheduleId}`} className={`py-3 ${v.Status === 'CANCELLED' ? 'opacity-50' : ''}`}>
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            {bShowProvider && <span className="font-semibold text-ink">{v.Provider}</span>}
            <span className="text-sm text-muted">
              {v.Payoff ? t('payoff') : `${v.Seq}/${v.Tenor}`}
            </span>
            {v.Status === 'CANCELLED' && <Badge sCls="bg-sunken text-muted">{t('cancelled')}</Badge>}
            {v.Historic && <Badge sCls="bg-sunken text-muted" sTitle={t('paidBeforeGoLive')}>{t('history')}</Badge>}
            {v.Overdue && <Badge sCls="bg-danger-soft text-danger">{t('overdue')}</Badge>}
            {v.DueSoon && !v.Overdue && <Badge sCls="bg-warning-soft text-warning">{t('dueSoon')}</Badge>}
            {!v.Historic && v.Status === 'ACTIVE' && v.PayStatus !== 'PAID' && (
              <Badge sCls={v.ConfStatus === 'CONFIRMED' ? 'bg-info-soft text-link' : 'bg-sunken text-muted'}>
                {v.ConfStatus === 'CONFIRMED' ? t('confirmed') : v.Mode === 'ADJUSTMENT' ? t('toConfirm') : t('fixed')}
              </Badge>
            )}
            {/* satu badge status bayar (dulu "Paid early" + "Paid" muncul bersamaan) */}
            {v.PayStatus !== 'UNPAID' && !v.Historic && (
              <Badge
                sCls={v.PayStatus === 'PAID' ? 'bg-success-soft text-success' : 'bg-warning-soft text-warning'}
                sTitle={v.PaidEarly ? t('paidBeforeTheDuePeriodCounted') : undefined}
              >
                {v.PayStatus === 'PAID' ? (v.PaidEarly ? t('paidEarly') : t('paid')) : v.PaidEarly ? t('partialEarly') : t('partial')}
              </Badge>
            )}
          </div>
          <p className="text-xs text-muted">
            {t('due2')} {fmtDate(v.DueDate)}
            {v.PayStatus === 'PARTIAL' && t('remainingV1', { v1: formatRp(v.Outstanding) })}
            {v.ConfStatus === 'CONFIRMED' && v.DiffAmount ? t('billV1VsUsual', { v1: formatRp(v.DiffAmount, { bSign: true }) }) : ''}
          </p>
          {v.AdjReason && (
            <p className="text-xs">
              <NoteText sText={v.AdjReason} sLabel={t('reason')} />
            </p>
          )}
        </div>
        <div className="text-right">
          <p className="font-semibold whitespace-nowrap text-ink">{formatRp(nAmount)}</p>
          {v.ConfStatus !== 'CONFIRMED' && v.Mode === 'ADJUSTMENT' && (
            <p className="text-xs text-faint">{t('estimate')}</p>
          )}
        </div>
      </div>

      {v.BlockedBy && v.Status === 'ACTIVE' && (
        <p className="mt-1 text-right text-xs text-faint">
          {t('pay')} {v.BlockedBy}/{v.Tenor} {t('first')}
        </p>
      )}
      {(v.CanConfirm || v.CanPay || v.CanUnconfirm) && (
        <div className="mt-1 flex flex-wrap items-center justify-end gap-x-4 gap-y-1 text-sm">
          {/* Salah Confirm: kembalikan ke belum dikonfirmasi (kontrak tanpa aktivitas lain bisa dihapus lagi) */}
          {v.CanUnconfirm && (
            <VoidAction
              sPath={`/schedules/${v.ScheduleId}/unconfirm`}
              sLabel={t('undoConfirm')}
              sConfirm={t('undo')}
              sSuccess={t('billConfirmationUndone')}
              onDone={onChanged}
            />
          )}
          {/* FLAT belum Confirm: Pay langsung (Confirm otomatis); ubah nominal hanya bila ada denda/biaya */}
          {v.CanConfirm && v.Mode === 'FLAT' && v.ConfStatus !== 'CONFIRMED' ? (
            <button type="button" onClick={() => setOpen('confirm')} className="text-xs text-faint hover:underline">
              {t('changeBillAmount')}
            </button>
          ) : (
            v.CanConfirm && (
              <button type="button" onClick={() => setOpen('confirm')} className="text-link hover:underline">
                {v.ConfStatus === 'CONFIRMED' ? t('changeBillAmount') : t('confirmAmount')}
              </button>
            )
          )}
          {v.CanPay && (
            <button
              type="button"
              onClick={() => setOpen('pay')}
              className="btn btn-success btn-sm"
            >
              {t('pay')}
            </button>
          )}
        </div>
      )}
      {sOpen === 'confirm' && (
        <Sheet sTitle={`${v.Provider} ${v.Seq}/${v.Tenor} · ${t('confirmAmount')}`} onClose={() => setOpen('')}>
          <ConfirmForm vBill={v} onDone={done} onCancel={() => setOpen('')} />
        </Sheet>
      )}
      {sOpen === 'pay' && (
        <Sheet sTitle={`${v.Provider} ${v.Seq}/${v.Tenor} · ${t('pay')}`} onClose={() => setOpen('')}>
          <PayForm vBill={v} aWallets={aWallets} onDone={done} onCancel={() => setOpen('')} />
        </Sheet>
      )}

      {aShownPay.length > 0 && (
        <ul className="mt-2 space-y-1 border-l-2 border-line pl-3 text-xs text-muted">
          {aShownPay.map((p) => (
            <li key={p.PaymentId} className={`flex flex-wrap items-center gap-x-2 ${p.Status === 'VOID' ? 'opacity-60' : ''}`}>
              <span className="min-w-0 flex-1">
                {p.Status === 'VOID' ? <s>{t('paid')} {formatRp(p.Amount)}</s> : t('paidV1', { v1: formatRp(p.Amount) })} · {p.Wallet} ·{' '}
                {fmtDate(p.Date)}
                {p.Early && p.Status === 'VALID' && t('early')}
                {p.Status === 'VOID' && <NoteText sText={p.VoidReason} sLabel={t('voided')} bBlock />}
              </span>
              {p.CanVoid && (
                <span className="ml-auto">
                  <VoidAction sPath={`/payments/${p.PaymentId}/void`} sSuccess={t('paymentVoided')} onDone={onChanged} />
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
      {nVoidPay > 0 && (
        <button type="button" onClick={() => setShowVoid(!bShowVoid)} className="mt-1 pl-3 text-xs text-faint hover:underline">
          {bShowVoid ? t('hideVoidedPayments') : t('showVoidpayVoidedPaymentV2', { voidPay: nVoidPay, v2: pl(nVoidPay) })}
        </button>
      )}
    </li>
  )
}
