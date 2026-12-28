// =========================
// BUDGET VS ACTUAL MULTI-PERIODE (laporan hanya-baca, /api/budgets/history)
// Kolom = periode From–To: periode lalu (Budget | Actual), periode berjalan, dan proyeksi ke depan (Budget saja).
// Default: periode berjalan + 3 ke depan. From bisa mundur s.d. go-live untuk melihat Actual sebelumnya.
// Baris atas = ringkasan (Income, Partner, Installments, Savings, Everyday spending), lalu per kategori.
// Kolom Average (periode yang sudah selesai) ditaruh tepat setelah nama baris agar selalu terlihat.
// Actual merah = melewati budget. Judul kolom & nama baris menempel saat tabel di-scroll.
// =========================
import { useEffect, useState } from 'react'
import { apiFetch } from '../../shared/api.service.js'
import { Collapsible } from '../../shared/Collapsible.jsx'
import { formatRp } from '../../shared/money.js'
import { sLOCALE, t } from '../../i18n/index.js'
import { useSticky } from '../../shared/sticky.js'
import { InfoIcon, Note as ExNote } from '../../shared/Explain.jsx'
import { Report, shortCode } from './BudgetReport.jsx'

const sSELECT = 'input input-xs'

const fmtDay = (sIso) => new Date(`${sIso}T00:00:00`).toLocaleDateString(sLOCALE, { day: 'numeric', month: 'short' })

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
