// Tombol Void dengan alasan wajib (inline, tanpa dialog browser)
import { useState } from 'react'
import { apiFetch } from './api.service.js'
import { useToast } from './Toast.jsx'
import { t } from '../i18n/index.js'

export default function VoidAction({ sPath, sLabel = t('void'), sConfirm = t('confirmVoid'), sSuccess = t('voided'), onDone }) {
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
        placeholder={t('reasonRequired')}
        className="min-w-0 flex-1 input input-sm"
      />
      <button
        type="submit"
        disabled={bBusy}
        className="btn btn-danger btn-sm"
      >
        {sConfirm}
      </button>
      <button type="button" onClick={() => setOpen(false)} className="text-sm text-muted">
        {t('cancel')}
      </button>
    </form>
  )
}
