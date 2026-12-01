// Form kontrak cicilan (baru / ubah). Mendukung cicilan yang sudah berjalan sebelum go-live.
import { useEffect, useState } from 'react'
import { apiFetch } from '../../shared/api.service.js'
import FormField from '../../shared/FormField.jsx'
import MoneyInput from '../../shared/MoneyInput.jsx'
import { formatRp } from '../../shared/money.js'
import { useToast } from '../../shared/Toast.jsx'

const vLIAB = { PAYLATER: 'PayLater', CREDITCARD: 'Credit card installment', LOAN: 'Loan', OTHER: 'Other' }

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
        },
  )
  const [nBefore, setBefore] = useState(0)
  const [bBusy, setBusy] = useState(false)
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
        },
      })
      toast.success(bEdit ? 'Installment updated' : 'Installment created')
      vRes.Warnings?.forEach((s) => toast.info(s))
      onSaved()
    } catch (vErr) {
      toast.error(vErr.message)
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-3 rounded-xl border border-slate-200 bg-surface p-4">
      <h4 className="font-semibold text-primary">{bEdit ? 'Edit installment' : 'Add installment'}</h4>
      {bLocked && (
        <p className="text-xs text-warning">
          Bills were already confirmed or paid: only the name, default mode and note can be changed.
        </p>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        <FormField sLabel="Provider / name" value={vF.provider} maxLength={50} onChange={set('provider')} placeholder="e.g. Kredivo HP" />
        <label className="block">
          <span className="text-sm font-medium text-slate-700">Type</span>
          <select
            value={vF.liabType}
            disabled={bLocked}
            onChange={set('liabType')}
            className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 disabled:bg-slate-100"
          >
            {Object.entries(vLIAB).map(([k, s]) => (
              <option key={k} value={k}>
                {s}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <MoneyInput sLabel="Monthly installment" sValue={vF.baseAmount} onChange={set('baseAmount')} disabled={bLocked} />
        <FormField sLabel="Tenor (months)" type="number" min={1} max={vOptions.MaxTenor} value={vF.tenor} onChange={set('tenor')} disabled={bLocked} />
        <FormField sLabel="Due day (1-31)" type="number" min={1} max={31} value={vF.dueDay} onChange={set('dueDay')} disabled={bLocked} />
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <FormField
          sLabel="First due month"
          type="month"
          value={vF.firstDueMonth}
          onChange={set('firstDueMonth')}
          disabled={bLocked}
          sHint="Month of the 1st installment (even if it was before go-live)"
        />
        <label className="block">
          <span className="text-sm font-medium text-slate-700">Monthly amount</span>
          <select
            value={vF.defaultMode}
            onChange={set('defaultMode')}
            className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5"
          >
            <option value="FLAT">Fixed every month (FLAT)</option>
            <option value="ADJUSTMENT">Can change, confirm each month (ADJUSTMENT)</option>
          </select>
        </label>
      </div>

      <MoneyInput
        sLabel="Total loan / item price (optional)"
        sValue={vF.principal}
        onChange={set('principal')}
        disabled={bLocked}
        sHint={
          nInterest !== null
            ? `Total interest ${formatRp(nInterest)} (${((nInterest / nPrincipal) * 100).toFixed(2)}%) · total to pay ${formatRp(nBase * nTenor)}`
            : 'The amount borrowed or the item price (not the monthly installment). Fill it to see the interest you pay.'
        }
      />
      {nPrincipal > 0 && nBase > 0 && nPrincipal <= nBase && nTenor > 1 && (
        <p className="-mt-2 text-xs font-semibold text-danger">
          Total loan is not larger than one installment — did you enter the monthly amount?
        </p>
      )}
      {nPrincipal > nBase && nInterest !== null && nInterest > nPrincipal && (
        <p className="-mt-2 text-xs font-semibold text-danger">Interest is over 100% — check the total loan.</p>
      )}
      {nPrincipal > 0 && nInterest !== null && nInterest < 0 && (
        <p className="-mt-2 text-xs font-semibold text-danger">
          Installment × tenor is less than the total loan — check the numbers.
        </p>
      )}

      {nBefore > 0 && !bLocked && (
        <div className="space-y-3 rounded-lg border border-amber-200 bg-amber-50 p-3">
          <p className="text-sm text-slate-700">
            <b>{nBefore}</b> installment(s) were due before go-live ({vOptions.GoLive}). How many were already paid?
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            <FormField
              sLabel="Already paid (times)"
              type="number"
              min={0}
              max={nBefore}
              value={vF.histPaidCount}
              onChange={set('histPaidCount')}
              sHint="Unpaid ones will show as Overdue."
            />
            <div>
              <MoneyInput
                sLabel="Total already paid (optional)"
                sValue={vF.histPaidAmount}
                onChange={set('histPaidAmount')}
                sHint="Leave empty unless you paid fees/penalties; the difference counts as extra cost."
              />
              {Number(vF.histPaidAmount) > 0 &&
                nBase > 0 &&
                Number(vF.histPaidAmount) < Number(vF.histPaidCount || 0) * nBase && (
                  <p className="mt-1 text-xs font-semibold text-danger">
                    Less than {vF.histPaidCount} × {formatRp(nBase)} = {formatRp(Number(vF.histPaidCount) * nBase)}. Leave
                    empty unless you paid extra fees.
                  </p>
                )}
            </div>
          </div>
        </div>
      )}

      <FormField sLabel="Note (optional)" value={vF.note} maxLength={200} onChange={set('note')} />

      <div className="flex gap-2">
        <button type="submit" disabled={bBusy} className="rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">
          {bBusy ? 'Saving…' : 'Save'}
        </button>
        <button type="button" onClick={onCancel} className="rounded-lg border border-slate-300 px-4 py-2 text-sm">
          Cancel
        </button>
      </div>
    </form>
  )
}
