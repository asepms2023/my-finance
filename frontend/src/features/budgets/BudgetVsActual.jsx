// =========================
// BUDGET VS ACTUAL MULTI-PERIODE (laporan hanya-baca, /api/budgets/history)
// Baris = kategori, kolom = periode (Budget | Actual), lalu rata-rata periode yang sudah selesai.
// Satu baris keterangan di atas tabel (arti nama kolom, warna merah, rata-rata).
// Actual merah = melewati budget. Catatan: "Budget too loose" (budget rata-rata >10% di atas realisasi)
// atau "Usually over" (realisasi rata-rata di atas budget). Bagian bawah: ringkasan Cap, belanja rutin, dll.
// Judul kolom & kolom Category menempel saat tabel di-scroll; tabel dibuka di ujung kanan (periode terbaru).
// =========================
import { useEffect, useRef, useState } from 'react'
import { apiFetch } from '../../shared/api.service.js'
import { Collapsible } from '../../shared/Collapsible.jsx'
import { formatRp } from '../../shared/money.js'

const aCOUNTS = [3, 6, 12]
const sTH = 'px-2 py-1.5 text-xs font-semibold whitespace-nowrap text-slate-500'
const sTD = 'px-2 py-1.5 text-right whitespace-nowrap tabular-nums'
const sCAT = 'sticky left-0 z-10 min-w-[140px] max-w-[160px] bg-white text-left shadow-[inset_-1px_0_0_#e2e8f0]'
const sHEAD = 'sticky z-20 bg-white'
const sCORNER = 'sticky left-0 z-30 bg-white text-left shadow-[inset_-1px_0_0_#e2e8f0]'
const nRow1 = 'top-0'
const nRow2 = 'top-[29px]'

const shortCode = (sCode) =>
  new Date(`${sCode}-01T00:00:00`).toLocaleDateString('en-GB', { month: 'short', year: '2-digit' })
// nominal ringkas tanpa "Rp" supaya tabel tidak terlalu lebar
const num = (v) => (v === null || v === undefined ? '–' : formatRp(v).replace('Rp ', ''))

function SummaryRow({ sLabel, aPeriods, fnCell, sNote }) {
  return (
    <tr className="border-t border-slate-100">
      <td className={`${sCAT} px-2 py-1.5 text-xs font-semibold text-slate-600`} title={sNote}>
        {sLabel}
      </td>
      {aPeriods.map((p) => (
        <td key={p.Code} colSpan={2} className={`${sTD} text-xs`}>
          {fnCell(p)}
        </td>
      ))}
      <td colSpan={3} />
    </tr>
  )
}

function Report({ vData }) {
  const aP = vData.Periods
  const refBox = useRef(null)
  // Dibuka dengan kolom Average langsung terlihat (penting di HP); geser ke kiri untuk periode sebelumnya
  useEffect(() => {
    const vBox = refBox.current
    const vAvg = vBox?.querySelector('[data-col="avg"]')
    const vCat = vBox?.querySelector('[data-col="cat"]')
    // kolom Average tepat di sebelah kanan kolom Category (yang menempel)
    if (vBox && vAvg && vCat) {
      vBox.scrollLeft += vAvg.getBoundingClientRect().left - vCat.getBoundingClientRect().right
    }
  }, [vData])
  if (aP.length === 0) return <p className="mt-3 text-sm text-slate-500">No periods since go-live yet.</p>
  return (
    <div ref={refBox} className="mt-3 max-h-[70vh] overflow-auto rounded-lg border border-slate-200">
      <table className="w-full text-sm">
        <thead>
          <tr>
            <th
              rowSpan={2}
              data-col="cat"
              className={`${sTH} ${sCORNER} ${nRow1} align-bottom shadow-[inset_-1px_-1px_0_#e2e8f0]`}
            >
              Category
            </th>
            {aP.map((p) => (
              <th
                key={p.Code}
                colSpan={2}
                className={`${sTH} ${sHEAD} ${nRow1} border-l border-slate-100 text-center text-slate-700`}
                title={`${p.Label}${p.PlanSaved ? '' : ' · plan not saved (budgets carried over)'}`}
              >
                {shortCode(p.Code)}
                {p.IsCurrent && <span className="ml-1 rounded bg-blue-50 px-1 text-[10px] text-accent">running</span>}
                {!p.PlanSaved && <span className="ml-0.5 text-warning">*</span>}
              </th>
            ))}
            <th
              colSpan={2}
              data-col="avg"
              className={`${sTH} ${sHEAD} ${nRow1} border-l border-slate-100 text-center text-slate-700`}
            >
              Average
            </th>
            <th
              rowSpan={2}
              className={`${sTH} ${sHEAD} ${nRow1} text-left align-bottom shadow-[inset_0_-1px_0_#e2e8f0]`}
            >
              Note
            </th>
          </tr>
          <tr>
            {[...aP, { Code: 'avg' }].map((p) => [
              <th
                key={`${p.Code}b`}
                className={`${sTH} ${sHEAD} ${nRow2} border-l border-slate-100 text-right shadow-[inset_0_-1px_0_#e2e8f0]`}
              >
                Budget
              </th>,
              <th key={`${p.Code}a`} className={`${sTH} ${sHEAD} ${nRow2} text-right shadow-[inset_0_-1px_0_#e2e8f0]`}>
                Actual
              </th>,
            ])}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {vData.Rows.map((r) => (
            <tr key={r.CategoryId}>
              <td className={`${sCAT} px-2 py-1.5 font-medium text-slate-700`}>{r.Name}</td>
              {r.Cells.map((c, i) => [
                <td key={`${i}b`} className={`${sTD} border-l border-slate-100 text-slate-500`}>
                  {num(c.Budget)}
                </td>,
                <td key={`${i}a`} className={`${sTD} ${c.Over ? 'font-semibold text-danger' : 'text-slate-800'}`}>
                  {num(c.Actual)}
                </td>,
              ])}
              <td className={`${sTD} border-l border-slate-100 text-slate-500`}>{num(r.AvgBudget)}</td>
              <td className={`${sTD} font-semibold`}>{num(r.AvgActual)}</td>
              <td className="px-2 py-1.5 text-xs whitespace-nowrap">
                {r.Loose && <span className="text-accent">Budget too loose</span>}
                {r.Tight && <span className="text-danger">Usually over</span>}
              </td>
            </tr>
          ))}
        </tbody>
        <tfoot className="border-t-2 border-slate-200 bg-slate-50">
          <SummaryRow sLabel="Spending limit" aPeriods={aP} fnCell={(p) => num(p.Cap)} />
          <SummaryRow
            sLabel="Everyday spending"
            aPeriods={aP}
            fnCell={(p) => (
              <span className={Number(p.Routine) > Number(p.Cap) ? 'font-semibold text-danger' : ''}>
                {num(p.Routine)}
                {p.CapUsedPct !== null && <span className="ml-1 text-slate-400">({p.CapUsedPct}%)</span>}
              </span>
            )}
          />
          <SummaryRow sLabel="Income" aPeriods={aP} fnCell={(p) => num(p.Income)} />
          <SummaryRow sLabel="To / from partner" aPeriods={aP} fnCell={(p) => num(p.PartnerNet)} />
          <SummaryRow sLabel="Installments paid" aPeriods={aP} fnCell={(p) => num(p.Debt)} />
          <SummaryRow
            sLabel="Put into savings / target"
            aPeriods={aP}
            fnCell={(p) => (
              <span className={Number(p.Deposited) < Number(p.SaveTarget) && p.Complete ? 'text-warning' : ''}>
                {num(p.Deposited)} / {num(p.SaveTarget)}
              </span>
            )}
          />
          <SummaryRow sLabel="Used from savings (planned)" aPeriods={aP} fnCell={(p) => num(p.UsedPlanned)} />
        </tfoot>
      </table>
    </div>
  )
}

// Satu catatan saja untuk seluruh tabel
const fmtDay = (sIso) => new Date(`${sIso}T00:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })

function Note({ vData }) {
  const p = vData.Periods[0]
  if (!p) return null
  const bCarried = vData.Periods.some((x) => !x.PlanSaved)
  return (
    <p className="mt-3 text-xs text-slate-500">
      {shortCode(p.Code)} = {fmtDay(p.Start)} – {fmtDay(p.End)} · <span className="text-danger">Red</span> = over budget
      · Average = finished periods ({vData.Complete}
      {vData.Complete < 3 ? ', more reliable from 3' : ''})
      {bCarried && (
        <>
          {' '}
          · <span className="text-warning">*</span> plan not saved
        </>
      )}
    </p>
  )
}

function Body({ sOwner }) {
  const [nCount, setCount] = useState(6)
  const [vData, setData] = useState(null)
  const [sError, setError] = useState('')
  useEffect(() => {
    let bLive = true
    apiFetch(`/budgets/history?owner=${sOwner}&count=${nCount}`)
      .then((d) => bLive && (setData(d), setError('')))
      .catch((e) => bLive && setError(e.message))
    return () => {
      bLive = false
    }
  }, [sOwner, nCount])

  return (
    <>
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className="text-slate-500">Last</span>
        {aCOUNTS.map((n) => (
          <button
            key={n}
            type="button"
            onClick={() => setCount(n)}
            aria-pressed={nCount === n}
            className={`rounded-md border px-2 py-0.5 ${
              nCount === n
                ? 'border-primary bg-primary text-white'
                : 'border-slate-300 text-slate-600 hover:bg-slate-100'
            }`}
          >
            {n}
          </button>
        ))}
        <span className="text-slate-500">periods</span>
      </div>
      {sError && <p className="mt-3 text-sm text-danger">{sError}</p>}
      {!vData && !sError && <p className="mt-3 text-sm text-slate-500">Loading…</p>}
      {vData && (
        <>
          <Note vData={vData} />
          <Report vData={vData} />
        </>
      )}
    </>
  )
}

export default function BudgetVsActual({ sOwner }) {
  // Isi baru dimuat saat kartu dibuka (Collapsible tidak merender isi selama tertutup)
  return (
    <Collapsible sTitle="Budget vs Actual" sSub="by category, period by period" className="text-sm">
      <Body sOwner={sOwner} />
    </Collapsible>
  )
}
