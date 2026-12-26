// =========================
// DAFTAR PEMBAYARAN TERTAUT (dipakai tampilan Pohon & Kartu)
// Tiap pembayaran: Lihat di Expense / Split Bill (tersorot) · Batalkan (void, milik sendiri) · Lepas tautan
// - Uang bulanan -> void transaksi; tabungan goal -> void entri goal (uang kembali ke tabungan);
//   split bill -> void split bill-nya. Pembayaran pasangan hanya bisa dilihat.
// =========================
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { apiFetch } from '../../../shared/api.service.js'
import { fmtDate } from '../../../shared/dates.js'
import { formatRp } from '../../../shared/money.js'
import Sheet from '../../../shared/Sheet.jsx'
import { useToast } from '../../../shared/Toast.jsx'
import VoidAction from '../../../shared/VoidAction.jsx'
import { t } from '../../../i18n/index.js'
import { useSticky } from '../../../shared/sticky.js'

function viewLink(p) {
  if (p.Kind === 'SPLIT') return `/transactions?period=${p.Period}&splits=1&focus=split-${p.Id}`
  return `/transactions?period=${p.Period}&owner=${p.Mine ? 'me' : 'partner'}&focus=txn-${p.Id}`
}
function voidPath(p) {
  if (p.Kind === 'SPLIT') return `/splits/${p.Id}/void`
  if (p.Source === 'GOALSPEND') return `/goals/entries/${p.GoalTrxId}/void`
  return `/transactions/${p.Id}/void`
}

export default function PaymentList({ aPays, bCanEdit, onChanged, sKey, bOpenList = false }) {
  const toast = useToast()
  const [bOpen, setOpen] = useSticky(sKey ? `pays:${sKey}` : '', false)
  const [vAsk, setAsk] = useState(null)
  if (!aPays.length) return null

  async function unlink(p) {
    setAsk(null)
    try {
      await apiFetch('/goals/items/unlink', { sMethod: 'POST', vBody: p.Kind === 'SPLIT' ? { splitId: p.Id } : { transId: p.Id } })
      toast.success(t('unlinked'))
      onChanged()
    } catch (e) {
      toast.error(e.message)
    }
  }
  const src = (p) => (p.FromGoal ? t('payFromGoal') : p.Kind === 'SPLIT' ? 'split bill' : t('payFromMonthly'))

  return (
    <div className="text-xs text-muted">
      {!bOpenList && (
        <button type="button" className="cursor-pointer font-semibold text-body" onClick={() => setOpen(!bOpen)}>
          {bOpen ? '▾' : '▸'} {t('paymentsN', { n: aPays.length })}
        </button>
      )}
      {(bOpen || bOpenList) && (
        <ul className="mt-1 space-y-1">
          {aPays.map((p) => (
            <li key={`${p.Kind}${p.Id}`} className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
              <span>
                {fmtDate(p.Date)} · <b className="text-body">{formatRp(p.Amount)}</b> · {p.By}
                {p.Wallet ? ` · ${p.Wallet}` : ''} · <span className={p.FromGoal ? 'text-success' : ''}>{src(p)}</span>
                {p.Note ? ` · “${p.Note}”` : ''}
              </span>
              <span className="ml-auto flex flex-wrap gap-x-3">
                {p.Period && (
                  <Link to={viewLink(p)} className="font-semibold text-link hover:underline">
                    {p.Kind === 'SPLIT' ? t('viewInSplit') : t('viewInExpense')} ↗
                  </Link>
                )}
                {p.CanVoid ? (
                  <VoidAction
                    sPath={voidPath(p)}
                    sLabel={t('cancelPayment')}
                    sTitle={t('cancelPaymentQ')}
                    sConfirm={t('cancelPaymentGo')}
                    sDetail={`${fmtDate(p.Date)} · ${formatRp(p.Amount)} · ${src(p)} — ${p.Kind === 'SPLIT' ? t('cancelPaymentSplit') : p.FromGoal ? t('cancelPaymentGoal') : t('cancelPaymentMonthly')}`}
                    onDone={onChanged}
                  />
                ) : (
                  !p.Mine && <span className="text-faint">{t('ownerCancels', { name: p.By })}</span>
                )}
                {bCanEdit && (
                  <button type="button" className="cursor-pointer text-muted hover:underline" onClick={() => setAsk(p)}>
                    {t('unlink')}
                  </button>
                )}
              </span>
            </li>
          ))}
          <li className="pt-1 text-faint">{t('paymentListHint')}</li>
        </ul>
      )}
      {vAsk && (
        <Sheet sTitle={t('unlinkConfirmT')} onClose={() => setAsk(null)} sWidth="sm:max-w-sm">
          <p className="text-sm text-muted">{t('unlinkConfirmB', { amount: formatRp(vAsk.Amount), date: fmtDate(vAsk.Date) })}</p>
          <div className="mt-4 flex justify-end gap-2">
            <button type="button" className="btn" onClick={() => setAsk(null)}>{t('cancel')}</button>
            <button type="button" className="btn btn-danger" onClick={() => unlink(vAsk)}>{t('unlink')}</button>
          </div>
        </Sheet>
      )}
    </div>
  )
}
