// Banner Period Closing di Overview:
// - periode sudah berakhir & belum ditutup -> ajakan Close (dengan tanggal tutup otomatis)
// - periode ditutup otomatis, saldo belum dicek -> Review / Reopen (alasan terisi otomatis) / Numbers are fine
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { apiFetch } from '../../shared/api.service.js'
import { fmtDate } from '../../shared/dates.js'
import { useToast } from '../../shared/Toast.jsx'

function AutoClosed({ p, onChanged }) {
  const toast = useToast()
  const [bBusy, setBusy] = useState(false)
  async function act(sPath, vBody, sOk) {
    setBusy(true)
    try {
      await apiFetch(sPath, { sMethod: 'POST', vBody })
      toast.success(sOk)
      onChanged()
    } catch (e) {
      toast.error(e.message)
      setBusy(false)
    }
  }
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-warning/40 bg-warning-soft p-4 text-sm">
      <p className="min-w-0 flex-1 text-body">
        <b>{p.Label}</b> was closed automatically. Wallet balances were not checked.
      </p>
      <Link to={`/closing?period=${p.Code}`} className="btn btn-sm">
        Review
      </Link>
      <button
        type="button"
        disabled={bBusy}
        onClick={() => act(`/closing/${p.Code}/reopen`, { reason: 'Correction after auto-close' }, `${p.Label} reopened`)}
        className="btn btn-outline btn-sm"
      >
        Reopen to correct
      </button>
      <button
        type="button"
        disabled={bBusy}
        onClick={() => act(`/closing/${p.Code}/ack`, undefined, 'Noted')}
        className="btn btn-strong btn-sm"
      >
        Numbers are fine
      </button>
    </div>
  )
}

export default function ClosingBanner({ c, onChanged }) {
  if (!c || (!c.ToClose.length && !c.AutoClosed.length)) return null
  return (
    <div className="space-y-2">
      {c.ToClose.map((p) => (
        <div key={p.Code} className="flex flex-wrap items-center gap-2 rounded-2xl border border-line bg-info-soft p-4 text-sm">
          <p className="min-w-0 flex-1 text-body">
            <b>{p.Label}</b> has ended. Check balances and close it; otherwise it closes automatically on {fmtDate(p.AutoCloseOn)}.
          </p>
          <Link to={`/closing?period=${p.Code}`} className="btn btn-strong btn-sm">
            Close period →
          </Link>
        </div>
      ))}
      {c.AutoClosed.map((p) => (
        <AutoClosed key={p.Code} p={p} onChanged={onChanged} />
      ))}
    </div>
  )
}
