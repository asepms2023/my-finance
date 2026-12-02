// Export Excel per periode (manual): pilih periode -> Download. Periode yang masih OPEN diberi label DRAFT.
import { useEffect, useState } from 'react'
import { apiDownload, apiFetch } from '../../shared/api.service.js'
import { useToast } from '../../shared/Toast.jsx'

export default function ExportExcel() {
  const toast = useToast()
  const [aPeriods, setPeriods] = useState(null)
  const [sCode, setCode] = useState('')
  const [bBusy, setBusy] = useState(false)
  useEffect(() => {
    apiFetch('/export/periods')
      .then((d) => (setPeriods(d.Periods), setCode(d.Periods[0]?.Code || '')))
      .catch(() => setPeriods([]))
  }, [])
  if (!aPeriods) return <p className="text-sm text-slate-500">Loading…</p>
  if (!aPeriods.length) return <p className="text-sm text-slate-500">Set the go-live date first.</p>

  const vSel = aPeriods.find((p) => p.Code === sCode)
  async function download() {
    setBusy(true)
    try {
      const sName = await apiDownload(`/export/${sCode}`, `MY-FINANCE_${sCode}.xlsx`)
      toast.success(`Downloaded ${sName}`)
    } catch (e) {
      toast.error(e.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-3 text-sm">
      <p className="text-slate-600">
        One Excel file per period for both of you: Summary, Transactions, Transfers, Installments, Savings Goals and Plan vs
        Actual. It is a report to read or share, not a backup.
      </p>
      <div className="flex flex-wrap items-end gap-2">
        <label className="block">
          <span className="text-sm font-medium text-slate-700">Period</span>
          <select value={sCode} onChange={(e) => setCode(e.target.value)} className="mt-1 block rounded-lg border border-slate-300 bg-white px-3 py-2.5">
            {aPeriods.map((p) => (
              <option key={p.Code} value={p.Code}>
                {p.Label}
                {p.Status === 'OPEN' ? ' (open, DRAFT)' : ''}
              </option>
            ))}
          </select>
        </label>
        <button type="button" onClick={download} disabled={bBusy || !sCode} className="rounded-lg bg-accent px-4 py-2.5 font-semibold text-white disabled:opacity-50">
          {bBusy ? 'Preparing…' : '⬇ Download Excel'}
        </button>
      </div>
      {vSel?.Status === 'OPEN' && <p className="text-xs text-warning">This period is still open, so the numbers can still change (the file is marked DRAFT).</p>}
    </div>
  )
}
