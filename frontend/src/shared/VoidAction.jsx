// Tombol Void dengan alasan wajib (inline, tanpa dialog browser)
import { useState } from 'react'
import { apiFetch } from './api.service.js'
import { useToast } from './Toast.jsx'

export default function VoidAction({ sPath, sLabel = 'Void', sConfirm = 'Confirm void', sSuccess = 'Voided', onDone }) {
  const toast = useToast()
  const [bOpen, setOpen] = useState(false)
  const [sReason, setReason] = useState('')
  const [bBusy, setBusy] = useState(false)

  async function submit(e) {
    e.preventDefault()
    setBusy(true)
    try {
      await apiFetch(sPath, { sMethod: 'POST', vBody: { reason: sReason } })
      toast.success(sSuccess)
      setOpen(false)
      onDone()
    } catch (vErr) {
      toast.error(vErr.message)
    } finally {
      setBusy(false)
    }
  }

  if (!bOpen) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="text-danger hover:underline">
        {sLabel}
      </button>
    )
  }
  return (
    <form onSubmit={submit} className="flex w-full flex-wrap items-center gap-2">
      <input
        autoFocus
        value={sReason}
        maxLength={200}
        onChange={(e) => setReason(e.target.value)}
        placeholder="Reason (required)"
        className="min-w-0 flex-1 rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
      />
      <button
        type="submit"
        disabled={bBusy}
        className="rounded-lg bg-danger px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-50"
      >
        {sConfirm}
      </button>
      <button type="button" onClick={() => setOpen(false)} className="text-sm text-slate-500">
        Cancel
      </button>
    </form>
  )
}
