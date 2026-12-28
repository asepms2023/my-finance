// =========================
// TIMELINE PERSIAPAN (laptop & HP): zoom Bulanan / Mingguan / Harian, Ringkas / Detail (diingat)
// - Hierarki per Pos (Ringkas) atau cabang Pos › Kelompok › Item (Detail); tiap kelompok bisa buka-tutup.
// - Kotak punya scroll sendiri (atas-bawah & kiri-kanan): judul tanggal menempel di atas, kolom aktivitas di kiri.
// - HP: kolom kiri 130px (nama 2 baris, PIC & tanggal muncul saat diketuk).
// - Agenda selesai: hijau + ikon (i) berisi tanggal selesai, PIC, target, catatan.
// Skala = piksel per hari. Agenda satu tanggal = belah ketupat; ada tanggal mulai = batang.
// Garis merah putus = hari ini, hijau = Hari-H.
// =========================
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import Segmented from '../../../shared/Segmented.jsx'
import { useSticky } from '../../../shared/sticky.js'
import { t, useLang } from '../../../i18n/index.js'
import { dayMonth, fromDay, monthName, stateOf, toDay, vSTATE_COLOR } from './agendaModel.js'
import { allKeys, buildTree, flatten, sUMUM } from './timelineTree.js'

const vPX = { week: 12, day: 30 }

// ikon (i) agenda selesai: muncul saat disorot (laptop) atau diketuk (HP)
function DoneInfo({ a }) {
  const [bHover, setHover] = useState(false) // laptop: sorot
  const [bPin, setPin] = useState(false) // HP / klik: tetap terbuka sampai diketuk lagi
  const bOpen = bHover || bPin
  return (
    <span className="relative inline-flex" onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)}>
      <button
        type="button"
        aria-label={t('agDoneInfo')}
        aria-expanded={bOpen}
        onClick={(e) => (e.stopPropagation(), setPin((o) => !o))}
        className="inline-flex h-4 w-4 cursor-pointer items-center justify-center rounded-full border border-success text-[10px] leading-none font-bold text-success italic"
      >
        i
      </button>
      {bOpen && (
        <span className="absolute top-5 left-0 z-40 w-56 rounded-lg border border-line bg-panel p-2.5 text-[11px] leading-snug text-body shadow-card" onClick={(e) => e.stopPropagation()}>
          <b className="block text-success">✓ {a.DoneDate ? t('agDoneShort', { date: dayMonth(a.DoneDate) }) : t('agDone')}</b>
          <span className="block">{t('agTargetWas', { date: dayMonth(a.Target) })}</span>
          {a.PicName && <span className="block">PIC: {a.PicName === 'BOTH' ? t('agBoth') : a.PicName}</span>}
          {a.ItemPath && <span className="block text-muted">{a.ItemPath}</span>}
          {a.Note && <span className="mt-1 block text-muted italic">{a.Note}</span>}
        </span>
      )}
    </span>
  )
}

export default function AgendaTimeline({ vList, aItems, onOpen, bPhone = false, sFocus = '' }) {
  const nTITLE = bPhone ? 130 : 280
  const [sZoom, setZoom] = useSticky(`agenda.${vList.GoalId}.zoom`, 'month')
  const [sMode, setMode] = useSticky(`agenda.${vList.GoalId}.tlMode`, 'summary')
  const [vClosed, setClosed] = useSticky(`agenda.${vList.GoalId}.tlClosed.${sMode}`, {})
  const vRoot = useMemo(() => buildTree(aItems, sMode), [aItems, sMode])
  const aRows = useMemo(() => flatten(vRoot, vClosed), [vRoot, vClosed])
  useEffect(() => {
    if (sFocus) setClosed({}) // dibuka dari tautan: semua kelompok dibuka supaya agenda yang dituju terlihat
  }, [sFocus]) // eslint-disable-line react-hooks/exhaustive-deps
  const toggleGroup = (k) => setClosed((o) => ({ ...o, [k]: !o[k] }))
  const setAll = (bClose) => setClosed(bClose ? Object.fromEntries(allKeys(vRoot).map((k) => [k, true])) : {})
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
  // HP: bulanan minimal 4 px/hari (bisa digeser) supaya label & batang tidak berdesakan
  const nPx = sZoom === 'month' ? Math.max(bPhone ? 4 : 3, (nWide - nTITLE - 2) / nDays) : vPX[sZoom]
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
  const sLang = useLang() // tanggal (nama bulan) ikut bahasa
  const aTicks = useMemo(() => {
    if (sZoom === 'month') return []
    const a = []
    for (let n = nFrom; n <= nTo; n++) {
      const nDow = new Date(n * 86400000).getUTCDay() // 0 = Minggu
      if (sZoom === 'day') a.push({ n, s: String(Number(fromDay(n).slice(8))), bWeekend: nDow === 0 || nDow === 6 })
      else if (nDow === 1) a.push({ n, s: dayMonth(fromDay(n)) })
    }
    return a
  }, [sZoom, nFrom, nTo, sLang])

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

  const nIND = bPhone ? 8 : 16
  const weekend = () =>
    sZoom === 'day' && aTicks.filter((k) => k.bWeekend).map((k) => <span key={k.n} className="absolute inset-y-0 bg-line/25" style={{ left: x(k.n), width: nPx }} />)

  function groupRow(n) {
    const bOpen = !vClosed[n.sKey]
    const sName = n.sName === sUMUM ? t('agTlGeneral') : n.sName
    const sWho = n.aPic.size === 1 ? [...n.aPic][0] : n.aPic.size > 1 ? t('agBoth') : ''
    const bAllDone = n.nAll > 0 && n.nDone === n.nAll
    return (
      <div key={`g${n.sKey}`} className={`flex border-t border-line text-sm ${n.nLevel === 0 ? 'bg-accent-soft/40' : 'bg-sunken/40'}`}>
        <button
          type="button"
          onClick={() => toggleGroup(n.sKey)}
          aria-expanded={bOpen}
          className={`sticky left-0 z-[6] flex shrink-0 cursor-pointer items-start gap-1 py-1.5 pr-2 text-left ${n.nLevel === 0 ? 'bg-[color-mix(in_oklab,var(--c-accent-soft)_40%,var(--c-panel))]' : 'bg-[color-mix(in_oklab,var(--c-sunken)_40%,var(--c-panel))]'}`}
          style={{ width: nTITLE, paddingLeft: 6 + n.nLevel * nIND }}
        >
          <span className="w-3 shrink-0 text-[10px] text-muted">{bOpen ? '▾' : '▸'}</span>
          <span className="min-w-0">
            <span className={`block ${bPhone ? 'line-clamp-2' : 'truncate'} leading-tight text-ink ${n.nLevel === 0 ? 'font-extrabold' : 'font-bold'}`}>{sName}</span>
            <span className={`block text-[11px] ${bAllDone ? 'text-success' : 'text-muted'}`}>
              {t('agTlDoneOf', { done: n.nDone, total: n.nAll })}
              {!bPhone && sWho ? ` · ${sWho === 'BOTH' ? t('agBoth') : sWho}` : ''}
            </span>
          </span>
        </button>
        <div className="relative" style={{ width: nTrack }}>
          {weekend()}
          <span
            className="absolute top-1/2 h-2.5 -translate-y-1/2 rounded-full"
            style={{ left: x(n.nMin) + 1, width: Math.max(8, x(n.nMax + 1) - x(n.nMin) - 2), background: bAllDone ? vSTATE_COLOR.done : 'var(--c-accent)', opacity: 0.3 }}
          />
        </div>
      </div>
    )
  }

  function agendaRow(a, nLevel) {
    const s = stateOf(a)
    const sCol = vSTATE_COLOR[s]
    const nT = toDay(a.Target)
    const nS = a.Start ? toDay(a.Start) : null
    const bBar = nS != null && nS < nT
    const nEnd = x(nT + 1)
    const bDone = s === 'done'
    const sLab = `${a.Start && bBar ? `${dayMonth(a.Start)}–` : ''}${dayMonth(a.Target)}${s === 'late' ? ` · ${t('agLate').toLowerCase()}` : ''}`
    return (
      <div key={a.Key} id={`agenda-${a.Key}`} className="group flex cursor-pointer border-t border-line text-sm hover:bg-sunken/60" onClick={() => onOpen(a)}>
        <div className="sticky left-0 z-[5] shrink-0 bg-panel py-1.5 pr-2 group-hover:bg-sunken" style={{ width: nTITLE, paddingLeft: 10 + nLevel * nIND }} title={a.Title}>
          <span className={`${bPhone ? 'line-clamp-2' : 'block truncate'} leading-snug`}>
            {a.Kind === 'PAY' && <span className="mr-1 rounded-full bg-info-soft px-1.5 text-[10.5px] font-semibold text-link">{t('agPayTag')}</span>}
            <span className={bDone ? 'text-success' : 'text-ink'}>{a.Title}</span>
            {!bPhone && a.PicName && <span className="ml-1 text-xs text-muted">· {a.PicName === 'BOTH' ? t('agBoth') : a.PicName}</span>}
          </span>
        </div>
        <div className="relative" style={{ width: nTrack }}>
          {weekend()}
          {bBar ? (
            <span className="absolute top-1/2 h-3 -translate-y-1/2 rounded-full" style={{ left: x(nS) + 1, width: Math.max(6, x(nT + 1) - x(nS) - 2), background: sCol }} />
          ) : (
            <span className="absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rotate-45" style={{ left: x(nT) + nPx / 2, background: sCol }} />
          )}
          <span className={`absolute top-1/2 flex -translate-y-1/2 items-center gap-1 text-[11px] whitespace-nowrap text-muted ${bDone ? 'z-10' : ''}`} style={{ left: Math.min(nEnd + 8, nTrack - 120) }}>
            {sLab}
            {bDone && <DoneInfo a={a} />}
          </span>
        </div>
      </div>
    )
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
        <Segmented sLabel={t('agTlMode')} sValue={sMode} onChange={setMode} aOptions={[['summary', t('agTlSummary')], ['detail', t('agTlDetail')]]} />
        <button type="button" className="btn btn-sm" onClick={() => setAll(false)}>{t('expandAll')}</button>
        <button type="button" className="btn btn-sm" onClick={() => setAll(true)}>{t('collapseAll')}</button>
        {!bPhone && <span className="ml-auto text-xs text-muted">{t('agTimelineHint')}</span>}
      </div>
      <div ref={refBox} className="tbl-scroll rounded-xl border border-line bg-panel">
        <div className="relative" style={{ width: nTITLE + nTrack }}>
          {/* kepala */}
          <div className="sticky top-0 z-30 bg-accent-soft text-[11px] text-link">
            <div className="flex">
              <div className="sticky left-0 z-20 shrink-0 bg-accent-soft px-3 py-1.5 font-bold" style={{ width: nTITLE }}>{t('agTlCol')}</div>
              <div className="relative h-7" style={{ width: nTrack }}>
                {aMonths.map((m) => (
                  <span key={m.k} className="absolute top-0 h-full truncate border-l border-line px-1.5 py-1.5 font-semibold" style={{ left: x(m.n0), width: (m.n1 - m.n0 + 1) * nPx }}>
                    {monthName(m.k, nPx * 30 < 130)}
                  </span>
                ))}
              </div>
            </div>
            {aTicks.length > 0 && (
              <div className="flex border-t border-line">
                <div className="sticky left-0 z-20 shrink-0 bg-accent-soft" style={{ width: nTITLE }} />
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
          {aRows.length === 0 && <p className="px-3 py-4 text-sm text-muted">{t('agNoMatch')}</p>}
          {aRows.map((r) => (r.kind === 'group' ? groupRow(r.n) : agendaRow(r.a, r.nLevel)))}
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
