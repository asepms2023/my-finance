// Export Excel per periode (manual): pilih periode -> Download. Periode yang masih OPEN diberi label DRAFT.
import { useEffect, useState } from 'react'
import { apiDownload, apiFetch } from '../../shared/api.service.js'
import { useToast } from '../../shared/Toast.jsx'
import Icon from '../../shared/Icon.jsx'
import { t } from '../../i18n/index.js'

export default function ExportExcel({ bLocked = false }) {
  const toast = useToast()
  const [aPeriods, setPeriods] = useState(null)
  const [sCode, setCode] = useState('')
  const [bBusy, setBusy] = useState(false)
  useEffect(() => {
    apiFetch('/export/periods')
      .then((d) => (setPeriods(d.Periods), setCode(d.Periods[0]?.Code || '')))
      .catch(() => setPeriods([]))
  }, [])
  if (!aPeriods) return <p className="text-sm text-muted">{t('loading')}</p>
  if (!aPeriods.length) return <p className="text-sm text-muted">{t('setTheGoLiveDateFirst3')}</p>

  const vSel = aPeriods.find((p) => p.Code === sCode)
  async function download() {
    setBusy(true)
    try {
      const sName = await apiDownload(`/export/${sCode}`, `myfinaa_${sCode}.xlsx`)
      toast.success(t('downloadedName', { name: sName }))
    } catch (e) {
      toast.error(e.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-3 text-sm">
      <p className="text-muted">
        {t('oneExcelFilePerPeriodFor')}
      </p>
      <div className="flex flex-wrap items-end gap-2">
        <label className="block">
          <span className="text-sm font-medium text-body">{t('period')}</span>
          <select value={sCode} onChange={(e) => setCode(e.target.value)} className="mt-1 block input">
            {aPeriods.map((p) => (
              <option key={p.Code} value={p.Code}>
                {p.Label}
                {p.Status === 'OPEN' ? t('openDraft') : ''}
              </option>
            ))}
          </select>
        </label>
        <button type="button" onClick={download} disabled={bLocked || bBusy || !sCode} className="btn btn-primary">
          {!bBusy && <Icon sName="download" className="h-4 w-4" />}
          {bBusy ? t('preparing') : t('downloadExcel')}
        </button>
      </div>
      {vSel?.Status === 'OPEN' && <p className="text-xs text-warning">{t('thisPeriodIsStillOpenSo')}</p>}
    </div>
  )
}
