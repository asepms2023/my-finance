// ④ Analisa: 5 kartu grafik. Ketuk kartu -> layar penuh (zoom & geser dengan Brush, rentang periode, tabel).
import { useEffect, useState } from 'react'
import { apiFetch } from '../../shared/api.service.js'
import { CategoryChart, DebtChart, IncomeExpenseChart, PaceChart, WealthChart } from './Charts.jsx'
import { rp } from './chartFormat.js'

const aCHARTS = [
  ['ie', 'Money in vs out', 'per period'],
  ['pace', 'Spending pace', 'this period vs last, day by day'],
  ['cat', 'By category', 'this period vs last'],
  ['debt', 'Installments ahead', 'next 6 periods'],
  ['wealth', 'Money over time', 'end of each closed period'],
]
const aRANGE = [
  [6, '6 periods'],
  [12, '12'],
  [24, '24'],
]

function ExpandIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7" />
    </svg>
  )
}

function DataTable({ sKey, d, sCompare }) {
  const vTables = {
    ie: [['Period', 'Money in', 'Money out', 'Net'], d.IncomeExpense.map((r) => [r.Label + (r.Running ? ' (running)' : ''), rp(r.In), rp(r.Out), rp(r.Net)])],
    pace: [['Day', 'This period', 'Last period'], d.Pace.Days.filter((r) => r.This != null || r.Last != null).map((r) => [r.Day, r.This == null ? '–' : rp(r.This), r.Last == null ? '–' : rp(r.Last)])],
    cat: [
      ['Category', 'This period', sCompare === 'full' ? 'Last (full)' : 'Last, same days', 'Change'],
      d.Categories.map((c) => [c.Category, rp(c.This), rp(sCompare === 'full' ? c.LastFull : c.LastSameDay), c.ChangePct == null ? '–' : `${c.ChangePct > 0 ? '+' : ''}${c.ChangePct}%`]),
    ],
    wealth: [['Period', 'Total money', 'Net'], (d.Wealth || []).map((r) => [r.Running ? 'Now (not closed)' : r.Label, rp(r.Total), rp(r.Net)])],
    debt: [['Period', 'Installments', 'Debt ceiling', 'Paid off'], d.Debt.Rows.map((r) => [r.Label, rp(r.Debt), r.Ceiling == null ? '–' : rp(r.Ceiling), r.Ending.join(', ') || '–'])],
  }
  const [aHead, aRows] = vTables[sKey]
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="text-xs text-slate-500">
          <tr>
            {aHead.map((h, i) => (
              <th key={h} className={`py-1 font-normal ${i ? 'text-right' : 'text-left'}`}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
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
    if (!r) return 'No data yet'
    const sHead = `${r.Running ? 'This period so far' : r.Label}: net ${rp(r.Net)}`
    const nSplit = Number(r.SplitNet || 0)
    // jembatan ke "Left over" di Income & Expense: split bill bukan penghasilan/pengeluaran tapi mengubah isi dompet
    if (!nSplit) return sHead
    return `${sHead} (income − spending) · ${nSplit > 0 ? '+' : '−'} ${rp(Math.abs(nSplit))} split bills ${
      nSplit > 0 ? 'paid back' : 'paid'
    } = ${rp(Number(r.Net) + nSplit)} left over (as in Income & Expense)`
  }
  if (sKey === 'pace') {
    const p = d.Pace
    if (!p.HasLast || p.LastToDate == null) return `Day ${p.Today}: ${rp(p.ThisToDate)} spent`
    const n = Number(p.LastToDate) > 0 ? Math.round(((p.ThisToDate - p.LastToDate) / p.LastToDate) * 100) : null
    return `Day ${p.Today}: ${rp(p.ThisToDate)} vs ${rp(p.LastToDate)}${n != null ? ` (${n > 0 ? '+' : ''}${n}%)` : ''}`
  }
  if (sKey === 'wealth') {
    const a = d.Wealth || []
    if (a.length < 2) return 'No closed period yet'
    const n = a[a.length - 1].Total - a[a.length - 2].Total
    return `Now ${rp(a[a.length - 1].Total)} · ${n >= 0 ? '▲' : '▼'} ${rp(Math.abs(n))} since ${a[a.length - 2].Label}`
  }
  if (sKey === 'cat') return d.Categories[0] ? `Top: ${d.Categories[0].Category} ${rp(d.Categories[0].This)}` : 'No spending yet'
  const a = d.Debt.Rows
  return a.length ? `${rp(a[0].Debt)} now → ${rp(a[a.length - 1].Debt)} in 6 periods` : ''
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

  useEffect(() => {
    setBusy(true)
    apiFetch(`/overview/analysis?scope=${sScope}&periods=24`)
      .then((r) => (setD(r), setError('')))
      .catch((e) => setError(e.message))
      .finally(() => setBusy(false))
  }, [sScope, nVersion])
  useEffect(() => {
    if (!sOpen) return undefined
    const sPrev = document.body.style.overflow
    document.body.style.overflow = 'hidden' // kunci gulir halaman saat layar penuh
    return () => {
      document.body.style.overflow = sPrev
    }
  }, [sOpen])

  if (sError) return <p className="rounded-xl bg-red-50 p-4 text-sm text-danger">{sError}</p>
  if (!d) return <p className="rounded-2xl bg-white p-5 text-sm text-slate-500 shadow-sm">Loading charts…</p>
  const vMeta = Object.fromEntries(aCHARTS.map(([k, t, s]) => [k, { t, s }]))

  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center gap-3 px-1">
        <div className="flex-1">
          <p className="text-xs font-semibold tracking-wide text-slate-500 uppercase">④ Analysis</p>
          <p className="text-xs text-slate-500">
            {d.Scope === 'kita' ? `${sMe} + ${sPartner} combined · transfers between you are not counted` : 'Only my income & spending'}
          </p>
        </div>
        {sPartner && (
          <div className="flex overflow-hidden rounded-lg border border-slate-300 text-sm" role="group" aria-label="Analysis scope">
            {[
              ['me', 'Me'],
              ['kita', 'Kita'],
            ].map(([k, s]) => (
              <button key={k} type="button" onClick={() => setScope(k)} aria-pressed={sScope === k} className={`px-4 py-1.5 ${sScope === k ? 'bg-primary text-white' : 'bg-white text-slate-600'}`}>
                {s}
              </button>
            ))}
          </div>
        )}
      </div>
      <div className={`grid gap-4 transition-opacity md:grid-cols-2 ${bBusy ? 'opacity-50' : ''}`}>
        {aCHARTS.map(([k, sTitle, sSub]) => (
          <button
            key={k}
            type="button"
            onClick={() => (setOpen(k), setTable(false))}
            className={`group rounded-2xl bg-white p-4 text-left shadow-sm transition hover:shadow-md focus:ring-2 focus:ring-accent/40 focus:outline-none ${k === 'wealth' ? 'md:col-span-2' : ''}`}
            aria-label={`Open ${sTitle} full screen`}
          >
            <div className="flex items-start gap-2">
              <div className="flex-1">
                <p className="font-semibold text-primary">{sTitle}</p>
                <p className="text-xs text-slate-500">{summary(k, d)}</p>
              </div>
              <span className="rounded-lg p-1.5 text-slate-400 group-hover:bg-slate-100 group-hover:text-primary">
                <ExpandIcon />
              </span>
            </div>
            <div className="pointer-events-none mt-2 h-52">
              <ChartBody sKey={k} d={d} nRange={6} sCompare="same" bFull={false} />
            </div>
            <p className="mt-1 text-xs text-slate-400">{sSub} · tap to zoom</p>
          </button>
        ))}
      </div>

      {sOpen && (
        <div className="fixed inset-0 z-50 flex flex-col bg-white" role="dialog" aria-modal="true" aria-label={vMeta[sOpen].t}>
          <div className="flex items-center gap-3 border-b border-slate-200 px-4 py-3">
            <div className="flex-1">
              <p className="font-semibold text-primary">{vMeta[sOpen].t}</p>
              <p className="text-xs text-slate-500">{summary(sOpen, d)}</p>
            </div>
            <button type="button" onClick={() => setOpen('')} className="rounded-lg border border-slate-300 px-3 py-2 text-sm" aria-label="Close">
              ✕ Close
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-2 px-4 py-2 text-xs">
            {sOpen === 'ie' &&
              aRANGE.map(([n, s]) => (
                <button key={n} type="button" onClick={() => setRange(n)} className={`rounded-full px-3 py-1.5 ${nRange === n ? 'bg-primary text-white' : 'border border-slate-300'}`}>
                  {s}
                </button>
              ))}
            {sOpen === 'cat' &&
              [
                ['same', 'Same days so far'],
                ['full', 'Full last period'],
              ].map(([k, s]) => (
                <button key={k} type="button" onClick={() => setCompare(k)} className={`rounded-full px-3 py-1.5 ${sCompare === k ? 'bg-primary text-white' : 'border border-slate-300'}`}>
                  {s}
                </button>
              ))}
            <button type="button" onClick={() => setTable(!bTable)} className="ml-auto rounded-full border border-slate-300 px-3 py-1.5">
              {bTable ? 'Show chart' : 'Show table'}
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
            <p className="px-4 pb-3 text-center text-xs text-slate-500">
              Drag the slider handles under the chart to zoom in; drag the middle to move. Tap a bar or point for details.
              <span className="sm:hidden"> Turn your phone sideways for a wider view.</span>
            </p>
          )}
        </div>
      )}
    </section>
  )
}
