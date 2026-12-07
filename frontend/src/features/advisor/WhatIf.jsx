// What-If Simulator (Formula G): bunga dari selisih, PASS/OVER per bulan, Cash Coverage
import { useState } from 'react'
import { apiFetch } from '../../shared/api.service.js'
import { Collapsible, usePaged } from '../../shared/Collapsible.jsx'
import { fmtDate } from '../../shared/dates.js'
import FormField from '../../shared/FormField.jsx'
import MoneyInput from '../../shared/MoneyInput.jsx'
import { formatRp } from '../../shared/money.js'

// tampilan dibulatkan ke Rupiah penuh (perhitungan tetap presisi di backend)
const fmt = (n, o) => formatRp(n == null ? n : Math.round(Number(n)), o)
import { useToast } from '../../shared/Toast.jsx'
import EmergencyNote from './EmergencyNote.jsx'

const aMON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
// "2027-05" -> "May 2027 – Jun 2027" (sama dengan label periode di backend)
function periodLabel(sCode) {
  const [y, m] = sCode.split('-').map(Number)
  const [y2, m2] = m === 12 ? [y + 1, 1] : [y, m + 1]
  return `${aMON[m - 1]} ${y} – ${aMON[m2 - 1]} ${y2}`
}

const sSELECT = 'mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5'

// Lebih dari Safe Limit tapi tipis (≤ 5% dari cicilan): kuning "slightly over", bukan merah.
// Hitungan tidak berubah; hanya cara menampilkannya agar selisih kecil tidak terlihat sama gentingnya.
const nSLIGHT = 0.05
const isSlight = (m) => m.Status === 'OVER' && -Number(m.Diff) <= Number(m.Plan) * nSLIGHT
function monthTag(m) {
  if (m.Status === 'PASS') return { sText: 'PASS', sCls: 'text-success' }
  if (isSlight(m)) return { sText: 'Slightly over', sCls: 'text-warning' }
  return { sText: 'OVER', sCls: 'text-danger' }
}

// Hasil dibuat ringkas: kesimpulan selalu terlihat, rincian (bunga, per bulan, cek kas) bisa dibuka-tutup
function Result({ r }) {
  const i = r.Interest
  const { aPage, footer } = usePaged(r.Months, 3)
  const aOver = r.Months.filter((m) => m.Status === 'OVER')
  const bSlight = !r.Safe && aOver.length > 0 && aOver.every(isSlight)
  const nWorstPct = aOver.length ? Math.max(...aOver.map((m) => (-Number(m.Diff) / Number(m.Plan)) * 100)) : 0
  const sBox = r.Safe ? 'bg-green-50 text-success' : bSlight ? 'bg-amber-50 text-warning' : 'bg-red-50 text-danger'
  return (
    <div className="space-y-3">
      <div className={`rounded-xl p-3 text-sm ${sBox}`}>
        <p className="text-base font-bold">{r.Safe ? 'PASS' : bSlight ? 'SLIGHTLY OVER' : 'OVER'}</p>
        <p className="text-slate-700">
          {r.Safe
            ? `Fits within your safe limit every month (lowest margin ${fmt(r.WorstDiff)}/month).`
            : `${bSlight ? 'Just above' : 'Over'} the safe limit in ${r.OverMonths} of ${r.Months.length} months, first in ${r.FirstOver}: up to ${fmt(-Number(r.WorstDiff))}/month more than your income can carry (${nWorstPct.toFixed(1)}% of the installment).`}
          {r.LongTerm && ' Long-term projection: assumes income and spending stay at today’s average.'}
          {!r.HasData && ' No history yet, so the safe limit is 0.'}
          {r.Limited && ' Limited data.'}
        </p>
      </div>
      {r.Fallback && (
        <div className={`rounded-xl p-3 text-sm ${r.Fallback.Ok ? 'bg-amber-50 text-slate-700' : 'bg-red-50 text-danger'}`}>
          <p className={`font-semibold ${r.Fallback.Ok ? 'text-warning' : ''}`}>
            {r.Fallback.Ok ? 'Possible, but paid from your cash, not from monthly income' : 'Your cash cannot cover the gap either'}
          </p>
          <div className="mt-1 space-y-0.5 text-slate-700">
            <p>
              New installment above the safe limit: <b>{fmt(r.Fallback.Shortfall)}</b> in total
            </p>
            {Number(r.Fallback.Existing) > 0 && (
              <p>
                + existing installments already above your debt ceiling in the same months: <b>{fmt(r.Fallback.Existing)}</b>
              </p>
            )}
            <p>
              = to be paid from cash: <b>{fmt(r.Fallback.Need)}</b> · your free cash now: <b>{fmt(r.Fallback.FreeCash)}</b> (wallets − goal money
              − bills due this period)
            </p>
          </div>
          {r.Fallback.Ok && Number(i.InterestTotal) > 0 && (
            <p className="mt-1 text-slate-700">
              Since the cash is there, paying {fmt(Number(i.TotalToPay) - Number(i.InterestTotal))} in full avoids {fmt(i.InterestTotal)} interest.
            </p>
          )}
        </div>
      )}
      <EmergencyNote vEF={r.Emergency} />

      <Collapsible bPlain sTitle="Interest details" sSub={`total interest ${fmt(i.InterestTotal)} · total to pay ${fmt(i.TotalToPay)}`}>
      <div className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
        {[
          ['Principal / month', i.PrincipalPerMonth],
          ['Interest / month', i.InterestPerMonth, i.RatePerMonthPct != null ? `${i.RatePerMonthPct}% flat` : ''],
          ['Total interest', i.InterestTotal, i.RateTotalPct != null ? `${i.RateTotalPct}% of the loan` : ''],
          ['Total to pay', i.TotalToPay],
        ].map(([s, n, sHint]) => (
          <div key={s} className="rounded-lg bg-surface p-2">
            <p className="text-xs text-slate-500">{s}</p>
            <p className="font-semibold text-primary">{fmt(n)}</p>
            {sHint && <p className="text-xs text-slate-500">{sHint}</p>}
          </div>
        ))}
      </div>
      {i.LowInstallment && <p className="text-xs text-warning">Installment is lower than the principal per month. Check the numbers.</p>}
      {r.Mode === 'ADJUSTMENT' && <p className="text-xs text-slate-500">Counted as {fmt(r.PlanPerMonth)}/month (+ buffer, amount may change).</p>}
      </Collapsible>

      <Collapsible bPlain sTitle="Month by month" sSub={`${r.Months.length} month(s) · ${r.OverMonths || 0} over the limit`}>
      <p className="mb-1 text-xs text-slate-500">Margin = safe limit − installment. Minus = the part not covered by your monthly income.</p>
      {/* HP: kartu per bulan */}
      <ul className="divide-y divide-slate-100 sm:hidden">
        {aPage.map((m) => {
          const t = monthTag(m)
          return (
            <li key={m.No} className="py-2 text-sm">
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-slate-700">
                  <span className="mr-1 text-xs text-slate-400">{m.No}.</span>
                  {m.Label}
                </span>
                <span className={`shrink-0 text-xs font-semibold ${t.sCls}`}>{t.sText}</span>
              </div>
              <div className="mt-1 grid grid-cols-3 gap-2 text-xs tabular-nums">
                <span>
                  <span className="block text-slate-500">Safe limit</span>
                  {fmt(m.SafeLimit)}
                </span>
                <span>
                  <span className="block text-slate-500">Installment</span>
                  {fmt(m.Plan)}
                </span>
                <span className={`text-right font-semibold ${t.sCls}`}>
                  <span className="block font-normal text-slate-500">Margin</span>
                  {fmt(m.Diff, { bSign: true })}
                </span>
              </div>
            </li>
          )
        })}
      </ul>
      <table className="hidden w-full text-sm sm:table">
        <thead className="text-xs text-slate-500">
          <tr>
            <th className="py-1 text-left font-normal">#</th>
            <th className="text-left font-normal">Period</th>
            <th className="text-right font-normal">Safe limit</th>
            <th className="text-right font-normal">Installment</th>
            <th className="text-right font-normal">Margin</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {aPage.map((m) => (
            <tr key={m.No}>
              <td className="py-1.5 text-slate-500">{m.No}</td>
              <td>{m.Label}</td>
              <td className="text-right">{fmt(m.SafeLimit)}</td>
              <td className="text-right">{fmt(m.Plan)}</td>
              <td className={`text-right font-semibold whitespace-nowrap ${monthTag(m).sCls}`}>
                {monthTag(m).sText} {fmt(m.Diff, { bSign: true })}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {footer}
      </Collapsible>

      {r.Cover && (
        <Collapsible bPlain sTitle={`Cash check until payday (${fmtDate(r.Cover.NextPayday)})`} sSub={r.Cover.Ok ? 'enough cash' : 'not enough cash'}>
        <div className={`rounded-xl p-3 text-sm ${r.Cover.Ok ? 'bg-surface text-slate-700' : 'bg-red-50 text-danger'}`}>
          <p className="text-xs text-slate-600">
            Bank / e-wallet {fmt(r.Cover.Cashless)} − bills due before payday {fmt(r.Cover.BillsBeforePayday)} − this new
            installment {fmt(r.Cover.NewInstallment)}
            {r.Cover.CardBillsBeforePayday > 0 && ` − credit card bills ${fmt(r.Cover.CardBillsBeforePayday)}`} ={' '}
            <b>{fmt(r.Cover.Cover)}</b>
          </p>
          <p className="text-xs">{r.Cover.Ok ? 'Enough cash until payday.' : 'Not enough cash before payday.'}</p>
        </div>
        </Collapsible>
      )}
    </div>
  )
}

export default function WhatIf({ vAdvisor }) {
  const toast = useToast()
  const aStarts = Array.from({ length: 12 }, (_, k) => {
    const [y, m] = vAdvisor.Period.split('-').map(Number)
    const n = y * 12 + m - 1 + k
    return `${Math.floor(n / 12)}-${String((n % 12) + 1).padStart(2, '0')}`
  })
  const [vF, setF] = useState({ principal: '', tenor: '3', installment: '', mode: 'FLAT', startPeriod: aStarts[0], firstDueDate: '' })
  const [vRes, setRes] = useState(null)
  const [bBusy, setBusy] = useState(false)
  const set = (k) => (v) => setF((o) => ({ ...o, [k]: v?.target ? v.target.value : v }))

  async function submit(e) {
    e.preventDefault()
    setBusy(true)
    try {
      setRes(
        await apiFetch('/advisor/what-if', {
          sMethod: 'POST',
          vBody: { ...vF, tenor: Number(vF.tenor) || 0, firstDueDate: vF.firstDueDate || null },
        }),
      )
    } catch (vErr) {
      toast.error(vErr.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Collapsible sTitle="What-if: can I take this installment?" sSub="Enter the numbers shown in the PayLater / loan app. Interest is calculated for you.">
      <form onSubmit={submit} noValidate className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-3">
          <MoneyInput sLabel="Loan / item price" sValue={vF.principal} onChange={set('principal')} />
          <div>
            <FormField sLabel="Tenor (months)" type="number" min={1} max={120} value={vF.tenor} onChange={set('tenor')} />
            <div className="mt-1 flex gap-1">
              {[3, 6, 12, 24].map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => set('tenor')(String(n))}
                  className={`rounded-full px-2 py-0.5 text-xs ${String(n) === vF.tenor ? 'bg-primary text-white' : 'border border-slate-300 text-slate-600'}`}
                >
                  {n}x
                </button>
              ))}
            </div>
          </div>
          <MoneyInput sLabel="Installment / month" sValue={vF.installment} onChange={set('installment')} sHint="incl. interest, as shown in the app" />
          <label className="block">
            <span className="text-sm font-medium text-slate-700">Amount type</span>
            <select value={vF.mode} onChange={set('mode')} className={sSELECT}>
              <option value="FLAT">Fixed (FLAT)</option>
              <option value="ADJUSTMENT">May change (ADJUSTMENT, +{vAdvisor.BufferPct}%)</option>
            </select>
          </label>
          <label className="block">
            <span className="text-sm font-medium text-slate-700">First installment in</span>
            <select value={vF.startPeriod} onChange={set('startPeriod')} className={sSELECT}>
              {aStarts.map((s, k) => (
                <option key={s} value={s}>
                  {vAdvisor.Timeline.find((t) => t.Period === s)?.Label || periodLabel(s)}
                  {k === 0 ? ' (this period)' : ''}
                </option>
              ))}
            </select>
          </label>
          {vF.startPeriod === aStarts[0] && (
            <FormField sLabel="First due date (optional)" type="date" value={vF.firstDueDate} onChange={set('firstDueDate')} sHint="for the cash check until payday" />
          )}
        </div>
        <button type="submit" disabled={bBusy} className="rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">
          {bBusy ? 'Checking…' : 'Check'}
        </button>
      </form>
      {vRes && (
        <div className="mt-4">
          <Result key={JSON.stringify(vF)} r={vRes} />
        </div>
      )}
    </Collapsible>
  )
}
