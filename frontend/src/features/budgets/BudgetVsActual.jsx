// =========================
// BUDGET VS ACTUAL MULTI-PERIODE (laporan hanya-baca, /api/budgets/history)
// Kolom = periode From–To: periode lalu (Budget | Actual), periode berjalan, dan proyeksi ke depan (Budget saja).
// Default: periode berjalan + 3 ke depan. From bisa mundur s.d. go-live untuk melihat Actual sebelumnya.
// Baris atas = ringkasan (Income, Partner, Installments, Savings, Everyday spending), lalu per kategori.
// Kolom Average (periode yang sudah selesai) ditaruh tepat setelah nama baris agar selalu terlihat.
// Actual merah = melewati budget. Judul kolom & nama baris menempel saat tabel di-scroll.
// =========================
import { useEffect, useMemo, useState } from 'react'
import { apiFetch } from '../../shared/api.service.js'
import { Collapsible } from '../../shared/Collapsible.jsx'
import InfoTip from '../../shared/InfoTip.jsx'
import { formatRp } from '../../shared/money.js'
import { lazy, sLOCALE, t, useLang } from '../../i18n/index.js'
import { useSticky } from '../../shared/sticky.js'
import { useColTable } from '../../shared/table/useColTable.jsx'
import { InfoIcon, Note as ExNote } from '../../shared/Explain.jsx'

const sTH = 'px-2 py-1.5 text-xs font-semibold whitespace-nowrap text-muted'
const sTD = 'px-2 py-1.5 text-right whitespace-nowrap tabular-nums'
const sCAT = 'sticky left-0 z-10 w-[160px] min-w-[160px] max-w-[160px] bg-panel text-left shadow-[inset_-1px_0_0_var(--c-line)]'
// Kolom Average menempel di laptop (≥640px); di HP tidak, agar ruang periode cukup
const sAVG1 = 'sm:sticky sm:left-[160px] sm:z-10 w-[104px] min-w-[104px] max-w-[104px]'
const sAVG2 = 'sm:sticky sm:left-[264px] sm:z-10 w-[104px] min-w-[104px] max-w-[104px] sm:shadow-[inset_-1px_0_0_var(--c-line-strong)]'
const sHEAD = 'sticky z-20 bg-panel'
const sCORNER = 'sticky left-0 z-30 bg-panel text-left shadow-[inset_-1px_0_0_var(--c-line)]'
const nRow1 = 'top-0'
const nRow2 = 'top-[29px]'
const sSELECT = 'input input-xs'

const shortCode = (sCode) =>
  new Date(`${sCode}-01T00:00:00`).toLocaleDateString(sLOCALE, { month: 'short', year: '2-digit' })
// nominal ringkas tanpa "Rp" supaya tabel tidak terlalu lebar
const num = (v) => (v === null || v === undefined ? '–' : formatRp(v).replace('Rp ', ''))
const fmtDay = (sIso) => new Date(`${sIso}T00:00:00`).toLocaleDateString(sLOCALE, { day: 'numeric', month: 'short' })

// Baris ringkasan: [kunci di Sum, label, penjelasan (title)]
const aSUM = lazy(() => ([
  ['Income', t('income2'), t('budgetExpectedIncomeFlatCarriedOver')],
  ['Partner', t('toFromPartner'), t('budgetAverageOfTheLast3')],
  ['Installments', t('installments'), t('budgetBillsOfThisPeriodPaid')],
  ['Savings', t('putIntoSavings'), t('budgetSavingsTargetActualDepositedInto')],
  ['Adjust', t('adjustRow'), t('adjustRowNote')],
  ['Everyday', t('everydaySpending'), t('budgetSpendingLimitExpenseCapFuture')],
  ['Goals', t('goalBalanceProjected'), t('budgetYourGoalBalanceNowThe')],
  ['NotAssigned', t('notAssigned'), t('spendingLimitMinusAllCategoryLimits')],
]))

function PeriodHead({ p }) {
  const sTitle = `${p.Label}${p.Kind === 'future' ? t('planOnly') : ''}${p.PlanSaved ? '' : t('planNotSavedCarriedOver')}`
  return (
    <th
      colSpan={2}
      className={`${sTH} ${sHEAD} ${nRow1} border-l text-center ${
        p.IsCurrent ? 'border-accent text-ink' : 'border-line text-body'
      } ${p.Kind === 'future' ? 'text-muted' : ''}`}
      title={sTitle}
    >
      {shortCode(p.Code)}
      {p.IsCurrent && <span className="ml-1 rounded bg-info-soft px-1 text-[10px] text-link">{t('running')}</span>}
      {p.Kind === 'future' && <span className="ml-1 rounded bg-sunken px-1 text-[10px] text-muted">{t('plan2')}</span>}
      {p.FitCut != null && (
        <span className="ml-1 rounded bg-warning-soft px-1 text-[10px] text-warning" title={t('categoryLimitsAreMoreThanThis', { fitCut: p.FitCut })}>
          −{p.FitCut}%
        </span>
      )}
      {!p.PlanSaved && <span className="ml-0.5 text-warning">*</span>}
    </th>
  )
}

function Num({ v, vTip }) {
  if (!vTip || v === null || v === undefined) return num(v)
  return (
    <InfoTip sTitle={vTip.sTitle} aLines={vTip.aLines}>
      {num(v)}
    </InfoTip>
  )
}

function Pair({ b, a, bOver, bFuture, bCur, sExtra, bAvg, sBg = 'bg-panel', vTipB, vTipA }) {
  return [
    <td
      key="b"
      className={`${sTD} ${bAvg ? `${sAVG1} ${sBg}` : `border-l ${bCur ? 'border-accent' : 'border-line'}`} text-muted`}
    >
      <Num v={b} vTip={vTipB} />
    </td>,
    <td
      key="a"
      className={`${sTD} ${bOver ? 'font-semibold text-danger' : 'text-ink'} ${bFuture ? 'text-faint' : ''} ${bAvg ? `${sAVG2} ${sBg}` : ''}`}
    >
      {bFuture ? '' : <Num v={a} vTip={vTipA} />}
      {sExtra}
    </td>,
  ]
}

// Rincian sel (tooltip): dari mana angka Penyesuaian & Cicilan berasal
const aADJ = lazy(() => ({
  ExtraIncome: t('adjExtraIncome'),
  Partner: t('adjPartner'),
  PartnerLater: t('adjPartnerLater'),
  Penalty: t('adjPenalty'),
  Carry: t('adjCarry'),
}))
const rp = (v) => formatRp(v ?? 0)
const sgn = (v) => `${Number(v) < 0 ? '−' : '+'} ${formatRp(Math.abs(Number(v || 0)))}`

// Penjelasan rumus untuk setiap angka ringkasan (judul + baris rumus dengan angka periode itu)
function sumTip(sKey, p, sSide) {
  const S = p.Sum
  const v = S[sKey] || {}
  const sTitle = `${p.Label} · ${sSide === 'b' ? t('budget') : t('actual')}`
  const L = (...a) => ({ sTitle, aLines: a.filter(Boolean) })
  const bFut = p.Kind === 'future'
  if (sSide === 'b') {
    switch (sKey) {
      case 'Income':
        return L(t('tipIncomeB'), p.PlanSaved ? t('tipPlanSaved') : t('tipPlanCarried'))
      case 'Partner':
        return L(t('tipPartnerB'))
      case 'Installments':
        return L(t('tipInstB'), Number(p.EarlyPaid) > 0 && t('earlyPaidNoteV1', { v1: rp(p.EarlyPaid) }))
      case 'Savings':
        return L(t('tipSavB'))
      case 'Adjust':
        return L(
          t('tipAdjB'),
          ...(p.AdjustParts || []).map((x) => `${aADJ[x.Kind] || x.Kind}: ${sgn(x.Amount)}`),
        )
      case 'Everyday': {
        const nPar = Number(S.Partner?.Budget || 0)
        return L(
          t('tipEverydayB'),
          `${rp(S.Income?.Budget)} ${nPar ? sgn(nPar) : ''} − ${rp(S.Installments?.Budget)} − ${rp(S.Savings?.Budget)}${
            S.Adjust?.Budget != null ? ' ' + sgn(S.Adjust.Budget) : ''
          } = ${rp(v.Budget)}`,
          bFut && t('tipFuturePartner'),
        )
      }
      case 'Goals':
        return L(t(bFut ? 'tipGoalsFuture' : 'tipGoalsB'))
      case 'NotAssigned':
        return L(t('tipNotAssignedV1', { cap: rp(S.Everyday?.Budget), cats: rp(Number(S.Everyday?.Budget || 0) - Number(v.Budget || 0)), v1: rp(v.Budget) }))
      default:
        return null
    }
  }
  switch (sKey) {
    case 'Income':
      return L(t('tipIncomeA'))
    case 'Partner':
      return L(t('tipPartnerA'))
    case 'Installments':
      return L(t('tipInstA'))
    case 'Savings':
      return L(t('tipSavA'))
    case 'Everyday':
      return L(t('tipEverydayA'), p.CapUsedPct != null && t('tipCapUsedV1', { v1: p.CapUsedPct }))
    case 'Goals':
      return L(t('tipGoalsA'))
    default:
      return null
  }
}

function catTip(r, p, sSide) {
  const sTitle = `${r.Name} · ${p.Label} · ${sSide === 'b' ? t('budget') : t('actual')}`
  return { sTitle, aLines: [sSide === 'b' ? (p.Kind === 'future' ? t('tipCatBFuture') : t('tipCatB')) : t('tipCatA')] }
}

// Baris kategori bisa diurutkan per kolom (Budget / Actual tiap periode, rata-rata) dan disaring per nama.
// Baris ringkasan di atas tetap di tempatnya.
function useCatTable(vData, sOwner) {
  const aP = vData.Periods
  const sLang = useLang() // judul kolom ikut berganti bahasa tanpa memuat ulang
  const aCols = useMemo(() => {
    const n = (v) => (v === null || v === undefined ? null : Number(v))
    const a = [
      { sKey: 'name', sLabel: t('item'), sKind: 'list', get: (r) => r.Name },
      { sKey: 'avgB', sLabel: `${t('budget')} · ${t('avgShort')}`, sShort: t('budget'), bNum: true, bRight: true, get: (r) => n(r.AvgBudget) },
      { sKey: 'avgA', sLabel: `${t('actual')} · ${t('avgShort')}`, sShort: t('actual'), bNum: true, bRight: true, get: (r) => n(r.AvgActual) },
    ]
    aP.forEach((p, i) => {
      a.push({ sKey: `b${p.Code}`, sLabel: `${t('budget')} · ${shortCode(p.Code)}`, sShort: t('budget'), bNum: true, bRight: true, get: (r) => n(r.Cells[i]?.Budget) })
      if (p.Kind !== 'future') a.push({ sKey: `a${p.Code}`, sLabel: `${t('actual')} · ${shortCode(p.Code)}`, sShort: t('actual'), bNum: true, bRight: true, get: (r) => n(r.Cells[i]?.Actual) })
    })
    return a
  }, [aP, sLang])
  return useColTable(vData.Rows, aCols, `bva.${sOwner}`)
}

function Report({ vData, sOwner }) {
  const aP = vData.Periods
  const { aOut: aCatRows, head, chips } = useCatTable(vData, sOwner)
  if (aP.length === 0) return <p className="mt-3 text-sm text-muted">{t('noPeriodsSinceGoLiveYet')}</p>
  const S = vData.SumAvg || {}
  // Rata-rata baru tampil bila sudah ada minimal 2 periode selesai (2 → rata-rata 2, 3+ → rata-rata 3)
  const bAvg = (vData.AvgPeriods?.length || 0) >= 2
  const vAvgTip = bAvg
    ? { sTitle: t('averageNPeriods', { n: vData.AvgPeriods.length }), aLines: [t('tipAvgV1', { v1: [...vData.AvgPeriods].reverse().map(shortCode).join(', ') })] }
    : null
  return (
    <>
    {chips}
    <div className="tbl-scroll mt-3 rounded-lg border border-line">
      <table className="w-full text-sm">
        <thead className="thead-acc">
          <tr>
            <th rowSpan={2} className={`${sTH} ${sCORNER} ${nRow1} align-bottom shadow-[inset_-1px_-1px_0_var(--c-line)]`}>
              {head('name')}
            </th>
            {bAvg && (
              <th colSpan={2} className={`${sTH} ${sHEAD} ${nRow1} text-center text-body sm:left-[160px] sm:z-30 sm:shadow-[inset_-1px_0_0_var(--c-line-strong)]`}>
                {t('averageNPeriods', { n: vData.AvgPeriods.length })}
              </th>
            )}
            {aP.map((p) => (
              <PeriodHead key={p.Code} p={p} />
            ))}
          </tr>
          <tr>
            {[...(bAvg ? [{ Code: 'avg' }] : []), ...aP].map((p) => [
              <th
                key={`${p.Code}b`}
                className={`${sTH} ${sHEAD} ${nRow2} ${p.Code === 'avg' ? 'sm:left-[160px] sm:z-30' : `border-l ${p.IsCurrent ? 'border-accent' : 'border-line'}`} text-right shadow-[inset_0_-1px_0_var(--c-line)]`}
              >
                {head(p.Code === 'avg' ? 'avgB' : `b${p.Code}`)}
              </th>,
              <th
                key={`${p.Code}a`}
                className={`${sTH} ${sHEAD} ${nRow2} text-right shadow-[inset_0_-1px_0_var(--c-line)] ${p.Code === 'avg' ? 'sm:left-[264px] sm:z-30 sm:shadow-[inset_-1px_-1px_0_var(--c-line-strong)]' : ''}`}
              >
                {p.Kind === 'future' ? '' : head(p.Code === 'avg' ? 'avgA' : `a${p.Code}`)}
              </th>,
            ])}
          </tr>
        </thead>
        <tbody className="divide-y divide-line bg-sunken">
          {aSUM.filter(([sKey]) => sKey !== 'Adjust' || aP.some((p) => p.Sum.Adjust?.Budget != null)).map(([sKey, sLabel, sNote]) => (
            <tr key={sKey}>
              <td className={`${sCAT} bg-sunken px-2 py-1.5 text-xs font-semibold text-muted`}>
                <InfoTip sTitle={sLabel} aLines={sNote.split('. ').map((x) => x.replace(/\.$/, '') + '.')}>
                  {sLabel}
                </InfoTip>
              </td>
              {bAvg && <Pair b={S[sKey]?.Budget} a={S[sKey]?.Actual} bAvg sBg="bg-sunken" vTipB={vAvgTip} vTipA={vAvgTip} />}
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
                    vTipB={sumTip(sKey, p, 'b')}
                    vTipA={sumTip(sKey, p, 'a')}
                    sExtra={
                      sKey === 'Everyday' && p.CapUsedPct !== null ? (
                        <span className="ml-1 text-xs font-normal text-faint">({p.CapUsedPct}%)</span>
                      ) : null
                    }
                  />
                )
              })}
            </tr>
          ))}
        </tbody>
        <tbody className="divide-y divide-line border-t-2 border-line">
          {aCatRows.map((r) => (
            <tr key={r.CategoryId}>
              <td className={`${sCAT} px-2 py-1.5 font-medium text-body`}>
                <InfoTip
                  sTitle={`${r.Name} · ${r.Fixed ? t('fixedNotCutByFitTo') : t('flexible')}`}
                  aLines={[
                    r.AvgActual != null && t('averageSpent3FinishedPeriodsV1', { v1: formatRp(r.AvgActual) }),
                    r.AvgBudget != null && t('averageLimitV1', { v1: formatRp(r.AvgBudget) }),
                    r.Suggest != null && t('suggestedLimitV1Suggestfrom', { v1: formatRp(r.Suggest), suggestFrom: r.SuggestFrom }),
                    r.Flag === 'tight' && t('spentMoreThanTheLimit2'),
                    r.Flag === 'loose' && t('spentUnder60OfTheLimit'),
                    t('futurePeriodsTheLimitIsCarried'),
                  ]}
                >
                  {r.Name}
                </InfoTip>
                {r.Flag === 'tight' && <span className="ml-1 text-[10px] font-semibold text-danger">{t('tooTight')}</span>}
                {r.Flag === 'loose' && <span className="ml-1 text-[10px] font-semibold text-link">{t('tooLoose')}</span>}
              </td>
              {bAvg && <Pair b={r.AvgBudget} a={r.AvgActual} bAvg vTipB={vAvgTip} vTipA={vAvgTip} />}
              {r.Cells.map((c, i) => (
                <Pair
                  key={aP[i].Code}
                  b={c.Budget}
                  a={c.Actual}
                  bOver={c.Over}
                  bFuture={aP[i].Kind === 'future'}
                  bCur={aP[i].IsCurrent}
                  vTipB={catTip(r, aP[i], 'b')}
                  vTipA={catTip(r, aP[i], 'a')}
                />
              ))}
            </tr>
          ))}
          {aCatRows.length === 0 && (
            <tr>
              <td colSpan={99} className="px-2 py-3 text-xs text-muted">{t('noMatch')}</td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
    </>
  )
}

// Satu catatan saja untuk seluruh tabel
function Note({ vData }) {
  const p = vData.Periods.find((x) => x.Start) || vData.Periods[0]
  if (!p) return null
  const bCarried = vData.Periods.some((x) => !x.PlanSaved)
  return (
    <ExNote className="mt-2 text-xs text-muted">
      {p.Start ? `${shortCode(p.Code)} = ${fmtDay(p.Start)} – ${fmtDay(p.End)} · ` : ''}
      <span className="text-danger">{t('red')}</span> {t('overBudget')} <b>{t('plan2')}</b> {t('futurePeriodBudgetOnly')} ·{' '}
      {(vData.AvgPeriods?.length || 0) >= 2
        ? t('avgNoteV1', { n: vData.AvgPeriods.length, v1: [...vData.AvgPeriods].reverse().map(shortCode).join(', ') })
        : t('avgNoteHidden')}{' '}
      · {t('tapNumberForFormula')}
      {bCarried && (
        <>
          {' '}
          · <span className="text-warning">*</span> {t('planCarriedOver')}
        </>
      )}
    </ExNote>
  )
}

// Kapan semua goal / dana darurat tercapai (bagian Anda), dari proyeksi target tabungan
// Kapan semua goal / dana darurat tercapai (bagian Anda), dari proyeksi target tabungan.
// Data (saldo, target, bulan tercapai) selalu tampil; asumsi & cara hitung di balik ikon ⓘ.
// Target tabungan 0 = tidak bisa diperkirakan → tampil sebagai peringatan (kuning), bukan kalimat rumus.
function GoalLine({ g }) {
  if (!g) return <p className="mt-1 text-xs text-muted">{t('noActiveSavingsGoalsYetCreate')}</p>
  const reach = (sCode, bIn) =>
    !sCode ? (
      <span className="font-semibold text-warning">{t('reachUnknownTarget0')}</span>
    ) : sCode === 'OVER30' ? (
      <b>{t('moreThan30YearsAtCurrentRate')}</b>
    ) : (
      <>
        {t('reachedAround')} <b>{`${bIn ? '' : t('aroundWord') + ' '}${shortCode(sCode)}`}</b>
      </>
    )
  return (
    <p className="mt-1 text-xs text-muted">
      {t('goalsYourPart')}
      <InfoIcon
        sTitle={t('reachTipTitle')}
        aLines={[t('reachTip1'), t('reachTip2'), g.Need25y != null && t('need25yV1', { v1: formatRp(g.Need25y) })]}
      />{' '}
      {formatRp(g.Balance)} {t('of')} {formatRp(g.Target)} · {reach(g.ReachBy, g.ReachInView)}
      {g.EfTarget != null && (
        <>
          {' '}
          {t('emergencyFund')} {formatRp(g.EfBalance)} {t('of')} {formatRp(g.EfTarget)} · {reach(g.EfReachBy, g.EfReachInView)}
        </>
      )}
      <ExNote bIcon className="text-faint">
        {t('ifEverySavingsTargetIsDeposited')}
        {g.Need25y != null && ` · ${t('need25yV1', { v1: formatRp(g.Need25y) })}`}
      </ExNote>
    </p>
  )
}

function Body({ sOwner }) {
  const [vRange, setRange] = useSticky('bud.bvaRange', { sFrom: '', sTo: '' })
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
          <span className="text-muted">{t('from')}</span>
          <select value={sFrom} onChange={(e) => pick('sFrom', e.target.value)} className={sSELECT} aria-label={t('fromPeriod')}>
            {aOpt.map((o) => (
              <option key={o.Code} value={o.Code}>
                {shortCode(o.Code)}
              </option>
            ))}
          </select>
          <span className="text-muted">{t('to')}</span>
          <select value={sTo} onChange={(e) => pick('sTo', e.target.value)} className={sSELECT} aria-label={t('toPeriod')}>
            {aOpt.map((o) => (
              <option key={o.Code} value={o.Code}>
                {shortCode(o.Code)}
              </option>
            ))}
          </select>
          {vRange.sFrom && (
            <button type="button" onClick={() => setRange({ sFrom: '', sTo: '' })} className="text-link hover:underline">
              {t('resetNow11')}
            </button>
          )}
        </div>
      )}
      {sError && <p className="mt-3 text-sm text-danger">{sError}</p>}
      {!vData && !sError && <p className="mt-3 text-sm text-muted">{t('loading')}</p>}
      {vData && (
        <>
          <Note vData={vData} />
          <GoalLine g={vData.Goals} />
          <Report vData={vData} sOwner={sOwner} />
        </>
      )}
    </>
  )
}

export default function BudgetVsActual({ sOwner }) {
  // Isi baru dimuat saat kartu dibuka (Collapsible tidak merender isi selama tertutup)
  return (
    <Collapsible sTitle={t('budgetVsActual')} sSub={t('pastThisPeriodAndTheNext')} className="text-sm">
      <Body sOwner={sOwner} />
    </Collapsible>
  )
}
