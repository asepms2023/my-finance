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

const vBADGE = {
  OPEN: 'bg-emerald-50 text-success',
  CLOSED: 'bg-slate-100 text-slate-600',
  LOCKED: 'bg-red-50 text-danger',
  HISTORY: 'bg-slate-100 text-slate-400',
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

  if (sError) return <Notice>{sError}</Notice>
  if (!vData) return <p className="text-sm text-slate-500">Loading periods…</p>
  if (!vData.GoLive)
    return (
      <Notice sType="warn">
        Set the go-live date first in <Link to="/settings" className="underline">Users &amp; Settings → Initial Setup</Link>.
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
    <div className="mx-auto max-w-6xl space-y-3">
      {vData.TestToday && (
        <p className="rounded-xl bg-red-50 p-3 text-sm font-semibold text-danger">
          TEST MODE: the backend treats today as {fmtDate(vData.TestToday)} (TEST_TODAY in .env, DVMYFIN only). Remove it after testing.
        </p>
      )}
    <div className="grid gap-4 xl:grid-cols-[18rem_1fr]">
      <div className="h-fit min-w-0">
        <Collapsible sTitle="Periods" sSub={`${aRows.length} period(s) · selected ${s.Label}`}>
          <p className="text-xs text-slate-500">
            Close each period after it ends, in order. The current period and the 3 before it can still be corrected. HISTORY =
            before go-live (summary only).
          </p>
          {sNext && sNext.Code !== s.Code && (
            <button type="button" onClick={() => setSel(sNext.Code)} className="mt-2 w-full rounded-lg bg-amber-50 p-2 text-left text-xs text-warning">
              {sNext.Label} is ready to close →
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
                  className={`w-full rounded-lg px-3 py-2 text-left disabled:cursor-default ${p.Code === s.Code ? 'bg-blue-50 ring-1 ring-accent/40' : 'hover:bg-slate-50 disabled:hover:bg-transparent'}`}
                >
                  <span className="flex items-center gap-2">
                    <span className={`flex-1 text-sm font-medium ${p.History ? 'text-slate-400' : 'text-slate-800'}`}>{p.Label}</span>
                    <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${vBADGE[p.Status] || vBADGE.HISTORY}`}>
                      {p.IsCurrent ? 'CURRENT' : p.Status}
                    </span>
                  </span>
                  <span className="block text-xs text-slate-500">
                    {fmtDate(p.Start)} – {fmtDate(p.End)}
                    {vInfo[p.Code]?.ManualDate && (
                      <span className="text-warning" title={vInfo[p.Code].DateChangeReason}>
                        {' '}
                        · dates edited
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
          <h2 className="text-lg font-semibold text-primary">{s.Label}</h2>
          <span className="text-sm text-slate-500">
            {fmtDate(s.Start)} – {fmtDate(s.End)}
          </span>
          {s.Status === 'OPEN' && vInfo[s.Code]?.InWindow && sShift !== s.Code && (
            <button type="button" onClick={() => setShift(s.Code)} className="ml-auto text-sm text-accent hover:underline">
              Shift end date
            </button>
          )}
        </div>
        {sShift === s.Code && vInfo[s.Code] && (
          <ShiftForm vPeriod={vInfo[s.Code]} onCancel={() => setShift('')} onDone={() => (setShift(''), load())} />
        )}
        <ClosingDetail s={s} onChanged={load} />
      </div>
    </div>
    </div>
  )
}
