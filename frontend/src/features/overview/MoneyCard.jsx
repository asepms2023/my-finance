// Uang kita: Total Kita, per orang, Net, rincian uang bebas, dana darurat
import { Calc, InfoIcon } from '../../shared/Explain.jsx'
import { Link } from 'react-router-dom'
import { rp } from './chartFormat.js'
import InfoTip from '../../shared/InfoTip.jsx'
import { initials } from '../../shared/initials.js'
import { sLOCALE, t } from '../../i18n/index.js'

function Line({ sLabel, nValue, sSign = '', bTotal }) {
  return (
    <p className={`flex gap-3 py-1 ${bTotal ? 'mt-1 border-t border-line pt-2 font-semibold text-heading' : 'text-muted'}`}>
      <span className="flex-1">{sLabel}</span>
      <span className="whitespace-nowrap">
        {sSign}
        {rp(nValue)}
      </span>
    </p>
  )
}

// Perubahan total uang: M-1 = tanggal yang sama bulan lalu (angka utama); D-1 & D-7 info kecil.
// Arahkan kursor (laptop) / ketuk (HP) untuk melihat tanggal pembanding.
const fmtShort = (sIso) => new Date(`${sIso}T00:00:00`).toLocaleDateString(sLOCALE, { day: '2-digit', month: 'short' })

function Delta({ v, sLabel, bPct, sHelp }) {
  const n = Number(v.Amount)
  const sCls = n > 0 ? 'text-success' : n < 0 ? 'text-danger' : 'text-muted'
  return (
    <span className={sCls}>
      {n > 0 ? '▲' : n < 0 ? '▼' : '='} {rp(Math.abs(n))}
      {bPct && v.Pct != null && ` (${Number(v.Pct) > 0 ? '+' : ''}${v.Pct}%)`} {t('vs')}{' '}
      <InfoTip sTitle={t('labelComparedWithV2', { label: sLabel, v2: fmtShort(v.Date) })} aLines={[sHelp || t('changeOfYourTotalMoneySince', { v1: fmtShort(v.Date) })]}>
        {sLabel}
      </InfoTip>
    </span>
  )
}

function ChangeLines({ c }) {
  if (!c) return null
  const aShort = [c.D1 && [c.D1, 'D-1'], c.D7 && [c.D7, 'D-7']].filter(Boolean)
  return (
    <div className="mt-0.5 space-y-0.5 text-xs">
      {c.Prev ? (
        <p>
          <PrevDelta v={c.Prev} bPct sHelp={t('totalVsPrevHelp', { label: c.Prev.Label, v1: fmtShort(c.Prev.Date) })} />
        </p>
      ) : (
        <p className="text-faint">{t('prevShowsAfterFirstClosing')}</p>
      )}
      {aShort.length > 0 && (
        <p className="flex flex-wrap gap-x-2 opacity-80">
          {aShort.map(([v, s]) => (
            <Delta key={s} v={v} sLabel={s} />
          ))}
        </p>
      )}
    </div>
  )
}

// Dibanding akhir periode lalu (ringkasan Period Closing)
function PrevDelta({ v, bPct, sHelp }) {
  return <Delta v={v} sLabel={t('endOfLabel', { label: v.Label })} bPct={bPct} sHelp={sHelp} />
}

// Kekayaan bersih per orang + total, masing-masing dengan perubahan sejak akhir periode lalu
function NetRow({ sName, nNet, v, bTotal }) {
  return (
    <div className={`flex flex-wrap items-baseline justify-between gap-x-2 ${bTotal ? 'mt-1 border-t border-line pt-1 font-semibold text-heading' : 'text-body'}`}>
      <span className="text-xs text-muted">{sName}</span>
      <span className="text-sm">{rp(nNet)}</span>
      {v && (
        <span className="w-full text-right text-[11px]">
          <PrevDelta v={v} sHelp={t('netChangeHelpV1', { v1: fmtShort(v.Date) })} />
        </span>
      )}
    </div>
  )
}

// dana darurat (milik saya / berdua) – target N bulan pengeluaran wajib
function EmergencyBox({ sTitle, v, sBar = 'bg-accent' }) {
  if (!v) return null
  if (v.Status === 'NO_DATA') return <p className="rounded-xl bg-sunken p-3 text-xs text-muted">{sTitle}{t('needs1CompletePeriodOfData')}</p>
  const nMonths = v.Months != null ? Number(v.Months) : null
  const nGoal = v.TargetMonths || 6
  // belum ada goal bertanda Dana darurat: tampilkan saran target saja, bukan progres 0%
  if (v.HasGoal === false)
    return (
      <div className="rounded-xl border border-dashed border-line-strong p-3 text-xs text-muted">
        <p className="font-semibold text-body">{sTitle}</p>
        <p className="mt-1">
          {t('noEmergencyGoalYet')} {t('suggestedTargetV1', { v1: rp(v.Target) })}{' '}
          {v.Monthly != null && t('targetMonthsTimesV1', { n: nGoal, v1: rp(v.Monthly) })}
        </p>
        <p className="mt-1 text-faint">{t('emergencyHowTo')}</p>
        <Link to="/savings" className="link mt-1 inline-block">
          {t('createInSavingsGoals')}
        </Link>
      </div>
    )
  const bOk = v.Status === 'OK'
  const sMonths = nMonths != null ? nMonths.toLocaleString('id-ID', { maximumFractionDigits: 1 }) : '–'
  return (
    <div>
      <p className="flex flex-wrap justify-between gap-x-3 text-xs text-muted">
        <span className="font-semibold text-body">{sTitle}</span>
        <span>
          <b className="text-ink">{rp(v.Balance)}</b> / {rp(v.Target)} ·{' '}
          <span className={bOk ? 'text-success' : 'text-warning'}>
            {sMonths} {t('of')} {nGoal} {t('mo')}
          </span>
        </span>
      </p>
      <div className="bar-track mt-2">
        <div className={`h-full rounded-full ${bOk ? 'bg-success' : sBar}`} style={{ width: `${Math.min(100, ((nMonths ?? 0) / nGoal) * 100)}%` }} />
      </div>
      <p className="mt-1 text-xs text-faint">
        {v.Gap > 0 && t('shortV1', { v1: rp(v.Gap) })}
        {v.Monthly != null && t('n1MonthV1SpendingInstallments', { v1: rp(v.Monthly) })}
        <Link to="/savings" className="link">
          {t('savingsGoals')}
        </Link>
      </p>
    </div>
  )
}

export default function MoneyCard({ m, vEF, vEFKita }) {
  return (
    <section className="card card-pad">
      <p className="eyebrow-acc border-b border-line pb-2">
        {t('ourMoney')} <span className="font-normal tracking-normal normal-case">{t('todayVsAMonthAgo')}</span>
      </p>
      <div className="mt-3 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="tile col-span-2 lg:col-span-1">
          <p className="text-xs text-muted">{t('totalKita')}</p>
          <p className="mt-1 text-2xl font-bold tracking-tight text-ink">{rp(m.TotalKita)}</p>
          <ChangeLines c={m.Change} />
        </div>
        {m.People.map((p, i) => (
          // HP sangat kecil (< 360px): satu kartu per baris supaya angka perubahan tidak terjepit
          <div key={p.Name} className="tile col-span-2 min-[360px]:col-span-1">
            <p className="flex items-center gap-2 text-xs text-muted">
              <span className={`avatar h-5 w-5 text-[9px] ${i ? 'bg-pink-600' : 'bg-brand-blue'}`}>{initials(p.Name)}</span>
              {p.Name}
            </p>
            <p className="mt-1 text-base font-bold tracking-tight whitespace-nowrap text-ink sm:text-lg">{rp(p.Total)}</p>
            {p.Change && (
              <p className="text-xs">
                <PrevDelta v={p.Change} sHelp={t('personVsPrevHelp', { label: p.Change.Label, v1: fmtShort(p.Change.Date) })} />
              </p>
            )}
          </div>
        ))}
        <div className="tile col-span-2 lg:col-span-1">
          <p className="text-xs text-muted">
            <InfoTip sTitle={t('netKita')} aLines={[t('netWorthHelp1'), t('netWorthHelp2'), m.DebtKita != null && t('netWorthHelp3', { v1: rp(m.DebtKita) })]}>
              {t('netKita')}
            </InfoTip>
          </p>
          <div className="mt-1 space-y-1">
            {m.People.map((p) => (
              <NetRow key={p.Name} sName={p.Name} nNet={p.Net} v={p.NetChange} />
            ))}
            <NetRow sName={t('total')} nNet={m.NetKita} v={m.NetChange} bTotal />
          </div>
          <p className="text-xs text-muted">{t('afterInstallmentsCardBills')}</p>
        </div>
      </div>

      {m.Surplus && (
        <div className="mt-3 flex flex-wrap items-baseline gap-x-3 gap-y-1 rounded-xl bg-sunken px-3 py-2 text-sm">
          <span className="text-muted">{t('surplusThisPeriod')}</span>
          <b className={Number(m.Surplus.Amount) < 0 ? 'text-danger' : 'text-success'}>
            {Number(m.Surplus.Amount) > 0 ? '+' : ''}
            {rp(m.Surplus.Amount)}
          </b>
          <InfoIcon sTitle={t('surplusThisPeriod')}>
            <Calc
              aRows={[
                { sLabel: t('income2'), nValue: m.Surplus.Income, sTo: '/transactions' },
                { sSign: '−', sLabel: t('calcRoutineSpent'), nValue: m.Surplus.Spending, sTo: '/transactions' },
                { sSign: '−', sLabel: t('calcDebtPaid'), nValue: m.Surplus.Installments, sTo: '/installments' },
              ]}
              vTotal={{ sLabel: t('surplusThisPeriod'), nValue: m.Surplus.Amount, bWarn: Number(m.Surplus.Amount) < 0 }}
              sMeaning={t('surplusHelp')}
            />
          </InfoIcon>
        </div>
      )}

      <div className="mt-5 grid gap-6 text-sm lg:grid-cols-2">
        <div>
          <p className="mb-1 text-xs font-semibold text-body">{t('myFreeCash')}</p>
          <Line sLabel={t('myWallets')} nValue={m.Mine.Wallets} />
          <Line sLabel={t('keptForSavingsGoals2')} nValue={m.Mine.Goals} sSign="− " />
          {Number(m.Mine.SavingsUntagged) > 0 && (
            <Line sLabel={t('inSavingsWalletsUntagged')} nValue={m.Mine.SavingsUntagged} sSign="− " />
          )}
          <Line sLabel={t('installmentBillsDueThisPeriod2')} nValue={m.Mine.Bills} sSign="− " />
          {m.Mine.CardDebt > 0 && <Line sLabel={t('creditCardBills2')} nValue={m.Mine.CardDebt} sSign="− " />}
          <Line sLabel={t('freeCash')} nValue={m.Mine.FreeCash} bTotal />
        </div>
        <div className="space-y-4">
          <EmergencyBox sTitle={t('myEmergencyFund')} v={vEF} />
          {vEFKita && <EmergencyBox sTitle={t('ourEmergencyFund')} v={vEFKita} sBar="bg-brand-blue" />}
        </div>
      </div>
    </section>
  )
}
