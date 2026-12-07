// =========================
// DAFTAR "TO CONFIRM" (BRD 6.11): item transaksi berulang di periode terpilih
// PENDING belum memengaruhi saldo. Confirm -> transaksi/transfer biasa. Skip bila bulan ini tidak terjadi.
// =========================
import { useCallback, useEffect, useState } from 'react'
import { apiFetch } from '../../shared/api.service.js'
import { fmtDate, todayWib } from '../../shared/dates.js'
import FormField from '../../shared/FormField.jsx'
import MoneyInput from '../../shared/MoneyInput.jsx'
import { formatRp } from '../../shared/money.js'
import { Collapsible, PagedList } from '../../shared/Collapsible.jsx'
import { useToast } from '../../shared/Toast.jsx'
import VoidAction from '../../shared/VoidAction.jsx'
import NoteText from '../../shared/NoteText.jsx'

const vTYPE = {
  INCOME: 'bg-emerald-50 text-success',
  EXPENSE: 'bg-red-50 text-danger',
  TRANSFER: 'bg-blue-50 text-accent',
}

function ConfirmForm({ vItem, onDone, onCancel }) {
  const toast = useToast()
  const [sAmount, setAmount] = useState(String(vItem.SuggestedAmount))
  const [sDate, setDate] = useState(vItem.DueDate <= todayWib() ? vItem.DueDate : todayWib())
  const [bBusy, setBusy] = useState(false)

  async function submit(e) {
    e.preventDefault()
    setBusy(true)
    try {
      const vRes = await apiFetch(`/recurring/items/${vItem.ItemId}/confirm`, {
        sMethod: 'POST',
        vBody: { amount: sAmount || '0', date: sDate },
      })
      toast.success(`${vItem.Name} confirmed`)
      vRes.Warnings?.forEach((s) => toast.info(s))
      onDone()
    } catch (vErr) {
      toast.error(vErr.message)
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} noValidate className="mt-2 space-y-3 rounded-xl border border-slate-200 bg-surface p-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <MoneyInput
          sLabel={vItem.Mode === 'ADJUSTMENT' ? 'Actual amount this month' : 'Amount'}
          sValue={sAmount}
          onChange={setAmount}
          sHint={vItem.Mode === 'ADJUSTMENT' ? 'Pre-filled with last month’s amount' : ''}
        />
        <FormField sLabel="Date" type="date" value={sDate} max={todayWib()} onChange={(e) => setDate(e.target.value)} />
      </div>
      <div className="flex gap-2">
        <button
          type="submit"
          disabled={bBusy}
          className="rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
        >
          {bBusy ? 'Saving…' : 'Confirm'}
        </button>
        <button type="button" onClick={onCancel} className="rounded-lg border border-slate-300 px-4 py-2 text-sm">
          Cancel
        </button>
      </div>
    </form>
  )
}

export default function ToConfirmList({ sPeriod, nVersion, onChanged }) {
  const toast = useToast()
  const [vData, setData] = useState(null)
  const [nOpen, setOpen] = useState(0)

  const load = useCallback(() => {
    const sQ = sPeriod ? `?period=${sPeriod}` : ''
    apiFetch(`/recurring/items${sQ}`).then(setData).catch(() => setData(null))
  }, [sPeriod])

  useEffect(load, [load, nVersion])

  if (!vData || vData.Items.length === 0) return null

  const changed = () => {
    setOpen(0)
    load()
    onChanged()
  }

  async function act(vItem, sAction, vBody) {
    try {
      await apiFetch(`/recurring/items/${vItem.ItemId}/${sAction}`, { sMethod: 'POST', vBody })
      toast.success(sAction === 'skip' ? `${vItem.Name} skipped` : `${vItem.Name} back to To confirm`)
      changed()
    } catch (vErr) {
      toast.error(vErr.message)
    }
  }

  return (
    <Collapsible
      sTitle={
        <>
          To confirm {vData.DueCount > 0 && <span className="ml-1 rounded-full bg-warning px-2 text-xs text-white">{vData.DueCount}</span>}
        </>
      }
      sSub="Recurring items for this period. They do not change any balance until you confirm them."
    >
      <PagedList
        aItems={vData.Items}
        sTag="ul"
        sResetKey={sPeriod}
        renderItem={(v) => (
          <li key={v.ItemId} className={`py-3 ${v.Status === 'SKIPPED' ? 'opacity-60' : ''}`}>
            <div className="flex items-start gap-3">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium text-slate-800">{v.Name}</span>
                  <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${vTYPE[v.Type]}`}>
                    {v.Type === 'TRANSFER' ? `Transfer · ${v.TrfType}` : v.Type}
                  </span>
                  {v.Mode === 'ADJUSTMENT' && (
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600">varies</span>
                  )}
                  {v.Status === 'CONFIRMED' && (
                    <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-success">Confirmed</span>
                  )}
                  {v.Status === 'SKIPPED' && (
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600">Skipped</span>
                  )}
                  {v.Status === 'PENDING' && !v.IsDue && (
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-500">Upcoming</span>
                  )}
                </div>
                <p className="text-xs text-slate-500">
                  {fmtDate(v.DueDate)} · {v.Wallet}
                  {v.ToWallet && ` → ${v.ToWallet}`}
                </p>
                <p className="text-xs">
                  <NoteText sText={v.Note} />
                </p>
              </div>
              <span className="font-semibold whitespace-nowrap text-slate-800">
                {formatRp(v.ActualAmount ?? v.PlanAmount)}
              </span>
            </div>

            {v.Status === 'PENDING' && nOpen !== v.ItemId && (
              <div className="mt-1 flex items-center justify-end gap-4 text-sm">
                <button type="button" onClick={() => act(v, 'skip', { note: null })} className="text-slate-500 hover:underline">
                  Skip this month
                </button>
                <button
                  type="button"
                  onClick={() => setOpen(v.ItemId)}
                  className="rounded-lg bg-accent px-3 py-1 font-semibold text-white"
                >
                  Confirm
                </button>
              </div>
            )}
            {nOpen === v.ItemId && <ConfirmForm vItem={v} onDone={changed} onCancel={() => setOpen(0)} />}
            {v.Status === 'SKIPPED' && (
              <div className="mt-1 flex justify-end text-sm">
                <button type="button" onClick={() => act(v, 'unskip')} className="text-accent hover:underline">
                  Restore
                </button>
              </div>
            )}
            {v.Status === 'CONFIRMED' && (
              <div className="mt-1 flex justify-end text-sm">
                <VoidAction
                  sPath={`/recurring/items/${v.ItemId}/undo`}
                  sLabel="Undo confirm"
                  sConfirm="Undo"
                  sSuccess="Confirmation undone"
                  onDone={changed}
                />
              </div>
            )}
          </li>
        )}
      />
    </Collapsible>
  )
}
