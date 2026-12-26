// Tombol Void dengan alasan wajib: alasan diisi di kotak dialog di tengah layar (lembar dari bawah di HP)
import { useState } from 'react'
import { apiFetch } from './api.service.js'
import Sheet from './Sheet.jsx'
import { useToast } from './Toast.jsx'
import { t } from '../i18n/index.js'

export default function VoidAction({ sPath, sLabel = t('void'), sConfirm = t('confirmVoid'), sSuccess = t('voided'), onDone, sDetail, sTitle }) {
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

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="text-danger hover:underline">
        {sLabel}
      </button>
      {bOpen && (
        <Sheet sTitle={sTitle || sLabel} onClose={() => setOpen(false)} sWidth="sm:max-w-md">
          <form onSubmit={submit} className="space-y-3">
            {sDetail && <p className="rounded-lg bg-sunken px-3 py-2 text-sm text-body">{sDetail}</p>}
            <input
              autoFocus
              value={sReason}
              maxLength={200}
              onChange={(e) => setReason(e.target.value)}
              placeholder={t('reasonRequired')}
              aria-label={t('reasonRequired')}
              className="input w-full"
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setOpen(false)} className="btn">
                {t('cancel')}
              </button>
              <button type="submit" disabled={bBusy || !sReason.trim()} className="btn btn-danger">
                {sConfirm}
              </button>
            </div>
          </form>
        </Sheet>
      )}
    </>
  )
}
