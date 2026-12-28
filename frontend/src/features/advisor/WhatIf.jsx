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
import { lazy, t as tr } from '../../i18n/index.js'
import { useSticky } from '../../shared/sticky.js'
import { Calc, Note } from '../../shared/Explain.jsx'

const aMON = lazy(() => (['Jan', tr('feb'), tr('mar'), tr('apr'), tr('may'), tr('jun'), tr('jul'), tr('aug'), tr('sep'), tr('oct'), tr('nov'), tr('dec')]))
// "2027-05" -> "May 2027" (label satu bulan, sama dengan label periode di backend)
function periodLabel(sCode) {
  const [y, m] = sCode.split('-').map(Number)
  return `${aMON[m - 1]} ${y}`
}

const sSELECT = 'input mt-1 w-full'

// Lebih dari Safe Limit tapi tipis (≤ 5% dari cicilan): kuning "slightly over", bukan merah.
// Hitungan tidak berubah; hanya cara menampilkannya agar selisih kecil tidak terlihat sama gentingnya.
const nSLIGHT = 0.05
const isSlight = (m) => m.Status === 'OVER' && -Number(m.Diff) <= Number(m.Plan) * nSLIGHT
function monthTag(m) {
  if (m.Status === 'PASS') return { sText: 'PASS', sCls: 'text-success' }
  if (isSlight(m)) return { sText: tr('slightlyOver'), sCls: 'text-warning' }
  return { sText: 'OVER', sCls: 'text-danger' }
}

// Hasil dibuat ringkas: kesimpulan selalu terlihat, rincian (bunga, per bulan, cek kas) bisa dibuka-tutup
function Result({ r, nBufferPct = 0 }) {
  const i = r.Interest
  const { aPage, footer } = usePaged(r.Months, 3, '', { sKey: 'whatif' })
  const aOver = r.Months.filter((m) => m.Status === 'OVER')
  const bSlight = !r.Safe && aOver.length > 0 && aOver.every(isSlight)
  const nWorstPct = aOver.length ? Math.max(...aOver.map((m) => (-Number(m.Diff) / Number(m.Plan)) * 100)) : 0
  const sBox = r.Safe ? 'bg-success-soft text-success' : bSlight ? 'bg-warning-soft text-warning' : 'bg-danger-soft text-danger'
  return (
    <div className="space-y-3">
      <div className={`rounded-xl p-3 text-sm ${sBox}`}>
        <p className="text-base font-bold">{r.Safe ? tr('advSafe') : bSlight ? tr('advSlight') : tr('advOver')}</p>
        <p className="text-body">
          {r.Safe
            ? tr('fitsWithinYourSafeLimitEvery', { v1: fmt(r.WorstDiff) })
            : tr('v1TheSafeLimitInOvermonths', { v1: bSlight ? tr('justAbove') : tr('over'), overMonths: r.OverMonths, length: r.Months.length, firstOver: r.FirstOver, v5: fmt(-Number(r.WorstDiff)), v6: nWorstPct.toFixed(1) })}
          {r.LongTerm && tr('longTermProjectionAssumesIncomeAnd')}
          {!r.HasData && tr('noHistoryYetSoTheSafe')}
          {r.Limited && tr('limitedData2')}
        </p>
      </div>
      {r.Fallback && (
        <div className={`rounded-xl p-3 text-sm ${r.Fallback.Ok ? 'bg-warning-soft text-body' : 'bg-danger-soft text-danger'}`}>
          <p className={`font-semibold ${r.Fallback.Ok ? 'text-warning' : ''}`}>
            {r.Fallback.Ok ? tr('possibleButPaidFromYourCash') : tr('yourCashCannotCoverTheGap')}
          </p>
          <div className="mt-1 space-y-0.5 text-body">
            <p>
              {tr('newInstallmentAboveTheSafeLimit')} <b>{fmt(r.Fallback.Shortfall)}</b> {tr('inTotal')}
            </p>
            {Number(r.Fallback.Existing) > 0 && (
              <p>
                {tr('existingInstallmentsAlreadyAboveYourDebt')} <b>{fmt(r.Fallback.Existing)}</b>
              </p>
            )}
            <p>
              {tr('toBePaidFromCash')} <b>{fmt(r.Fallback.Need)}</b> {tr('yourFreeCashNow')} <b>{fmt(r.Fallback.FreeCash)}</b> {tr('walletsGoalMoneyBillsDueThis')}
            </p>
          </div>
          {r.Fallback.Ok && Number(i.InterestTotal) > 0 && (
            <p className="mt-1 text-body">
              {tr('sinceTheCashIsTherePaying')} {fmt(Number(i.TotalToPay) - Number(i.InterestTotal))} {tr('inFullAvoids')} {fmt(i.InterestTotal)} {tr('interest')}
            </p>
          )}
        </div>
      )}
      <EmergencyNote vEF={r.Emergency} />

      <Collapsible bPlain sTitle={tr('interestDetails')} sSub={tr('totalInterestV1TotalToPay', { v1: fmt(i.InterestTotal), v2: fmt(i.TotalToPay) })}>
      <div className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
        {[
          [tr('principalMonth'), i.PrincipalPerMonth],
          [tr('interestMonth'), i.InterestPerMonth, i.RatePerMonthPct != null ? tr('ratepermonthpctFlat', { ratePerMonthPct: i.RatePerMonthPct }) : ''],
          [tr('totalInterest'), i.InterestTotal, i.RateTotalPct != null ? tr('ratetotalpctOfTheLoan', { rateTotalPct: i.RateTotalPct }) : ''],
          [tr('totalToPay'), i.TotalToPay],
        ].map(([s, n, sHint]) => (
          <div key={s} className="rounded-lg bg-sunken p-2">
            <p className="text-xs text-muted">{s}</p>
            <p className="font-semibold text-heading">{fmt(n)}</p>
            {sHint && <p className="text-xs text-muted">{sHint}</p>}
          </div>
        ))}
      </div>
      {i.LowInstallment && <p className="text-xs text-warning">{tr('installmentIsLowerThanThePrincipal')}</p>}
      {r.Mode === 'ADJUSTMENT' && (
        <Note
          sTitle={tr('howCalculated')}
          className="text-xs text-muted"
          ex={
            <Calc
              aRows={[
                { sLabel: tr('wiBaseInstallment'), nValue: Math.round(Number(r.PlanPerMonth) / (1 + (nBufferPct || 0) / 100)) },
                { sSign: '+', sLabel: tr('wiBuffer', { pct: nBufferPct || 0 }), nValue: Number(r.PlanPerMonth) - Math.round(Number(r.PlanPerMonth) / (1 + (nBufferPct || 0) / 100)) },
              ]}
              vTotal={{ sLabel: tr('wiCounted'), nValue: r.PlanPerMonth }}
            />
          }
        >
          {tr('countedAs')} {fmt(r.PlanPerMonth)}
          {tr('monthBufferAmountMayChange')}
        </Note>
      )}
      </Collapsible>

      <Collapsible bPlain sTitle={tr('monthByMonth')} sSub={tr('lengthMonthSV2OverThe', { length: r.Months.length, v2: r.OverMonths || 0 })}>
      {(() => {
        const m0 = r.Months.find((m) => Number(m.Diff) < 0) || r.Months[0]
        return (
          <Note
            sTitle={tr('howCalculated')}
            className="mb-1 text-xs text-muted"
            ex={
              m0 && (
                <Calc
                  aRows={[
                    { sLabel: `${tr('safeLimit')} · ${m0.Label}`, nValue: m0.SafeLimit },
                    { sSign: '−', sLabel: tr('installment'), nValue: m0.Plan },
                  ]}
                  vTotal={{ sLabel: Number(m0.Diff) < 0 ? tr('wiShortMonth') : tr('margin'), nValue: m0.Diff, bWarn: Number(m0.Diff) < 0 }}
                />
              )
            }
          >
            {tr('marginSafeLimitInstallmentMinusThe')}
          </Note>
        )
      })()}
      {/* HP: kartu per bulan */}
      <ul className="divide-y divide-line sm:hidden">
        {aPage.map((m) => {
          const t = monthTag(m)
          return (
            <li key={m.No} className="py-2 text-sm">
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-body">
                  <span className="mr-1 text-xs text-faint">{m.No}.</span>
                  {m.Label}
                </span>
                <span className={`shrink-0 text-xs font-semibold ${t.sCls}`}>{t.sText}</span>
              </div>
              <div className="mt-1 grid grid-cols-3 gap-2 text-xs tabular-nums">
                <span>
                  <span className="block text-muted">{tr('safeLimit')}</span>
                  {fmt(m.SafeLimit)}
                </span>
                <span>
                  <span className="block text-muted">{tr('installment')}</span>
                  {fmt(m.Plan)}
                </span>
                <span className={`text-right font-semibold ${t.sCls}`}>
                  <span className="block font-normal text-muted">{tr('margin')}</span>
                  {fmt(m.Diff, { bSign: true })}
                </span>
              </div>
            </li>
          )
        })}
      </ul>
      <div className="tbl-scroll hidden sm:block">
      <table className="w-full text-sm">
        <thead className="thead-acc text-xs">
          <tr>
            <th className="py-1 text-left font-normal">#</th>
            <th className="text-left font-normal">{tr('period')}</th>
            <th className="text-right font-normal">{tr('safeLimit')}</th>
            <th className="text-right font-normal">{tr('installment')}</th>
            <th className="text-right font-normal">{tr('margin')}</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {aPage.map((m) => (
            <tr key={m.No}>
              <td className="py-1.5 text-muted">{m.No}</td>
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
      </div>
      {footer}
      </Collapsible>

      {r.Cover && (
        <Collapsible bPlain sTitle={tr('cashCheckUntilPaydayV1', { v1: fmtDate(r.Cover.NextPayday) })} sSub={r.Cover.Ok ? tr('enoughCash') : tr('notEnoughCash')}>
        <div className={`rounded-xl p-3 text-sm ${r.Cover.Ok ? 'bg-sunken text-body' : 'bg-danger-soft text-danger'}`}>
          <p className="text-xs text-muted">
            {tr('bankEWallet')} {fmt(r.Cover.Cashless)} {tr('billsDueBeforePayday')} {fmt(r.Cover.BillsBeforePayday)} {tr('thisNewInstallment')} {fmt(r.Cover.NewInstallment)}
            {r.Cover.CardBillsBeforePayday > 0 && tr('creditCardBillsV1', { v1: fmt(r.Cover.CardBillsBeforePayday) })} ={' '}
            <b>{fmt(r.Cover.Cover)}</b>
          </p>
          <p className="text-xs">{r.Cover.Ok ? tr('enoughCashUntilPayday') : tr('notEnoughCashBeforePayday')}</p>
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
  const [vF, setF] = useSticky('adv.whatif', { principal: '', tenor: '3', installment: '', mode: 'FLAT', startPeriod: aStarts[0], firstDueDate: '' })
  const [vRes, setRes] = useSticky('adv.whatifRes', null)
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
    <Collapsible sTitle={tr('whatIfCanITakeThis')} sSub={tr('enterTheNumbersShownInThe')}>
      <form onSubmit={submit} noValidate className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-3">
          <MoneyInput sLabel={tr('loanItemPrice')} sValue={vF.principal} onChange={set('principal')} />
          <div>
            <FormField sLabel={tr('tenorMonths')} type="number" min={1} max={120} value={vF.tenor} onChange={set('tenor')} />
            <div className="mt-1 flex gap-1">
              {[3, 6, 12, 24].map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => set('tenor')(String(n))}
                  className={`rounded-full px-2 py-0.5 text-xs ${String(n) === vF.tenor ? 'sel' : 'border border-line-strong text-muted'}`}
                >
                  {n}x
                </button>
              ))}
            </div>
          </div>
          <MoneyInput sLabel={tr('installmentMonth')} sValue={vF.installment} onChange={set('installment')} sHint={tr('inclInterestAsShownInThe')} />
          <label className="block">
            <span className="text-sm font-medium text-body">{tr('amountType')}</span>
            <select value={vF.mode} onChange={set('mode')} className={sSELECT}>
              <option value="FLAT">{tr('fixedFlat')}</option>
              <option value="ADJUSTMENT">{tr('mayChangeAdjustment')}{vAdvisor.BufferPct}%)</option>
            </select>
          </label>
          <label className="block">
            <span className="text-sm font-medium text-body">{tr('firstInstallmentIn')}</span>
            <select value={vF.startPeriod} onChange={set('startPeriod')} className={sSELECT}>
              {aStarts.map((s, k) => (
                <option key={s} value={s}>
                  {vAdvisor.Timeline.find((t) => t.Period === s)?.Label || periodLabel(s)}
                  {k === 0 ? tr('thisPeriod') : ''}
                </option>
              ))}
            </select>
          </label>
          {vF.startPeriod === aStarts[0] && (
            <FormField sLabel={tr('firstDueDateOptional')} type="date" value={vF.firstDueDate} onChange={set('firstDueDate')} sHint={tr('forTheCashCheckUntilPayday')} />
          )}
        </div>
        <button type="submit" disabled={bBusy} className="btn btn-primary">
          {bBusy ? tr('checking') : tr('check')}
        </button>
      </form>
      {vRes && (
        <div className="mt-4">
          <Result key={JSON.stringify(vF)} r={vRes} nBufferPct={vAdvisor.BufferPct} />
        </div>
      )}
    </Collapsible>
  )
}
