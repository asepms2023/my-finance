// Satu kontrak: ringkasan, bunga (Formula G), jadwal lengkap, aksi
import { useState } from 'react'
import { apiFetch } from '../../shared/api.service.js'
import { Chevron, PagedList } from '../../shared/Collapsible.jsx'
import { fmtDate, todayWib } from '../../shared/dates.js'
import FormField from '../../shared/FormField.jsx'
import MoneyInput from '../../shared/MoneyInput.jsx'
import { formatRp } from '../../shared/money.js'
import { useToast } from '../../shared/Toast.jsx'
import VoidAction from '../../shared/VoidAction.jsx'
import BillRow from './BillRow.jsx'
import ContractForm from './ContractForm.jsx'

const vLIAB = { PAYLATER: 'PayLater', CREDITCARD: 'Card installment', LOAN: 'Loan', OTHER: 'Other' }

function CloseEarlyForm({ vC, onDone, onCancel }) {
  const toast = useToast()
  const [sAmount, setAmount] = useState('')
  const [sDate, setDate] = useState(todayWib())
  const [bBusy, setBusy] = useState(false)
  async function submit(e) {
    e.preventDefault()
    setBusy(true)
    try {
      const vRes = await apiFetch(`/installments/${vC.InstallmentId}/close-early`, {
        sMethod: 'POST',
        vBody: { payoffAmount: sAmount || '0', dueDate: sDate },
      })
      toast.success(`Payoff bill created; ${vRes.Cancelled} upcoming bill(s) cancelled`)
      onDone()
    } catch (vErr) {
      toast.error(vErr.message)
      setBusy(false)
    }
  }
  return (
    <form onSubmit={submit} noValidate className="mt-3 space-y-3 rounded-xl border border-slate-200 bg-surface p-3">
      <p className="text-sm text-slate-600">
        Upcoming bills that are not confirmed or paid will be cancelled and replaced by one payoff bill. Pay it afterwards
        from the Bills tab.
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        <MoneyInput sLabel="Payoff amount (from the provider app)" sValue={sAmount} onChange={setAmount} />
        <FormField sLabel="Payoff date" type="date" value={sDate} onChange={(e) => setDate(e.target.value)} />
      </div>
      <div className="flex gap-2">
        <button type="submit" disabled={bBusy} className="rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">
          Create payoff bill
        </button>
        <button type="button" onClick={onCancel} className="rounded-lg border border-slate-300 px-4 py-2 text-sm">
          Cancel
        </button>
      </div>
    </form>
  )
}

export default function ContractCard({ vC, vOptions, onChanged }) {
  const [bOpen, setOpen] = useState(false)
  const [vDetail, setDetail] = useState(null)
  const [sMode, setMode] = useState('') // '' | 'edit' | 'close'
  const vI = vC.Interest || {}
  const nPct = vC.ActiveCount ? Math.round((vC.PaidCount / vC.ActiveCount) * 100) : 0

  const loadDetail = () => apiFetch(`/installments/${vC.InstallmentId}`).then(setDetail).catch(() => {})
  const toggle = () => {
    if (!bOpen) loadDetail()
    setOpen(!bOpen)
  }
  const changed = () => {
    setMode('')
    onChanged()
    if (bOpen) loadDetail()
  }

  if (sMode === 'edit') {
    return <ContractForm vOptions={vOptions} vContract={vC} onSaved={changed} onCancel={() => setMode('')} />
  }

  return (
    <div className={`rounded-xl border border-slate-200 p-4 ${vC.Status !== 'ACTIVE' ? 'opacity-60' : ''}`}>
      <div className="flex flex-wrap items-start gap-2">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold text-slate-800">{vC.Provider}</span>
            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600">{vLIAB[vC.LiabType]}</span>
            {vC.Status !== 'ACTIVE' && (
              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600">{vC.Status}</span>
            )}
            {vC.Overdue > 0 && (
              <span className="rounded-full bg-red-50 px-2 py-0.5 text-xs font-semibold text-danger">{vC.Overdue} overdue</span>
            )}
          </div>
          <p className="text-xs text-slate-500">
            {formatRp(vC.BaseAmount)} × {vC.Tenor} · due day {vC.DueDay} · {fmtDate(vC.FirstDue)} – {fmtDate(vC.LastDue)}
            {vC.DefaultMode === 'ADJUSTMENT' && ' · amount varies'}
          </p>
        </div>
        <div className="text-right">
          <p className="text-xs text-slate-500">Remaining</p>
          <p className="font-bold text-danger">{formatRp(vC.Outstanding)}</p>
        </div>
      </div>

      <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-100">
        <div className="h-full bg-success" style={{ width: `${nPct}%` }} />
      </div>
      <p className="mt-1 text-xs text-slate-500">
        {vC.PaidCount}/{vC.ActiveCount} paid
        {vC.NextDue && ` · next ${fmtDate(vC.NextDue)} (${formatRp(vC.NextAmount)})`}
      </p>

      {vI.InterestTotal !== undefined && (
        <div className="mt-2 grid grid-cols-2 gap-2 rounded-lg bg-surface p-2 text-xs sm:grid-cols-4">
          <div>
            <p className="text-slate-500">Loan</p>
            <p className="font-semibold">{formatRp(vC.Principal)}</p>
          </div>
          <div>
            <p className="text-slate-500">Interest / month</p>
            <p className="font-semibold">
              {formatRp(vI.InterestPerMonth)} ({vI.RatePerMonthPct}%)
            </p>
          </div>
          <div>
            <p className="text-slate-500">Planned interest</p>
            <p className="font-semibold">
              {formatRp(vI.InterestTotal)} ({vI.RateTotalPct}%)
            </p>
          </div>
          <div>
            <p className="text-slate-500">Projected total cost</p>
            <p className="font-semibold text-warning">
              {formatRp(vI.ProjectedCost)} ({vI.ProjectedCostPct}%)
            </p>
          </div>
        </div>
      )}
      {vI.InterestTotal === undefined && vI.AdjustmentTotal !== undefined && vI.AdjustmentTotal - (vI.HistoryAdjustment || 0) !== 0 && (
        <p className="mt-2 text-xs text-warning">
          Extra cost from confirmed adjustments: {formatRp(vI.AdjustmentTotal - (vI.HistoryAdjustment || 0))}
        </p>
      )}
      {vI.HistoryAdjustment !== undefined && vI.HistoryAdjustment !== 0 && (
        <p className="mt-1 text-xs text-warning">
          {vI.HistoryAdjustment > 0 ? 'Extra paid before go-live (fees/penalties)' : 'Paid less than scheduled before go-live'}:{' '}
          {formatRp(Math.abs(vI.HistoryAdjustment))} (from &quot;Total already paid&quot; vs {vC.HistPaidCount} ×{' '}
          {formatRp(vC.BaseAmount)})
        </p>
      )}
      {vI.LowInstallment && <p className="mt-1 text-xs text-danger">Installment is lower than principal per month.</p>}

      <div className="mt-2 flex flex-wrap gap-3 text-sm">
        <button type="button" onClick={toggle} aria-expanded={bOpen} className="flex items-center gap-1 text-accent hover:underline">
          <Chevron bOpen={bOpen} />
          Schedule
        </button>
        {vC.CanEdit && (
          <>
            <button type="button" onClick={() => setMode('edit')} className="text-accent hover:underline">
              Edit
            </button>
            {vC.Locked ? (
              <button type="button" onClick={() => setMode(sMode === 'close' ? '' : 'close')} className="text-slate-600 hover:underline">
                Close early
              </button>
            ) : (
              <VoidAction
                sPath={`/installments/${vC.InstallmentId}/cancel`}
                sLabel="Delete"
                sConfirm="Confirm delete"
                sSuccess="Installment deleted"
                onDone={onChanged}
              />
            )}
          </>
        )}
      </div>

      {sMode === 'close' && <CloseEarlyForm vC={vC} onDone={changed} onCancel={() => setMode('')} />}

      {bOpen && !vDetail && <p className="mt-2 border-t border-slate-100 py-2 text-sm text-slate-500">Loading…</p>}
      {bOpen && vDetail && (
        // 3 baris per halaman, dimulai dari tagihan pertama yang belum lunas
        <PagedList
          aItems={vDetail.Schedules}
          sTag="ul"
          className="mt-2 divide-y divide-slate-100 border-t border-slate-100"
          nStartAt={Math.max(0, vDetail.Schedules.findIndex((x) => x.PayStatus !== 'PAID'))}
          renderItem={(s) => (
            <BillRow key={s.ScheduleId} vBill={s} aWallets={vOptions.Wallets} onChanged={changed} bShowProvider={false} />
          )}
        />
      )}
    </div>
  )
}
