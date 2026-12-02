// =========================
// MYFFAFIN004 - INSTALLMENTS & BILLS
// Tab Bills: tagihan per periode (Confirm FLAT/ADJUSTMENT, Pay). Tab Contracts: kontrak cicilan.
// =========================
import { useCallback, useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { apiFetch } from '../../shared/api.service.js'
import { Collapsible, PagedList } from '../../shared/Collapsible.jsx'
import { Notice } from '../../shared/AuthCard.jsx'
import { formatRp } from '../../shared/money.js'
import PeriodSelect from '../../shared/PeriodSelect.jsx'
import useFocusTarget from '../../shared/useFocusTarget.js'
import BillRow from './BillRow.jsx'
import ContractCard from './ContractCard.jsx'
import ContractForm from './ContractForm.jsx'

function Card({ sLabel, sValue, sCls = 'text-primary', sHint }) {
  return (
    <div className="rounded-2xl bg-white p-4 shadow-sm">
      <p className="text-xs text-slate-500">{sLabel}</p>
      <p className={`mt-1 text-lg font-bold ${sCls}`}>{sValue}</p>
      {sHint && <p className="text-xs text-slate-400">{sHint}</p>}
    </div>
  )
}

export default function InstallmentsPage() {
  const [sTab, setTab] = useState('bills')
  const [sOwner, setOwner] = useState('me')
  const [vParams] = useSearchParams()
  const [sPeriod, setPeriod] = useState(vParams.get('period') || '')
  const [bClosed, setClosed] = useState(false)
  const [vBills, setBills] = useState(null)
  const [vContracts, setContracts] = useState(null)
  const [vOptions, setOptions] = useState(null)
  const [sError, setError] = useState('')
  const [bAdding, setAdding] = useState(false)

  const load = useCallback(() => {
    const sQ = new URLSearchParams({ owner: sOwner })
    if (sPeriod) sQ.set('period', sPeriod)
    apiFetch(`/installments/bills?${sQ}`).then(setBills).catch((e) => setError(e.message))
    apiFetch(`/installments?owner=${sOwner}&includeClosed=${bClosed}`).then(setContracts).catch((e) => setError(e.message))
    apiFetch('/installments/options').then(setOptions).catch(() => {})
  }, [sOwner, sPeriod, bClosed])

  useEffect(load, [load])
  useFocusTarget(Boolean(vBills && vContracts && vOptions))

  if (sError) return <Notice>{sError}</Notice>
  if (!vBills || !vContracts || !vOptions) return <p className="text-sm text-slate-500">Loading…</p>

  const bMine = vBills.Owner === 'me'
  const bFocus = Boolean(vParams.get('focus')) // dibuka dari link Overview -> tampilkan semua agar tagihannya terlihat
  const vS = vBills.Summary

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      {!vOptions.GoLive && (
        <Notice sType="warn">
          Set the go-live date first (
          <Link to="/settings" className="underline">
            Initial Setup
          </Link>
          ).
        </Notice>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <div className="flex overflow-hidden rounded-lg border border-slate-300 text-sm">
          {[
            ['bills', 'Bills'],
            ['contracts', 'Contracts'],
          ].map(([k, s]) => (
            <button
              key={k}
              type="button"
              onClick={() => setTab(k)}
              className={`px-4 py-2 ${sTab === k ? 'bg-accent text-white' : 'bg-white text-slate-600'}`}
            >
              {s}
            </button>
          ))}
        </div>
        {vBills.PartnerName && (
          <div className="flex overflow-hidden rounded-lg border border-slate-300 text-sm">
            {[
              ['me', 'Me'],
              ['partner', vBills.PartnerName],
            ].map(([k, s]) => (
              <button
                key={k}
                type="button"
                onClick={() => (setOwner(k), setAdding(false))}
                className={`px-3 py-2 ${sOwner === k ? 'bg-primary text-white' : 'bg-white text-slate-600'}`}
              >
                {s}
              </button>
            ))}
          </div>
        )}
        {sTab === 'bills' && <PeriodSelect aPeriods={vBills.Periods} sValue={vBills.Period} onChange={setPeriod} />}
        {sTab === 'contracts' && (
          <label className="flex items-center gap-1 text-sm text-slate-600">
            <input type="checkbox" checked={bClosed} onChange={(e) => setClosed(e.target.checked)} /> Show closed
          </label>
        )}
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Card
          sLabel="Bills counted this period"
          sValue={formatRp(vS.DebtPlan)}
          sHint="early payments count when paid; buffer for varying bills"
        />
        <Card sLabel="Still to pay (shown)" sValue={formatRp(vS.Unpaid)} sCls="text-warning" />
        <Card sLabel="Total installment debt" sValue={formatRp(vS.DebtOutstanding)} sCls="text-danger" />
        <Card
          sLabel="Overdue / due ≤3 days"
          sValue={`${vS.Overdue} / ${vS.DueSoon}`}
          sCls={vS.Overdue > 0 ? 'text-danger' : 'text-primary'}
        />
      </div>

      {sTab === 'bills' && (
        <Collapsible
          sTitle={bMine ? 'My bills' : `${vBills.PartnerName}'s bills (view only)`}
          sSub={`${vBills.Bills.length} bill(s)`}
          bForceOpen={bFocus}
        >
          <p className="text-xs text-slate-500">
            Confirm sets this month&apos;s amount (counted as expense). Pay takes money from your wallet. Unpaid bills from
            earlier periods stay here until paid.
          </p>
          <PagedList
            aItems={vBills.Bills}
            sTag="ul"
            sEmpty="No bills in this period."
            sResetKey={`${sOwner}-${vBills.Period}`}
            bStartAll={bFocus}
            className="mt-2 divide-y divide-slate-100"
            renderItem={(b) => <BillRow key={b.ScheduleId} vBill={b} aWallets={vOptions.Wallets} onChanged={load} />}
          />
        </Collapsible>
      )}

      {sTab === 'contracts' && (
        <Collapsible
          sTitle={bMine ? 'My installments' : `${vContracts.PartnerName}'s installments (view only)`}
          sSub={`${vContracts.Contracts.length} installment(s)`}
          bForceOpen={bAdding}
          aside={
            bMine &&
            vOptions.GoLive &&
            !bAdding && (
              <button type="button" onClick={() => setAdding(true)} className="rounded-lg bg-accent px-3 py-1.5 text-sm font-semibold text-white">
                + Add installment
              </button>
            )
          }
        >
          <p className="mb-3 text-xs text-slate-500">
            PayLater, loans and card installments. Normal credit card spending is recorded as expenses from the credit card
            wallet, not here.
          </p>
          {bAdding && (
            <ContractForm vOptions={vOptions} onSaved={() => (setAdding(false), load())} onCancel={() => setAdding(false)} />
          )}
          {vContracts.Contracts.length === 0 && !bAdding && <p className="text-sm text-slate-500">No installments.</p>}
          <PagedList
            aItems={vContracts.Contracts}
            sResetKey={sOwner}
            className="mt-3 space-y-3"
            renderItem={(c) => <ContractCard key={c.InstallmentId} vC={c} vOptions={vOptions} onChanged={load} />}
          />
        </Collapsible>
      )}
    </div>
  )
}
