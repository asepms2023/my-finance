// =========================
// BUDGET VS ACTUAL MULTI-PERIODE (laporan hanya-baca, /api/budgets/history)
// Kolom = periode From–To: periode lalu (Budget | Actual), periode berjalan, dan proyeksi ke depan (Budget saja).
// Default: periode berjalan + 11 ke depan. From bisa mundur s.d. go-live untuk melihat Actual sebelumnya.
// Baris atas = ringkasan (Income, Partner, Installments, Savings, Everyday spending), lalu per kategori.
// Kolom Average (periode yang sudah selesai) ditaruh tepat setelah nama baris agar selalu terlihat.
// Actual merah = melewati budget. Judul kolom & nama baris menempel saat tabel di-scroll.
// =========================
import { useEffect, useState } from 'react'
import { apiFetch } from '../../shared/api.service.js'
import { Collapsible } from '../../shared/Collapsible.jsx'
import InfoTip from '../../shared/InfoTip.jsx'
import { formatRp } from '../../shared/money.js'

const sTH = 'px-2 py-1.5 text-xs font-semibold whitespace-nowrap text-slate-500'
const sTD = 'px-2 py-1.5 text-right whitespace-nowrap tabular-nums'
const sCAT = 'sticky left-0 z-10 w-[160px] min-w-[160px] max-w-[160px] bg-white text-left shadow-[inset_-1px_0_0_#e2e8f0]'
// Kolom Average menempel di laptop (≥640px); di HP tidak, agar ruang periode cukup
const sAVG1 = 'sm:sticky sm:left-[160px] sm:z-10 w-[104px] min-w-[104px] max-w-[104px]'
const sAVG2 = 'sm:sticky sm:left-[264px] sm:z-10 w-[104px] min-w-[104px] max-w-[104px] sm:shadow-[inset_-1px_0_0_#94a3b8]'
const sHEAD = 'sticky z-20 bg-white'
const sCORNER = 'sticky left-0 z-30 bg-white text-left shadow-[inset_-1px_0_0_#e2e8f0]'
const nRow1 = 'top-0'
const nRow2 = 'top-[29px]'
const sSELECT = 'rounded-md border border-slate-300 bg-white px-2 py-1 text-xs'

const shortCode = (sCode) =>
  new Date(`${sCode}-01T00:00:00`).toLocaleDateString('en-GB', { month: 'short', year: '2-digit' })
// nominal ringkas tanpa "Rp" supaya tabel tidak terlalu lebar
const num = (v) => (v === null || v === undefined ? '–' : formatRp(v).replace('Rp ', ''))
const fmtDay = (sIso) => new Date(`${sIso}T00:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })

// Baris ringkasan: [kunci di Sum, label, penjelasan (title)]
const aSUM = [
  ['Income', 'Income', 'Budget = expected income (flat, carried over). Actual = all income recorded.'],
  ['Partner', 'To / from partner', 'Budget = average of the last 3 periods. Actual = transfers recorded (+ received / − sent).'],
  ['Installments', 'Installments', 'Budget = bills of this period (paid here + still unpaid). Actual = paid in this period.'],
  ['Savings', 'Put into savings', 'Budget = savings target. Actual = deposited into goals.'],
  ['Everyday', 'Everyday spending', 'Budget = spending limit (Expense Cap). Future: income ± partner − installments − savings. Actual = all categories.'],
  ['Goals', 'Goal balance (projected)', 'Budget = your goal balance now + the savings target of each coming period (assumes every target is deposited). Actual = your goal balance now.'],
  ['NotAssigned', 'Not assigned', 'Spending limit minus all category limits. Positive = room left (can be saved). Negative = limits are more than the cap.'],
]

function PeriodHead({ p }) {
  const sTitle = `${p.Label}${p.Kind === 'future' ? ' · plan only' : ''}${p.PlanSaved ? '' : ' · plan not saved (carried over)'}`
  return (
    <th
      colSpan={2}
      className={`${sTH} ${sHEAD} ${nRow1} border-l text-center ${
        p.IsCurrent ? 'border-accent text-slate-800' : 'border-slate-100 text-slate-700'
      } ${p.Kind === 'future' ? 'text-slate-500' : ''}`}
      title={sTitle}
    >
      {shortCode(p.Code)}
      {p.IsCurrent && <span className="ml-1 rounded bg-blue-50 px-1 text-[10px] text-accent">running</span>}
      {p.Kind === 'future' && <span className="ml-1 rounded bg-slate-100 px-1 text-[10px] text-slate-500">plan</span>}
      {p.FitCut != null && (
        <span className="ml-1 rounded bg-amber-50 px-1 text-[10px] text-warning" title={`Category limits are more than this period's cap: flexible ones cut by ${p.FitCut}%`}>
          −{p.FitCut}%
        </span>
      )}
      {!p.PlanSaved && <span className="ml-0.5 text-warning">*</span>}
    </th>
  )
}

function Pair({ b, a, bOver, bFuture, bCur, sExtra, bAvg, sBg = 'bg-white' }) {
  return [
    <td
      key="b"
      className={`${sTD} ${bAvg ? `${sAVG1} ${sBg}` : `border-l ${bCur ? 'border-accent' : 'border-slate-100'}`} ${bFuture ? 'text-slate-600' : 'text-slate-500'}`}
    >
      {num(b)}
    </td>,
    <td
      key="a"
      className={`${sTD} ${bOver ? 'font-semibold text-danger' : 'text-slate-800'} ${bFuture ? 'text-slate-300' : ''} ${bAvg ? `${sAVG2} ${sBg}` : ''}`}
    >
      {bFuture ? '' : num(a)}
      {sExtra}
    </td>,
  ]
}

function Report({ vData }) {
  const aP = vData.Periods
  if (aP.length === 0) return <p className="mt-3 text-sm text-slate-500">No periods since go-live yet.</p>
  const S = vData.SumAvg || {}
  return (
    <div className="mt-3 max-h-[70vh] overflow-auto rounded-lg border border-slate-200">
      <table className="w-full text-sm">
        <thead>
          <tr>
            <th rowSpan={2} className={`${sTH} ${sCORNER} ${nRow1} align-bottom shadow-[inset_-1px_-1px_0_#e2e8f0]`}>
              Item
            </th>
            <th colSpan={2} className={`${sTH} ${sHEAD} ${nRow1} text-center text-slate-700 sm:left-[160px] sm:z-30 sm:shadow-[inset_-1px_0_0_#94a3b8]`}>
              Average ({vData.AvgPeriods?.length || 0} periods)
            </th>
            {aP.map((p) => (
              <PeriodHead key={p.Code} p={p} />
            ))}
          </tr>
          <tr>
            {[{ Code: 'avg' }, ...aP].map((p) => [
              <th
                key={`${p.Code}b`}
                className={`${sTH} ${sHEAD} ${nRow2} ${p.Code === 'avg' ? 'sm:left-[160px] sm:z-30' : `border-l ${p.IsCurrent ? 'border-accent' : 'border-slate-100'}`} text-right shadow-[inset_0_-1px_0_#e2e8f0]`}
              >
                Budget
              </th>,
              <th
                key={`${p.Code}a`}
                className={`${sTH} ${sHEAD} ${nRow2} text-right shadow-[inset_0_-1px_0_#e2e8f0] ${p.Code === 'avg' ? 'sm:left-[264px] sm:z-30 sm:shadow-[inset_-1px_-1px_0_#94a3b8]' : ''}`}
              >
                {p.Kind === 'future' ? '' : 'Actual'}
              </th>,
            ])}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100 bg-slate-50">
          {aSUM.map(([sKey, sLabel, sNote]) => (
            <tr key={sKey}>
              <td className={`${sCAT} bg-slate-50 px-2 py-1.5 text-xs font-semibold text-slate-600`}>
                <InfoTip sTitle={sLabel} aLines={sNote.split('. ').map((x) => x.replace(/\.$/, '') + '.')}>
                  {sLabel}
                </InfoTip>
              </td>
              <Pair b={S[sKey]?.Budget} a={S[sKey]?.Actual} bAvg sBg="bg-slate-50" />
              {aP.map((p) => {
                const v = p.Sum[sKey] || { Budget: null, Actual: null }
                const bOver =
                  sKey === 'Everyday'
                    ? v.Actual !== null && Number(v.Actual) > Number(v.Budget)
                    : sKey === 'Income'
                      ? p.Complete && v.Actual !== null && Number(v.Actual) < Number(v.Budget)
                      : sKey === 'Savings'
                        ? p.Complete && v.Actual !== null && Number(v.Actual) < Number(v.Budget)
                        : false
                return (
                  <Pair
                    key={p.Code}
                    b={v.Budget}
                    a={v.Actual}
                    bOver={bOver}
                    bFuture={p.Kind === 'future'}
                    bCur={p.IsCurrent}
                    sExtra={
                      sKey === 'Everyday' && p.CapUsedPct !== null ? (
                        <span className="ml-1 text-xs font-normal text-slate-400">({p.CapUsedPct}%)</span>
                      ) : null
                    }
                  />
                )
              })}
            </tr>
          ))}
        </tbody>
        <tbody className="divide-y divide-slate-100 border-t-2 border-slate-200">
          {vData.Rows.map((r) => (
            <tr key={r.CategoryId}>
              <td className={`${sCAT} px-2 py-1.5 font-medium text-slate-700`}>
                <InfoTip
                  sTitle={`${r.Name} · ${r.Fixed ? 'Fixed (not cut by Fit to cap)' : 'Flexible'}`}
                  aLines={[
                    r.AvgActual != null && `Average spent (3 finished periods): ${formatRp(r.AvgActual)}`,
                    r.AvgBudget != null && `Average limit: ${formatRp(r.AvgBudget)}`,
                    r.Suggest != null && `Suggested limit ${formatRp(r.Suggest)}: ${r.SuggestFrom}`,
                    r.Flag === 'tight' && 'Spent more than the limit 2 periods in a row: the limit is too tight.',
                    r.Flag === 'loose' && 'Spent under 60% of the limit 3 periods in a row: the limit is too loose.',
                    'Future periods: the limit is carried over, and cut proportionally if all limits are more than that period’s cap.',
                  ]}
                >
                  {r.Name}
                </InfoTip>
                {r.Flag === 'tight' && <span className="ml-1 text-[10px] font-semibold text-danger">too tight</span>}
                {r.Flag === 'loose' && <span className="ml-1 text-[10px] font-semibold text-accent">too loose</span>}
              </td>
              <Pair b={r.AvgBudget} a={r.AvgActual} bAvg />
              {r.Cells.map((c, i) => (
                <Pair
                  key={aP[i].Code}
                  b={c.Budget}
                  a={c.Actual}
                  bOver={c.Over}
                  bFuture={aP[i].Kind === 'future'}
                  bCur={aP[i].IsCurrent}
                />
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

// Satu catatan saja untuk seluruh tabel
function Note({ vData }) {
  const p = vData.Periods.find((x) => x.Start) || vData.Periods[0]
  if (!p) return null
  const bCarried = vData.Periods.some((x) => !x.PlanSaved)
  return (
    <p className="mt-2 text-xs text-slate-500">
      {p.Start ? `${shortCode(p.Code)} = ${fmtDay(p.Start)} – ${fmtDay(p.End)} · ` : ''}
      <span className="text-danger">Red</span> = over budget · <b>plan</b> = future period (budget only) · Average = last{' '}
      {vData.AvgPeriods?.length ? `${vData.AvgPeriods.length} finished periods (${[...vData.AvgPeriods].reverse().map(shortCode).join(', ')})` : 'finished periods (none yet)'}
      {vData.Complete < 3 ? ', more reliable from 3' : ''}, the same whatever From–To you pick
      {bCarried && (
        <>
          {' '}
          · <span className="text-warning">*</span> plan carried over
        </>
      )}
    </p>
  )
}

// Kapan semua goal / dana darurat tercapai (bagian Anda), dari proyeksi target tabungan
function GoalLine({ g }) {
  if (!g) return <p className="mt-1 text-xs text-slate-500">No active savings goals yet: create one in Savings Goals to see when it is reached.</p>
  const when = (sCode, bIn) => (sCode ? `${bIn ? '' : 'around '}${shortCode(sCode)}` : 'not reached (savings target is 0)')
  return (
    <p className="mt-1 text-xs text-slate-600">
      Goals (your part): {formatRp(g.Balance)} of {formatRp(g.Target)} · all reached <b>{when(g.ReachBy, g.ReachInView)}</b>
      {g.EfTarget != null && (
        <>
          {' '}
          · emergency fund {formatRp(g.EfBalance)} of {formatRp(g.EfTarget)} → <b>{when(g.EfReachBy, g.EfReachInView)}</b>
        </>
      )}{' '}
      <span className="text-slate-400">(if every savings target is deposited)</span>
    </p>
  )
}

function Body({ sOwner }) {
  const [vRange, setRange] = useState({ sFrom: '', sTo: '' })
  const [vData, setData] = useState(null)
  const [sError, setError] = useState('')
  useEffect(() => {
    let bLive = true
    const sQ = vRange.sFrom ? `&start=${vRange.sFrom}&end=${vRange.sTo}` : ''
    apiFetch(`/budgets/history?owner=${sOwner}${sQ}`)
      .then((d) => bLive && (setData(d), setError('')))
      .catch((e) => bLive && setError(e.message))
    return () => {
      bLive = false
    }
  }, [sOwner, vRange])

  const aOpt = vData?.Options || []
  const sFrom = vRange.sFrom || vData?.From || ''
  const sTo = vRange.sTo || vData?.To || ''
  // To tidak boleh sebelum From; rentang maks. 24 periode (diperiksa juga di server)
  const pick = (sKey, sVal) => {
    const v = { sFrom, sTo, [sKey]: sVal }
    if (v.sFrom > v.sTo) v[sKey === 'sFrom' ? 'sTo' : 'sFrom'] = sVal
    setRange(v)
  }

  return (
    <>
      {vData && (
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="text-slate-500">From</span>
          <select value={sFrom} onChange={(e) => pick('sFrom', e.target.value)} className={sSELECT} aria-label="From period">
            {aOpt.map((o) => (
              <option key={o.Code} value={o.Code}>
                {shortCode(o.Code)}
              </option>
            ))}
          </select>
          <span className="text-slate-500">To</span>
          <select value={sTo} onChange={(e) => pick('sTo', e.target.value)} className={sSELECT} aria-label="To period">
            {aOpt.map((o) => (
              <option key={o.Code} value={o.Code}>
                {shortCode(o.Code)}
              </option>
            ))}
          </select>
          {vRange.sFrom && (
            <button type="button" onClick={() => setRange({ sFrom: '', sTo: '' })} className="text-accent hover:underline">
              Reset (now + 11)
            </button>
          )}
        </div>
      )}
      {sError && <p className="mt-3 text-sm text-danger">{sError}</p>}
      {!vData && !sError && <p className="mt-3 text-sm text-slate-500">Loading…</p>}
      {vData && (
        <>
          <Note vData={vData} />
          <GoalLine g={vData.Goals} />
          <Report vData={vData} />
        </>
      )}
    </>
  )
}

export default function BudgetVsActual({ sOwner }) {
  // Isi baru dimuat saat kartu dibuka (Collapsible tidak merender isi selama tertutup)
  return (
    <Collapsible sTitle="Budget vs Actual" sSub="past, this period and the next 11 · by category" className="text-sm">
      <Body sOwner={sOwner} />
    </Collapsible>
  )
}
