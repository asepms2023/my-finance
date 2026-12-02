// Geser Batas Periode (PROCMYFFAFINEDITPRD): ubah tanggal akhir periode OPEN, periode berikutnya ikut
import { useState } from 'react'
import { apiFetch } from '../../shared/api.service.js'
import FormField from '../../shared/FormField.jsx'
import { useToast } from '../../shared/Toast.jsx'

export default function ShiftForm({ vPeriod, onDone, onCancel }) {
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
