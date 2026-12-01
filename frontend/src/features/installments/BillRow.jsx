// Satu baris tagihan + aksi Confirm / Pay / riwayat pembayaran
import { useState } from 'react'
import { fmtDate } from '../../shared/dates.js'
import { formatRp } from '../../shared/money.js'
import VoidAction from '../../shared/VoidAction.jsx'
import { ConfirmForm, PayForm } from './BillActions.jsx'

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
  const done = () => {
    setOpen('')
    onChanged()
  }

  return (
    <li className={`py-3 ${v.Status === 'CANCELLED' ? 'opacity-50' : ''}`}>
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            {bShowProvider && <span className="font-medium text-slate-800">{v.Provider}</span>}
            <span className="text-sm text-slate-500">
              {v.Payoff ? 'Payoff' : `${v.Seq}/${v.Tenor}`}
            </span>
            {v.Status === 'CANCELLED' && <Badge sCls="bg-slate-100 text-slate-500">Cancelled</Badge>}
            {v.Historic && <Badge sCls="bg-slate-100 text-slate-500" sTitle="Paid before go-live">History</Badge>}
            {v.Overdue && <Badge sCls="bg-red-50 text-danger">Overdue</Badge>}
            {v.DueSoon && !v.Overdue && <Badge sCls="bg-amber-50 text-warning">Due soon</Badge>}
            {!v.Historic && v.Status === 'ACTIVE' && (
              <Badge sCls={v.ConfStatus === 'CONFIRMED' ? 'bg-blue-50 text-accent' : 'bg-slate-100 text-slate-600'}>
                {v.ConfStatus === 'CONFIRMED' ? 'Confirmed' : v.Mode === 'ADJUSTMENT' ? 'To confirm' : 'Fixed'}
              </Badge>
            )}
            {v.PayStatus !== 'UNPAID' && !v.Historic && (
              <Badge sCls={v.PayStatus === 'PAID' ? 'bg-emerald-50 text-success' : 'bg-amber-50 text-warning'}>
                {v.PayStatus === 'PAID' ? 'Paid' : 'Partial'}
              </Badge>
            )}
          </div>
          <p className="text-xs text-slate-500">
            Due {fmtDate(v.DueDate)}
            {v.ConfStatus === 'CONFIRMED' && v.DiffAmount ? ` · ${formatRp(v.DiffAmount, { bSign: true })} vs usual` : ''}
            {v.AdjReason ? ` · ${v.AdjReason}` : ''}
            {v.PayStatus === 'PARTIAL' && ` · remaining ${formatRp(v.Outstanding)}`}
          </p>
        </div>
        <div className="text-right">
          <p className="font-semibold whitespace-nowrap text-slate-800">{formatRp(nAmount)}</p>
          {v.ConfStatus !== 'CONFIRMED' && v.Mode === 'ADJUSTMENT' && (
            <p className="text-xs text-slate-400">estimate</p>
          )}
        </div>
      </div>

      {sOpen === '' && (v.CanConfirm || v.CanPay) && (
        <div className="mt-1 flex justify-end gap-3 text-sm">
          {v.CanConfirm && (
            <button type="button" onClick={() => setOpen('confirm')} className="text-accent hover:underline">
              {v.ConfStatus === 'CONFIRMED' ? 'Edit amount' : 'Confirm'}
            </button>
          )}
          {v.CanPay && (
            <button type="button" onClick={() => setOpen('pay')} className="font-semibold text-success hover:underline">
              Pay
            </button>
          )}
        </div>
      )}
      {sOpen === 'confirm' && <ConfirmForm vBill={v} onDone={done} onCancel={() => setOpen('')} />}
      {sOpen === 'pay' && <PayForm vBill={v} aWallets={aWallets} onDone={done} onCancel={() => setOpen('')} />}

      {v.Payments.length > 0 && (
        <ul className="mt-2 space-y-1 border-l-2 border-slate-100 pl-3 text-xs text-slate-600">
          {v.Payments.map((p) => (
            <li key={p.PaymentId} className={`flex flex-wrap items-center gap-2 ${p.Status === 'VOID' ? 'opacity-50' : ''}`}>
              <span>
                Paid {formatRp(p.Amount)} from {p.Wallet} on {fmtDate(p.Date)}
                {p.Status === 'VOID' && ` · VOID (${p.VoidReason})`}
              </span>
              {p.CanVoid && (
                <span className="ml-auto">
                  <VoidAction sPath={`/payments/${p.PaymentId}/void`} sSuccess="Payment voided" onDone={onChanged} />
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
    </li>
  )
}
