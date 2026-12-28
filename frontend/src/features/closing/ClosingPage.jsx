// =========================
// MYFFAFIN009 - PERIOD CLOSING
// Kiri/atas: daftar periode (status, geser tanggal akhir). Kanan/bawah: detail periode terpilih
// (cek item -> cocokkan saldo -> tutup), atau angka tersimpan & Reopen untuk periode yang sudah ditutup.
// =========================
import { useCallback, useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { apiFetch } from '../../shared/api.service.js'
import { Notice } from '../../shared/AuthCard.jsx'
import { Collapsible, PagedList } from '../../shared/Collapsible.jsx'
import { fmtDate } from '../../shared/dates.js'
import ClosingDetail from './ClosingDetail.jsx'
import ShiftForm from './ShiftForm.jsx'
import { t } from '../../i18n/index.js'
import Sheet from '../../shared/Sheet.jsx'
import { useReloadOnLang } from '../../shared/events.js'
import { Note } from '../../shared/Explain.jsx'
import { codeLabel } from '../../shared/codeLabel.js'

const vBADGE = {
  OPEN: 'bg-success-soft text-success',
  CLOSED: 'bg-sunken text-muted',
  LOCKED: 'bg-danger-soft text-danger',
  HISTORY: 'bg-sunken text-faint',
}

export default function ClosingPage() {
  const [vData, setData] = useState(null)
  const [vPeriods, setPeriods] = useState(null) // /periods: tanggal, geser batas
  const [vParams] = useSearchParams()
  const [sSel, setSel] = useState(vParams.get('period') || '') // dari link email / Overview
  const [sError, setError] = useState('')
  const [sShift, setShift] = useState('')
  const [bBusy, setBusy] = useState(false)

  const load = useCallback(() => {
    setBusy(true)
    apiFetch(`/closing${sSel ? `?period=${sSel}` : ''}`)
      .then((d) => (setData(d), setError('')))
      .catch((e) => setError(e.message))
      .finally(() => setBusy(false))
    apiFetch('/periods').then(setPeriods).catch(() => {})
  }, [sSel])
  useEffect(load, [load])
  useReloadOnLang(load)

  if (sError) return <Notice>{sError}</Notice>
  if (!vData) return <p className="text-sm text-muted">{t('loadingPeriods')}</p>
  if (!vData.GoLive)
    return (
      <Notice sType="warn">
        {t('setTheGoLiveDateFirst2')} <Link to="/settings" className="underline">{t('usersSettingsInitialSetup')}</Link>.
      </Notice>
    )

  const vInfo = Object.fromEntries((vPeriods?.Periods || []).map((p) => [p.Code, p]))
  const s = vData.Selected
  // periode sejak go-live (bisa dipilih) + periode sebelum go-live sebagai HISTORY (hanya lihat)
  const aHistory = (vPeriods?.Periods || [])
    .filter((p) => p.BeforeGoLive)
    .map((p) => ({ Code: p.Code, Label: p.Label, Start: p.Start, End: p.End, Status: 'HISTORY', History: true }))
  const aRows = [...vData.Periods, ...aHistory]
  const sNext = [...vData.Periods].reverse().find((p) => p.Status === 'OPEN' && !p.CloseBlock)

  return (
    <div className="page page-wide">
      {vData.TestToday && (
        <p className="rounded-xl bg-danger-soft p-3 text-sm font-semibold text-danger">
          {t('testModeTheBackendTreatsToday')} {fmtDate(vData.TestToday)} {t('testTodayInEnvDvmyfinOnly')}
        </p>
      )}
    <div className="grid gap-4 xl:grid-cols-[18rem_1fr]">
      <div className="h-fit min-w-0">
        <Collapsible sTitle={t('periods2')} sSub={t('lengthPeriodSSelectedLabel', { length: aRows.length, label: s.Label })}>
          <Note className="text-xs text-muted">
            {t('closeEachPeriodAfterItEnds')}
          </Note>
          {sNext && sNext.Code !== s.Code && (
            <button type="button" onClick={() => setSel(sNext.Code)} className="mt-2 w-full rounded-lg bg-warning-soft p-2 text-left text-xs text-warning">
              {sNext.Label} {t('isReadyToClose')}
            </button>
          )}
          <PagedList
            aItems={aRows}
            sTag="ul"
            className="mt-2 space-y-1"
            nStartAt={Math.max(0, aRows.findIndex((p) => p.Code === s.Code))}
            renderItem={(p) => (
              <li key={p.Code}>
                <button
                  type="button"
                  disabled={p.History}
                  onClick={() => (setSel(p.Code), setShift(''))}
                  aria-current={p.Code === s.Code}
                  className={`w-full rounded-lg px-3 py-2 text-left disabled:cursor-default ${p.Code === s.Code ? 'bg-info-soft ring-1 ring-accent/40' : 'hover:bg-sunken disabled:hover:bg-transparent'}`}
                >
                  <span className="flex items-center gap-2">
                    <span className={`flex-1 text-sm font-medium ${p.History ? 'text-faint' : 'text-ink'}`}>{p.Label}</span>
                    <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${vBADGE[p.Status] || vBADGE.HISTORY}`}>
                      {codeLabel(p.IsCurrent ? 'CURRENT' : p.Status)}
                    </span>
                  </span>
                  <span className="block text-xs text-muted">
                    {fmtDate(p.Start)} – {fmtDate(p.End)}
                    {vInfo[p.Code]?.ManualDate && (
                      <span className="text-warning" title={vInfo[p.Code].DateChangeReason}>
                        {' '}
                        {t('datesEdited')}
                      </span>
                    )}
                  </span>
                </button>
              </li>
            )}
          />
        </Collapsible>
      </div>

      <div className={`min-w-0 space-y-4 transition-opacity ${bBusy ? 'opacity-60' : ''}`}>
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="card-title">{s.Label}</h2>
          <span className="text-sm text-muted">
            {fmtDate(s.Start)} – {fmtDate(s.End)}
          </span>
          {s.Status === 'OPEN' && vInfo[s.Code]?.InWindow && sShift !== s.Code && (
            <button type="button" onClick={() => setShift(s.Code)} className="ml-auto text-sm text-link hover:underline">
              {t('shiftEndDate')}
            </button>
          )}
        </div>
        {sShift === s.Code && vInfo[s.Code] && (
          <Sheet sTitle={`${t('shiftEndDate')} · ${s.Label}`} onClose={() => setShift('')}>
            <ShiftForm vPeriod={vInfo[s.Code]} onCancel={() => setShift('')} onDone={() => (setShift(''), load())} />
          </Sheet>
        )}
        <ClosingDetail s={s} onChanged={load} />
      </div>
    </div>
    </div>
  )
}
