// Initial Setup langkah 6: konfirmasi selesai (BSETUPDONE). Tidak bisa dibatalkan.
// FinishInfo = penjelasan (di dalam daftar langkah); FinishSetup = tombol (selalu terlihat di bawah daftar)
import { useState } from 'react'
import { apiFetch } from '../../shared/api.service.js'
import { useToast } from '../../shared/Toast.jsx'

export function FinishInfo({ vSetup }) {
  if (vSetup.SetupDone) return <p className="text-sm text-success">Finished. Go-live {vSetup.GoLive}.</p>
  return (
    <div className="text-sm text-muted">
      <p>Locks the starting data so it cannot change silently. Click it once, after everything above is correct. After finishing:</p>
      <ul className="mt-1 list-disc space-y-1 pl-5 text-xs">
        <li>The go-live date can no longer be changed.</li>
        <li>Opening wallet balances are locked.</li>
        <li>New goals cannot get a “balance before go-live”; use Deposit instead.</li>
        <li>Summaries of the 3 periods can only be edited while those periods are inside the 3-period window.</li>
        <li>This applies to both of you and cannot be undone.</li>
      </ul>
    </div>
  )
}

export default function FinishSetup({ vSetup, onDone }) {
  const toast = useToast()
  const [bConfirm, setConfirm] = useState(false)
  const [bBusy, setBusy] = useState(false)

  if (vSetup.SetupDone) {
    return <p className="text-sm text-success">Initial Setup is finished. Go-live {vSetup.GoLive}.</p>
  }

  async function finish() {
    setBusy(true)
    try {
      const vData = await apiFetch('/setup/finish', { sMethod: 'POST' })
      toast.success('Initial Setup finished')
      onDone(vData)
    } catch (vErr) {
      toast.error(vErr.message)
      setBusy(false)
    }
  }

  return (
    <div className="space-y-2 text-sm text-muted">
      {vSetup.FinishBlockers?.length > 0 && (
        <ul className="rounded-lg bg-warning-soft p-3 text-xs text-warning">
          {vSetup.FinishBlockers.map((s) => (
            <li key={s}>• {s}</li>
          ))}
        </ul>
      )}
      {!bConfirm ? (
        <button
          type="button"
          disabled={vSetup.FinishBlockers?.length > 0}
          onClick={() => setConfirm(true)}
          className="rounded-lg bg-strong px-4 py-2 text-sm font-semibold text-on-strong disabled:opacity-40"
        >
          Finish Setup
        </button>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-semibold text-danger">Sure? This cannot be undone.</span>
          <button type="button" disabled={bBusy} onClick={finish} className="rounded-lg bg-danger px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">
            {bBusy ? 'Please wait…' : 'Yes, finish'}
          </button>
          <button type="button" onClick={() => setConfirm(false)} className="rounded-lg border border-line-strong px-4 py-2 text-sm">
            Cancel
          </button>
        </div>
      )}
    </div>
  )
}
