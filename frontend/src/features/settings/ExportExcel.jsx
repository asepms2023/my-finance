// Export Excel per periode (manual): pilih periode -> Download. Periode yang masih OPEN diberi label DRAFT.
import { useEffect, useState } from 'react'
import { apiDownload, apiFetch } from '../../shared/api.service.js'
import { useToast } from '../../shared/Toast.jsx'
import Icon from '../../shared/Icon.jsx'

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
  if (!aPeriods) return <p className="text-sm text-muted">Loading…</p>
  if (!aPeriods.length) return <p className="text-sm text-muted">Set the go-live date first.</p>

  const vSel = aPeriods.find((p) => p.Code === sCode)
  async function download() {
    setBusy(true)
    try {
      const sName = await apiDownload(`/export/${sCode}`, `myfinaa_${sCode}.xlsx`)
      toast.success(`Downloaded ${sName}`)
    } catch (e) {
      toast.error(e.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-3 text-sm">
      <p className="text-muted">
        One Excel file per period for both of you: Summary, Transactions, Transfers, Installments, Savings Goals and Plan vs
        Actual. It is a report to read or share, not a backup.
      </p>
      <div className="flex flex-wrap items-end gap-2">
        <label className="block">
          <span className="text-sm font-medium text-body">Period</span>
          <select value={sCode} onChange={(e) => setCode(e.target.value)} className="mt-1 block input">
            {aPeriods.map((p) => (
              <option key={p.Code} value={p.Code}>
                {p.Label}
                {p.Status === 'OPEN' ? ' (open, DRAFT)' : ''}
              </option>
            ))}
          </select>
        </label>
        <button type="button" onClick={download} disabled={bBusy || !sCode} className="btn btn-primary">
          {!bBusy && <Icon sName="download" className="h-4 w-4" />}
          {bBusy ? 'Preparing…' : 'Download Excel'}
        </button>
      </div>
      {vSel?.Status === 'OPEN' && <p className="text-xs text-warning">This period is still open, so the numbers can still change (the file is marked DRAFT).</p>}
    </div>
  )
}
