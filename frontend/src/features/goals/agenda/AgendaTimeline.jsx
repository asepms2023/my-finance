// =========================
// TIMELINE PERSIAPAN (laptop): zoom Bulanan / Mingguan / Harian (diingat)
// Skala = piksel per hari. Bulanan: menyesuaikan lebar layar sampai Hari-H. Mingguan & Harian: geser kiri/kanan.
// Agenda satu tanggal = belah ketupat; ada tanggal mulai = batang. Garis merah putus = hari ini, hijau = Hari-H.
// =========================
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import Segmented from '../../../shared/Segmented.jsx'
import { useSticky } from '../../../shared/sticky.js'
import { t } from '../../../i18n/index.js'
import { dayMonth, fromDay, monthName, stateOf, toDay, vSTATE_COLOR } from './agendaModel.js'

const nTITLE = 280
const vPX = { week: 12, day: 30 }

export default function AgendaTimeline({ vList, aItems, onOpen }) {
  const [sZoom, setZoom] = useSticky(`agenda.${vList.GoalId}.zoom`, 'month')
  const refBox = useRef(null)
  const [nWide, setWide] = useState(900)
  useLayoutEffect(() => {
    const el = refBox.current
    if (!el) return undefined
    const ro = new ResizeObserver(() => setWide(el.clientWidth))
    ro.observe(el)
    setWide(el.clientWidth)
    return () => ro.disconnect()
  }, [])

  const nToday = toDay(vList.Today)
  const nEvent = vList.EventDate ? toDay(vList.EventDate) : null
  // rentang: awal bulan agenda/hari ini paling awal s.d. akhir bulan Hari-H (atau agenda paling akhir)
  const { nFrom, nTo } = useMemo(() => {
    const aD = [nToday, ...(nEvent != null ? [nEvent] : []), ...aItems.flatMap((a) => [toDay(a.Target), ...(a.Start ? [toDay(a.Start)] : [])])]
    const sMin = fromDay(Math.min(...aD))
    const sMax = fromDay(Math.max(...aD))
    const nA = toDay(`${sMin.slice(0, 7)}-01`)
    const dEnd = new Date(`${sMax.slice(0, 7)}-01T00:00:00Z`)
    dEnd.setUTCMonth(dEnd.getUTCMonth() + 1)
    return { nFrom: nA, nTo: Math.round(dEnd.getTime() / 86400000) - 1 }
  }, [aItems, nToday, nEvent])
  const nDays = nTo - nFrom + 1
  const nPx = sZoom === 'month' ? Math.max(3, (nWide - nTITLE - 2) / nDays) : vPX[sZoom]
  const nTrack = Math.round(nDays * nPx)
  const x = (n) => (n - nFrom) * nPx

  // bulan (baris atas)
  const aMonths = useMemo(() => {
    const a = []
    let n = nFrom
    while (n <= nTo) {
      const s = fromDay(n)
      const d = new Date(`${s.slice(0, 7)}-01T00:00:00Z`)
      d.setUTCMonth(d.getUTCMonth() + 1)
      const nEnd = Math.min(nTo, Math.round(d.getTime() / 86400000) - 1)
      a.push({ k: s.slice(0, 7), n0: n, n1: nEnd })
      n = nEnd + 1
    }
    return a
  }, [nFrom, nTo])
  // baris kedua: awal minggu (Senin) atau tanggal
  const aTicks = useMemo(() => {
    if (sZoom === 'month') return []
    const a = []
    for (let n = nFrom; n <= nTo; n++) {
      const nDow = new Date(n * 86400000).getUTCDay() // 0 = Minggu
      if (sZoom === 'day') a.push({ n, s: String(Number(fromDay(n).slice(8))), bWeekend: nDow === 0 || nDow === 6 })
      else if (nDow === 1) a.push({ n, s: dayMonth(fromDay(n)) })
    }
    return a
  }, [sZoom, nFrom, nTo])

  const scrollTo = (nDay) => {
    const el = refBox.current
    if (el) el.scrollLeft = Math.max(0, x(nDay) - (el.clientWidth - nTITLE) / 3)
  }
  useEffect(() => {
    if (sZoom !== 'month') scrollTo(nToday)
  }, [sZoom]) // eslint-disable-line react-hooks/exhaustive-deps
  const shift = (nDir) => {
    const el = refBox.current
    if (el) el.scrollBy({ left: nDir * (el.clientWidth - nTITLE) * 0.8, behavior: 'smooth' })
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <Segmented
          sLabel={t('agZoom')}
          sValue={sZoom}
          onChange={setZoom}
          aOptions={[['month', t('agZoomMonth')], ['week', t('agZoomWeek')], ['day', t('agZoomDay')]]}
        />
        {sZoom !== 'month' && (
          <>
            <button type="button" className="btn btn-sm" aria-label={t('agPrev')} onClick={() => shift(-1)}>‹</button>
            <button type="button" className="btn btn-sm" aria-label={t('agNext')} onClick={() => shift(1)}>›</button>
            <button type="button" className="btn btn-sm" onClick={() => scrollTo(nToday)}>{t('agTodayBtn')}</button>
          </>
        )}
        <span className="ml-auto text-xs text-muted">{t('agTimelineHint')}</span>
      </div>
      <div ref={refBox} className="overflow-x-auto rounded-xl border border-line bg-panel">
        <div className="relative" style={{ width: nTITLE + nTrack }}>
          {/* kepala */}
          <div className="sticky top-0 z-10 bg-sunken text-[11px] text-muted">
            <div className="flex">
              <div className="sticky left-0 z-20 shrink-0 bg-sunken px-3 py-1.5 font-semibold" style={{ width: nTITLE }}>{t('agTitle')}</div>
              <div className="relative h-7" style={{ width: nTrack }}>
                {aMonths.map((m) => (
                  <span key={m.k} className="absolute top-0 h-full truncate border-l border-line px-1.5 py-1.5 font-semibold" style={{ left: x(m.n0), width: (m.n1 - m.n0 + 1) * nPx }}>
                    {monthName(m.k, sZoom === 'month' && nPx * 30 < 90)}
                  </span>
                ))}
              </div>
            </div>
            {aTicks.length > 0 && (
              <div className="flex border-t border-line">
                <div className="sticky left-0 z-20 shrink-0 bg-sunken" style={{ width: nTITLE }} />
                <div className="relative h-6" style={{ width: nTrack }}>
                  {aTicks.map((k) => (
                    <span
                      key={k.n}
                      className={`absolute top-0 h-full border-l border-line py-1 text-center ${k.bWeekend ? 'bg-line/40' : ''} ${k.n === nToday ? 'font-bold text-danger' : ''}`}
                      style={{ left: x(k.n), width: sZoom === 'day' ? nPx : 7 * nPx }}
                    >
                      {k.s}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>
          {/* baris agenda */}
          {aItems.length === 0 && <p className="px-3 py-4 text-sm text-muted">{t('agNoMatch')}</p>}
          {aItems.map((a) => {
            const s = stateOf(a)
            const sCol = vSTATE_COLOR[s]
            const nT = toDay(a.Target)
            const nS = a.Start ? toDay(a.Start) : null
            const bBar = nS != null && nS < nT
            const nEnd = x(nT + 1)
            const sLab = `${a.Start && bBar ? `${dayMonth(a.Start)}–` : ''}${dayMonth(a.Target)}${s === 'late' ? ` · ${t('agLate').toLowerCase()}` : s === 'done' && a.DoneDate ? ` · ${t('agDoneShort', { date: dayMonth(a.DoneDate) })}` : ''}`
            return (
              <div key={a.Key} className="group flex cursor-pointer border-t border-line text-sm hover:bg-sunken/60" onClick={() => onOpen(a)}>
                <div className="sticky left-0 z-[5] shrink-0 truncate bg-panel px-3 py-2 group-hover:bg-sunken" style={{ width: nTITLE }} title={a.Title}>
                  {a.Kind === 'PAY' && <span className="mr-1 rounded-full bg-info-soft px-1.5 text-[10.5px] font-semibold text-link">{t('agPayTag')}</span>}
                  <span className={s === 'done' ? 'text-faint line-through' : 'text-ink'}>{a.Title}</span>
                  {a.PicName && <span className="ml-1 text-xs text-muted">· {a.PicName === 'BOTH' ? t('agBoth') : a.PicName}</span>}
                </div>
                <div className="relative" style={{ width: nTrack }}>
                  {sZoom === 'day' &&
                    aTicks.filter((k) => k.bWeekend).map((k) => <span key={k.n} className="absolute inset-y-0 bg-line/25" style={{ left: x(k.n), width: nPx }} />)}
                  {bBar ? (
                    <span className="absolute top-1/2 h-3 -translate-y-1/2 rounded-full" style={{ left: x(nS) + 1, width: Math.max(6, x(nT + 1) - x(nS) - 2), background: sCol }} />
                  ) : (
                    <span className="absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rotate-45" style={{ left: x(nT) + nPx / 2, background: sCol }} />
                  )}
                  <span className="absolute top-1/2 -translate-y-1/2 text-[11px] whitespace-nowrap text-muted" style={{ left: Math.min(nEnd + 8, nTrack - 110) }}>
                    {sLab}
                  </span>
                </div>
              </div>
            )
          })}
          {/* garis hari ini & Hari-H */}
          {nToday >= nFrom && nToday <= nTo && (
            <span className="pointer-events-none absolute top-0 bottom-0 border-l-2 border-dashed border-danger" style={{ left: nTITLE + x(nToday) + nPx / 2 }} title={t('agTodayBtn')} />
          )}
          {nEvent != null && nEvent >= nFrom && nEvent <= nTo && (
            <span className="pointer-events-none absolute top-0 bottom-0 border-l-2 border-success" style={{ left: nTITLE + x(nEvent) + nPx / 2 }} title={t('agEventDay')} />
          )}
        </div>
      </div>
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
        <span>◆ {t('agLegOne')}</span>
        <span>▬ {t('agLegBar')}</span>
        <span><b className="text-danger">┊</b> {t('agTodayBtn')}</span>
        <span><b className="text-success">│</b> {t('agEventDay')} {vList.EventDate ? dayMonth(vList.EventDate) : ''}</span>
        <span style={{ color: vSTATE_COLOR.late }}>■ {t('agLate')}</span>
        <span style={{ color: vSTATE_COLOR.soon }}>■ {t('agSoon')}</span>
        <span style={{ color: vSTATE_COLOR.done }}>■ {t('agDone')}</span>
      </div>
    </div>
  )
}
