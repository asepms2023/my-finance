// Geser Batas Periode (PROCMYFFAFINEDITPRD): ubah tanggal akhir periode OPEN, periode berikutnya ikut
import { useState } from 'react'
import { apiFetch } from '../../shared/api.service.js'
import FormField from '../../shared/FormField.jsx'
import { useToast } from '../../shared/Toast.jsx'
import { t } from '../../i18n/index.js'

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
      toast.success(t('periodDatesUpdatedMovedRecordS', { moved: nMoved }))
      onDone(vData)
    } catch (vErr) {
      toast.error(vErr.message)
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} noValidate className="mt-3 space-y-3 rounded-xl border border-line bg-sunken p-4">
      <p className="text-sm text-muted">
        {t('moveTheEndOf')} <b>{vPeriod.Label}</b>{t('theNextPeriodStartsTheDay')}
      </p>
      <FormField
        sLabel={t('newEndDate')}
        type="date"
        value={sEnd}
        onChange={(e) => setEnd(e.target.value)}
        sHint={t('periodLengthDaysDaysAllowed25', { days: nDays })}
        required
      />
      <FormField
        sLabel={t('reason')}
        value={sReason}
        maxLength={200}
        onChange={(e) => setReason(e.target.value)}
        placeholder={t('eGSalaryPaidEarlyOn')}
        required
      />
      <div className="flex gap-2">
        <button
          type="submit"
          disabled={bBusy}
          className="btn btn-primary"
        >
          {bBusy ? t('saving') : t('save')}
        </button>
        <button type="button" onClick={onCancel} className="btn">
          {t('cancel')}
        </button>
      </div>
    </form>
  )
}
