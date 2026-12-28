// Analisa: 5 kartu grafik. Ketuk kartu -> layar penuh (zoom & geser dengan Brush, rentang periode, tabel).
import { useEffect, useRef, useState } from 'react'
import { fetchFresh, peek } from '../../shared/swr.js'
import { CategoryChart, DebtChart, IncomeExpenseChart, PaceChart, WealthChart } from './Charts.jsx'
import { rp } from './chartFormat.js'
import Icon from '../../shared/Icon.jsx'
import Segmented from '../../shared/Segmented.jsx'
import { lazy, t as tr } from '../../i18n/index.js'
import { Note } from '../../shared/Explain.jsx'

const aCHARTS = lazy(() => ([
  ['ie', tr('moneyInVsOut'), tr('perPeriod2')],
  ['pace', tr('spendingPace'), tr('thisPeriodVsLastDayBy')],
  ['cat', tr('byCategory'), tr('thisPeriodVsLast')],
  ['debt', tr('installmentsAhead'), tr('next6Periods')],
  ['wealth', tr('moneyOverTime'), tr('endOfEachClosedPeriod')],
]))
const aRANGE = lazy(() => ([
  [6, tr('n6Periods')],
  [12, '12'],
  [24, '24'],
]))

function DataTable({ sKey, d, sCompare }) {
  const vTables = {
    ie: [[tr('period'), tr('moneyIn'), tr('moneyOut'), tr('net2')], d.IncomeExpense.map((r) => [r.Label + (r.Running ? tr('runningSuffix') : ''), rp(r.In), rp(r.Out), rp(r.Net)])],
    pace: [['Day', tr('thisPeriod2'), tr('lastPeriod')], d.Pace.Days.filter((r) => r.This != null || r.Last != null).map((r) => [r.Day, r.This == null ? '–' : rp(r.This), r.Last == null ? '–' : rp(r.Last)])],
    cat: [
      ['Category', tr('thisPeriod2'), sCompare === 'full' ? tr('lastFull') : tr('lastSameDays'), tr('change')],
      d.Categories.map((c) => [c.Category, rp(c.This), rp(sCompare === 'full' ? c.LastFull : c.LastSameDay), c.ChangePct == null ? '–' : `${c.ChangePct > 0 ? '+' : ''}${c.ChangePct}%`]),
    ],
    wealth: [['Period', tr('totalMoney'), tr('net2')], (d.Wealth || []).map((r) => [r.Running ? tr('nowNotClosed') : r.Label, rp(r.Total), rp(r.Net)])],
    debt: [['Period', tr('installments'), tr('debtCeiling'), tr('paidOff2')], d.Debt.Rows.map((r) => [r.Label, rp(r.Debt), r.Ceiling == null ? '–' : rp(r.Ceiling), r.Ending.join(', ') || '–'])],
  }
  const [aHead, aRows] = vTables[sKey]
  return (
    <div className="tbl-scroll">
      <table className="w-full text-sm">
        <thead className="thead-acc text-xs">
          <tr>
            {aHead.map((h, i) => (
              <th key={h} className={`py-1 font-normal ${i ? 'text-right' : 'text-left'}`}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {aRows.map((r) => (
            <tr key={r[0]}>
              {r.map((v, i) => (
                <td key={i} className={`py-1.5 ${i ? 'text-right' : ''}`}>
                  {v}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function ChartBody({ sKey, d, nRange, sCompare, bFull }) {
  if (sKey === 'ie') return <IncomeExpenseChart aRows={d.IncomeExpense.slice(-nRange)} bFull={bFull} />
  if (sKey === 'pace') return <PaceChart vPace={d.Pace} bFull={bFull} />
  if (sKey === 'cat') return <CategoryChart aCats={d.Categories} sCompare={sCompare} bFull={bFull} />
  if (sKey === 'wealth') return <WealthChart aRows={d.Wealth || []} bFull={bFull} />
  return <DebtChart aRows={d.Debt.Rows} />
}

function summary(sKey, d) {
  if (sKey === 'ie') {
    const r = d.IncomeExpense[d.IncomeExpense.length - 1]
    if (!r) return tr('noDataYet')
    const sHead = tr('v1NetV2', { v1: r.Running ? tr('thisPeriodSoFar2') : r.Label, v2: rp(r.Net) })
    const nSplit = Number(r.SplitNet || 0)
    // jembatan ke "Left over" di Income & Expense: split bill bukan penghasilan/pengeluaran tapi mengubah isi dompet
    if (!nSplit) return sHead
    return tr('headIncomeSpendingV2V3Split', { head: sHead, v2: nSplit > 0 ? '+' : '−', v3: rp(Math.abs(nSplit)), v4: nSplit > 0 ? tr('paidBack') : 'paid', v5: rp(Number(r.Net) + nSplit) })
  }
  if (sKey === 'pace') {
    const p = d.Pace
    if (!p.HasLast || p.LastToDate == null) return tr('dayTodayV2Spent', { today: p.Today, v2: rp(p.ThisToDate) })
    const n = Number(p.LastToDate) > 0 ? Math.round(((p.ThisToDate - p.LastToDate) / p.LastToDate) * 100) : null
    return tr('dayTodayV2VsV3V4', { today: p.Today, v2: rp(p.ThisToDate), v3: rp(p.LastToDate), v4: n != null ? ` (${n > 0 ? '+' : ''}${n}%)` : '' })
  }
  if (sKey === 'wealth') {
    const a = d.Wealth || []
    if (a.length < 2) return tr('noClosedPeriodYet')
    const n = a[a.length - 1].Total - a[a.length - 2].Total
    return tr('nowV1V2V3SinceLabel', { v1: rp(a[a.length - 1].Total), v2: n >= 0 ? '▲' : '▼', v3: rp(Math.abs(n)), label: a[a.length - 2].Label })
  }
  if (sKey === 'cat') return d.Categories[0] ? `Top: ${d.Categories[0].Category} ${rp(d.Categories[0].This)}` : tr('noSpendingYet')
  const a = d.Debt.Rows
  return a.length ? tr('v1NowV2In6Periods', { v1: rp(a[0].Debt), v2: rp(a[a.length - 1].Debt) }) : ''
}

// toggle Me/Kita hanya berlaku untuk grafik Analysis; pilihan diingat per browser
const sSCOPE_KEY = 'myf_analysis_scope'
function savedScope() {
  try {
    return localStorage.getItem(sSCOPE_KEY) === 'kita' ? 'kita' : 'me'
  } catch {
    return 'me'
  }
}

export default function AnalysisSection({ sMe, sPartner, nVersion }) {
  const [sScope, setScopeState] = useState(() => (sPartner ? savedScope() : 'me'))
  const [bBusy, setBusy] = useState(false)
  const setScope = (k) => {
    setScopeState(k)
    try {
      localStorage.setItem(sSCOPE_KEY, k)
    } catch {
      /* storage tidak tersedia */
    }
  }
  const [d, setD] = useState(null)
  const [sError, setError] = useState('')
  const [sOpen, setOpen] = useState('') // grafik layar penuh
  const [nRange, setRange] = useState(6)
  const [sCompare, setCompare] = useState('same')
  const [bTable, setTable] = useState(false)

  // grafik baru dimuat saat bagiannya hampir terlihat (di HP letaknya di bawah) -> Overview tampil lebih cepat
  const vRef = useRef(null)
  const [bSeen, setSeen] = useState(() => Boolean(peek(`/overview/analysis?scope=${sScope}&periods=24`)))
  useEffect(() => {
    if (bSeen || !vRef.current) return undefined
    if (!('IntersectionObserver' in window)) {
      setSeen(true)
      return undefined
    }
    const vObs = new IntersectionObserver((a) => a.some((x) => x.isIntersecting) && setSeen(true), { rootMargin: '400px' })
    vObs.observe(vRef.current)
    return () => vObs.disconnect()
  }, [bSeen, d])
  useEffect(() => {
    if (!bSeen) return
    const sPath = `/overview/analysis?scope=${sScope}&periods=24`
    const vOld = peek(sPath)
    if (vOld) setD(vOld)
    setBusy(true)
    fetchFresh(
      sPath,
      (r) => (setD(r), setError(''), setBusy(false)),
      (e) => (setError(e.message), setBusy(false)),
    )
  }, [sScope, nVersion, bSeen])
  useEffect(() => {
    if (!sOpen) return undefined
    const sPrev = document.body.style.overflow
    document.body.style.overflow = 'hidden' // kunci gulir halaman saat layar penuh
    return () => {
      document.body.style.overflow = sPrev
    }
  }, [sOpen])

  if (sError) return <p className="rounded-xl bg-danger-soft p-4 text-sm text-danger">{sError}</p>
  if (!d)
    return (
      <p ref={vRef} className="card card-pad text-sm text-muted">
        {tr('loadingCharts')}
      </p>
    )
  const vMeta = Object.fromEntries(aCHARTS.map(([k, t, s]) => [k, { t, s }]))

  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center gap-3 px-1">
        <div className="flex-1">
          <p className="eyebrow-acc">{tr('analysis')}</p>
          <Note className="text-xs text-muted">
            {d.Scope === 'kita' ? tr('mePartnerCombinedTransfersBetweenYou', { me: sMe, partner: sPartner }) : tr('onlyMyIncomeSpending')}
          </Note>
        </div>
        {sPartner && (
          <Segmented aOptions={[['me', tr('me')], ['kita', tr('kita')]]} sValue={sScope} onChange={(k) => setScope(k)} sLabel={tr('analysisScope')} />
        )}
      </div>
      <div className={`grid gap-4 transition-opacity md:grid-cols-2 ${bBusy ? 'opacity-50' : ''}`}>
        {aCHARTS.map(([k, sTitle, sSub]) => (
          <button
            key={k}
            type="button"
            onClick={() => (setOpen(k), setTable(false))}
            className={`group card p-4 text-left transition hover:border-line-strong focus:ring-2 focus:ring-accent/40 focus:outline-none ${k === 'wealth' ? 'md:col-span-2' : ''}`}
            aria-label={tr('openTitleFullScreen', { title: sTitle })}
          >
            <div className="flex items-start gap-2">
              <div className="flex-1">
                <p className="font-semibold text-heading">{sTitle}</p>
                <p className="text-xs text-muted">{summary(k, d)}</p>
              </div>
              <span className="rounded-lg p-1.5 text-faint group-hover:bg-sunken group-hover:text-heading">
                <Icon sName="expand" />
              </span>
            </div>
            <div className="pointer-events-none mt-2 h-52">
              <ChartBody sKey={k} d={d} nRange={6} sCompare="same" bFull={false} />
            </div>
            <p className="mt-1 text-xs text-faint">{sSub} {tr('tapToZoom')}</p>
          </button>
        ))}
      </div>

      {sOpen && (
        <div className="fixed inset-0 z-50 flex flex-col bg-panel" role="dialog" aria-modal="true" aria-label={vMeta[sOpen].t}>
          <div className="flex items-center gap-3 border-b border-line px-4 py-3">
            <div className="flex-1">
              <p className="font-semibold text-heading">{vMeta[sOpen].t}</p>
              <p className="text-xs text-muted">{summary(sOpen, d)}</p>
            </div>
            <button type="button" onClick={() => setOpen('')} className="btn" aria-label={tr('close')}>
              <Icon sName="close" className="h-4 w-4" />
              {tr('close')}
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-2 px-4 py-2 text-xs">
            {sOpen === 'ie' &&
              aRANGE.map(([n, s]) => (
                <button key={n} type="button" onClick={() => setRange(n)} className={`rounded-full px-3 py-1.5 ${nRange === n ? 'sel' : 'border border-line-strong'}`}>
                  {s}
                </button>
              ))}
            {sOpen === 'cat' &&
              [
                ['same', tr('sameDaysSoFar')],
                ['full', tr('fullLastPeriod')],
              ].map(([k, s]) => (
                <button key={k} type="button" onClick={() => setCompare(k)} className={`rounded-full px-3 py-1.5 ${sCompare === k ? 'sel' : 'border border-line-strong'}`}>
                  {s}
                </button>
              ))}
            <button type="button" onClick={() => setTable(!bTable)} className="ml-auto rounded-full border border-line-strong px-3 py-1.5">
              {bTable ? tr('showChart') : tr('showTable')}
            </button>
          </div>
          <div className="min-h-0 flex-1 overflow-auto px-2 pb-4 sm:px-6">
            {bTable ? (
              <div className="px-2">
                <DataTable sKey={sOpen} d={d} sCompare={sCompare} />
              </div>
            ) : (
              <div className="h-full min-h-80">
                <ChartBody sKey={sOpen} d={d} nRange={nRange} sCompare={sCompare} bFull />
              </div>
            )}
          </div>
          {!bTable && (sOpen === 'ie' || sOpen === 'pace') && (
            <Note className="px-4 pb-3 text-center text-xs text-muted">
              {tr('dragTheSliderHandlesUnderThe')}
              <span className="sm:hidden"> {tr('turnYourPhoneSidewaysForA')}</span>
            </Note>
          )}
        </div>
      )}
    </section>
  )
}
