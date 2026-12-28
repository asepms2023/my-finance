// Initial Setup langkah 6: konfirmasi selesai (BSETUPDONE). Tidak bisa dibatalkan.
// FinishInfo = penjelasan (di dalam daftar langkah); FinishSetup = tombol (selalu terlihat di bawah daftar)
import { useState } from 'react'
import { apiFetch } from '../../shared/api.service.js'
import { useToast } from '../../shared/Toast.jsx'
import { t } from '../../i18n/index.js'
import Sheet from '../../shared/Sheet.jsx'
import { fmtDate } from '../../shared/dates.js'

export function FinishInfo({ vSetup }) {
  if (vSetup.SetupDone) return <p className="text-sm text-success">{t('finishedGoLive')} {fmtDate(vSetup.GoLive)}.</p>
  return (
    <div className="text-sm text-muted">
      <p>{t('locksTheStartingDataSoIt')}</p>
      <ul className="mt-1 list-disc space-y-1 pl-5 text-xs">
        <li>{t('theGoLiveDateCanNo')}</li>
        <li>{t('openingWalletBalancesAreLocked')}</li>
        <li>{t('newGoalsCannotGetABalance')}</li>
        <li>{t('summariesOfThe3PeriodsCan')}</li>
        <li>{t('thisAppliesToBothOfYou')}</li>
      </ul>
    </div>
  )
}

export default function FinishSetup({ vSetup, onDone }) {
  const toast = useToast()
  const [bConfirm, setConfirm] = useState(false)
  const [bBusy, setBusy] = useState(false)

  if (vSetup.SetupDone) {
    return <p className="text-sm text-success">{t('initialSetupIsFinishedGoLive')} {fmtDate(vSetup.GoLive)}.</p>
  }

  async function finish() {
    setBusy(true)
    try {
      const vData = await apiFetch('/setup/finish', { sMethod: 'POST' })
      toast.success(t('initialSetupFinished2'))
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
      <button
        type="button"
        disabled={vSetup.FinishBlockers?.length > 0}
        onClick={() => setConfirm(true)}
        className="btn btn-strong"
      >
        {t('finishSetup')}
      </button>
      {bConfirm && (
        <Sheet sTitle={t('finishSetup')} onClose={() => setConfirm(false)}>
          <p className="text-sm font-semibold text-danger">{t('sureThisCannotBeUndone')}</p>
          <div className="mt-4 flex justify-end gap-2">
            <button type="button" onClick={() => setConfirm(false)} className="btn">
              {t('cancel')}
            </button>
            <button type="button" disabled={bBusy} onClick={finish} className="btn btn-danger">
              {bBusy ? t('pleaseWait') : t('yesFinish')}
            </button>
          </div>
        </Sheet>
      )}
    </div>
  )
}
