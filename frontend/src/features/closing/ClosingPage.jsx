// =========================
// MYFFAFIN009 - PERIOD CLOSING (tahap ini: daftar periode & Geser Batas Periode)
// Close / Reopen ditambahkan di modul Period Closing.
// =========================
import { useEffect, useState } from 'react'
import { apiFetch } from '../../shared/api.service.js'
import { Notice } from '../../shared/AuthCard.jsx'
import FormField from '../../shared/FormField.jsx'
import { useToast } from '../../shared/Toast.jsx'

const vBADGE = {
  OPEN: 'bg-emerald-50 text-success',
  CLOSED: 'bg-slate-100 text-slate-600',
  LOCKED: 'bg-red-50 text-danger',
}

function fmt(sIso) {
  return new Date(`${sIso}T00:00:00`).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
}

function ShiftForm({ vPeriod, onDone, onCancel }) {
  const toast = useToast()
  const [sEnd, setEnd] = useState(vPeriod.End)
  const [sReason, setReason] = useState('')
  const [bBusy, setBusy] = useState(false)

  const nDays = Math.round((new Date(sEnd) - new Date(vPeriod.Start)) / 86400000) + 1

  async function submit(e) {
    e.preventDefault()
    setBusy(true)
    try {
      const vData = await apiFetch(`/periods/${vPeriod.Code}/shift-end`, {
        sMethod: 'POST',
        vBody: { newEnd: sEnd, reason: sReason },
      })
      const nMoved = Object.values(vData.Moved || {}).reduce((a, b) => a + b, 0)
      toast.success(`Period dates updated. ${nMoved} record(s) moved to the correct period.`)
      onDone(vData)
    } catch (vErr) {
      toast.error(vErr.message)
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} noValidate className="mt-3 space-y-3 rounded-xl border border-slate-200 bg-surface p-4">
      <p className="text-sm text-slate-600">
        Move the end of <b>{vPeriod.Label}</b>. The next period starts the day after. Transactions in the moved dates
        are re-assigned automatically.
      </p>
      <FormField
        sLabel="New end date"
        type="date"
        value={sEnd}
        onChange={(e) => setEnd(e.target.value)}
        sHint={`Period length: ${nDays} days (allowed 25-35)`}
        required
      />
      <FormField
        sLabel="Reason"
        value={sReason}
        maxLength={200}
        onChange={(e) => setReason(e.target.value)}
        placeholder="e.g. Salary paid early on the 22nd"
        required
      />
      <div className="flex gap-2">
        <button
          type="submit"
          disabled={bBusy}
          className="rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
        >
          {bBusy ? 'Saving…' : 'Save'}
        </button>
        <button type="button" onClick={onCancel} className="rounded-lg border border-slate-300 px-4 py-2 text-sm">
          Cancel
        </button>
      </div>
    </form>
  )
}

export default function ClosingPage() {
  const [vData, setData] = useState(null)
  const [sError, setError] = useState('')
  const [sShift, setShift] = useState('')

  useEffect(() => {
    apiFetch('/periods').then(setData).catch((vErr) => setError(vErr.message))
  }, [])

  if (sError) return <Notice>{sError}</Notice>
  if (!vData) return <p className="text-sm text-slate-500">Loading periods…</p>

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <section className="rounded-2xl bg-white p-5 shadow-sm">
        <h3 className="text-base font-semibold text-primary">Periods</h3>
        <p className="mt-1 text-sm text-slate-500">
          The current period and the 3 before it can still be corrected. Older periods are locked permanently.
        </p>

        <ul className="mt-3 divide-y divide-slate-100">
          {vData.Periods.map((v) => (
            <li key={v.Code} className="py-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-medium text-slate-800">{v.Label}</span>
                <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${vBADGE[v.Status]}`}>{v.Status}</span>
                {v.IsCurrent && (
                  <span className="rounded-full bg-blue-50 px-2 py-0.5 text-xs font-semibold text-accent">CURRENT</span>
                )}
                {v.ManualDate && (
                  <span className="rounded-full bg-amber-50 px-2 py-0.5 text-xs text-warning" title={v.DateChangeReason}>
                    dates edited
                  </span>
                )}
                {v.BeforeGoLive && (
                  <span
                    className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-600"
                    title="Before go-live: summary only (Initial Setup)"
                  >
                    HISTORY
                  </span>
                )}
                {v.Status === 'OPEN' && v.InWindow && !v.BeforeGoLive && sShift !== v.Code && (
                  <button
                    type="button"
                    onClick={() => setShift(v.Code)}
                    className="ml-auto text-sm text-accent hover:underline"
                  >
                    Shift end date
                  </button>
                )}
              </div>
              <p className="text-sm text-slate-500">
                {fmt(v.Start)} – {fmt(v.End)} · {v.Days} days
              </p>
              {sShift === v.Code && (
                <ShiftForm
                  vPeriod={v}
                  onCancel={() => setShift('')}
                  onDone={(vNew) => {
                    setData(vNew)
                    setShift('')
                  }}
                />
              )}
            </li>
          ))}
        </ul>
      </section>
    </div>
  )
}
