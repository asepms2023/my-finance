// =========================
// MYFFAFIN001 - OVERVIEW
// Hari ini (aman belanja + cincin laju, tambah cepat) · Aktivitas terakhir · Perlu diurus · Uang kita · Analisa (grafik, dimuat terpisah)
// =========================
import { Calc, InfoIcon } from '../../shared/Explain.jsx'
import Sheet from '../../shared/Sheet.jsx'
import { Suspense, lazy, useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { apiFetch } from '../../shared/api.service.js'
import { fetchFresh, peek } from '../../shared/swr.js'
import { Notice } from '../../shared/AuthCard.jsx'
import { fmtDate } from '../../shared/dates.js'
import { sDATA_CHANGED, useReloadOnLang } from '../../shared/events.js'
import Icon from '../../shared/Icon.jsx'
import TransactionForm from '../transactions/TransactionForm.jsx'
import { rp } from './chartFormat.js'
import ClosingBanner from './ClosingBanner.jsx'
import MoneyCard from './MoneyCard.jsx'
import { t as tr, pl } from '../../i18n/index.js'

const AnalysisSection = lazy(() => import('./AnalysisSection.jsx')) // grafik (Recharts) dimuat belakangan

function Section({ sTitle, aside, children, className = '' }) {
  return (
    <section className={`card card-pad ${className}`}>
      {(sTitle || aside) && (
        <div className="mb-3 flex items-center gap-3 border-b border-line pb-2">
          <p className="eyebrow-acc flex-1">{sTitle}</p>
          {aside}
        </div>
      )}
      {children}
    </section>
  )
}

// Cincin: luar = sisa hari periode, dalam = % batas belanja terpakai
function PaceRing({ t }) {
  const nDaysPct = Math.max(0, Math.min(100, 100 - (t.TimePct ?? 0)))
  const nSpent = Math.max(0, Math.min(100, t.SpentPct ?? 0))
  const C1 = 2 * Math.PI * 72
  const C2 = 2 * Math.PI * 52
  const bOver = t.OverBy > 0
  // Belanja tidak pernah rata per hari: peringatan baru muncul bila terpakai > waktu + 10 poin.
  // Di antara waktu dan +10 poin hanya keterangan netral (bukan peringatan).
  const nTime = t.TimePct ?? 0
  const bFast = !bOver && nSpent > nTime + 10
  const bAbove = !bOver && !bFast && nSpent > nTime
  const [sPill, sTone] = bOver
    ? [tr('overTheCap'), 'bg-danger-soft text-danger']
    : bFast
      ? [tr('spendingFast'), 'bg-warning-soft text-warning']
      : bAbove
        ? [tr('slightlyAbovePace'), 'bg-sunken text-muted']
        : [tr('onTrack'), 'bg-success-soft text-success']
  return (
    <div className="relative mx-auto h-40 w-40 shrink-0 sm:mx-0 sm:ml-auto sm:h-44 sm:w-44" title={tr('daysleftDaysLeftV2OfThe', { daysLeft: t.DaysLeft, v2: Math.round(t.SpentPct ?? 0) })}>
      <svg viewBox="0 0 170 170" className="h-full w-full -rotate-90" aria-hidden="true">
        <circle cx="85" cy="85" r="72" fill="none" stroke="var(--c-sunken)" strokeWidth="14" />
        <circle cx="85" cy="85" r="72" fill="none" stroke="var(--c-accent)" strokeWidth="14" strokeLinecap="round" strokeDasharray={C1} strokeDashoffset={C1 * (1 - nDaysPct / 100)} />
        <circle cx="85" cy="85" r="52" fill="none" stroke="var(--c-sunken)" strokeWidth="8" />
        <circle
          cx="85"
          cy="85"
          r="52"
          fill="none"
          stroke={bOver ? 'var(--c-danger)' : 'var(--c-brand-amber)'}
          strokeWidth="8"
          strokeLinecap="round"
          strokeDasharray={C2}
          strokeDashoffset={C2 * (1 - nSpent / 100)}
        />
      </svg>
      <div className="absolute inset-0 grid place-items-center text-center">
        <div>
          <b className="block text-3xl leading-none font-bold text-ink">{t.DaysLeft}</b>
          <span className="text-xs text-muted">{tr('daysLeft')}</span>
          <span className="block text-xs text-muted">{Math.round(t.SpentPct ?? 0)}{tr('spent')}</span>
          <span className={`pill mt-1.5 ${sTone}`}>{sPill}</span>
        </div>
      </div>
    </div>
  )
}

function Stat({ sLabel, sValue, sTone = 'text-ink', tip }) {
  return (
    <div className="min-w-0">
      <span className="flex min-w-0 items-center text-xs text-muted">
        <span className="truncate">{sLabel}</span>
        {tip}
      </span>
      <b className={`block truncate text-sm font-semibold sm:text-base ${sTone}`}>{sValue}</b>
    </div>
  )
}

function Today({ t, vOptions, onAdded }) {
  const [sAdd, setAdd] = useState('') // '' | 'EXPENSE'
  const bOver = t.OverBy > 0
  return (
    <Section className="lg:col-span-7">
      <div className="flex flex-col gap-6 sm:flex-row sm:items-center">
        <div className="min-w-0 flex-1">
          <p className="eyebrow">
            {tr('todaySafeToSpend')}
            <InfoIcon sTitle={tr('todaySafeToSpend')}>
              <Calc
                sMeaning={tr('calcMeanDaily')}
                aRows={[
                  { sLabel: tr('expenseCap'), nValue: t.Cap },
                  { sSign: '−', sLabel: tr('spentSoFar'), nValue: t.Spent },
                ]}
                vTotal={{ sLabel: bOver ? tr('overTheCapBy') : tr('calcRemainLeft'), nValue: t.Remain, bWarn: bOver }}
              />
              {t.DaysLeft > 0 && Number(t.Remain) > 0 && <p className="mt-2 text-xs text-muted">{tr('calcDailySafe', { v1: rp(t.Remain), n: t.DaysLeft, v2: rp(t.DailySafe) })}</p>}
            </InfoIcon>
          </p>
          <p className={`mt-2 text-4xl font-bold tracking-tight sm:text-5xl ${bOver ? 'text-danger' : 'text-ink'}`}>{rp(t.DailySafe)}</p>
          <p className="mt-1 text-sm text-muted">
            {bOver ? (
              <>
                {tr('overTheCapBy')} <b className="text-danger">{rp(t.OverBy)}</b>
              </>
            ) : (
              <>
                <b className="text-ink">{rp(t.Remain)}</b> {tr('leftOf')} {rp(t.Cap)}
              </>
            )}{' '}
            · {t.DaysLeft} {tr('daysToGo')}
          </p>
          {vOptions?.Wallets?.length > 0 && (
            <div className="mt-5">
              {/* satu tombol: jenis (Expense / Income) dipilih di dalam form, default Expense */}
              <button type="button" onClick={() => setAdd(sAdd ? '' : 'EXPENSE')} className="btn btn-primary">
                <Icon sName="plus" className="h-4 w-4" />
                {tr('add')}
              </button>
            </div>
          )}
          <div className="mt-5 grid grid-cols-3 gap-3 border-t border-dashed border-line pt-4">
            <Stat
                sLabel={tr('expenseCap')}
                sValue={rp(t.Cap)}
                tip={
                  t.CapParts && (
                    <InfoIcon sTitle={tr('expenseCap')}>
                      <Calc
                        sMeaning={tr('calcMeanCap')}
                        sNote={tr('capLumpyNote')}
                        aRows={[
                          {
                            sLabel: Number(t.CapParts.ActualIncome) > Number(t.CapParts.Planned) ? tr('calcIncomeActual') : tr('calcIncomePlan'),
                            nValue: t.CapParts.Income,
                            sTo: '/budgets',
                          },
                          Number(t.CapParts.Partner) !== 0 && { sSign: Number(t.CapParts.Partner) < 0 ? '−' : '+', sLabel: tr('transfersWithPartnerReceivedSent'), nValue: Math.abs(Number(t.CapParts.Partner)), sTo: '/transfers' },
                          Number(t.CapParts.Debt) > 0 && { sSign: '−', sLabel: tr('calcDebtThisPeriod'), nValue: t.CapParts.Debt, sTo: '/installments' },
                          Number(t.CapParts.Save) > 0 && { sSign: '−', sLabel: tr('savingsTarget2'), nValue: t.CapParts.Save, sTo: '/budgets' },
                          Number(t.CapParts.Penalty) > 0 && { sSign: '−', sLabel: tr('overspentLastPeriod'), nValue: t.CapParts.Penalty, bWarn: true },
                          Number(t.CapParts.Carry) > 0 && { sSign: '+', sLabel: tr('leftoverAddedFromLastPeriod'), nValue: t.CapParts.Carry },
                        ]}
                        vTotal={{ sLabel: tr('expenseCap'), nValue: t.Cap }}
                        aFrom={[{ sLabel: 'Budgets › ' + tr('howTheExpenseCapIsCalculated'), sTo: '/budgets' }]}
                        aUsed={[{ sLabel: tr('todaySafeToSpend') }, { sLabel: tr('calcCategoryBudgets'), sTo: '/budgets' }]}
                      />
                    </InfoIcon>
                  )
                }
            />
            <Stat
                sLabel={tr('spentSoFar')}
                sValue={rp(t.Spent)}
                tip={
                  t.SpentParts && (
                    <InfoIcon sTitle={tr('spentSoFar')}>
                      <Calc
                        aRows={[
                          { sLabel: tr('calcRoutineSpent'), nValue: t.SpentParts.Routine, sTo: '/transactions' },
                          Number(t.SpentParts.GoalOver) > 0 && { sSign: '+', sLabel: tr('calcGoalOver'), nValue: t.SpentParts.GoalOver, sTo: '/savings' },
                        ]}
                        vTotal={{ sLabel: tr('spentSoFar'), nValue: t.Spent }}
                        sMeaning={tr('calcSpentNote')}
                        aFrom={[{ sLabel: 'Income & Expense', sTo: '/transactions' }]}
                      />
                    </InfoIcon>
                  )
                }
            />
            <Stat
                sLabel={tr('dayDayOfDays', { day: t.Day, days: t.Days })}
                sValue={tr('v1OfPeriod', { v1: Math.round(t.TimePct) })}
                tip={<InfoIcon sTitle={tr('calcDayTitle')} aLines={[tr('calcDayTip', { day: t.Day, days: t.Days, pct: Math.round(t.TimePct), spent: t.SpentPct != null ? Math.round(t.SpentPct) : '–' })]} bAlsoFull />}
            />
          </div>
        </div>
        {t.SpentPct != null && <PaceRing t={t} />}
      </div>
      {!t.PlanSaved && (
        <p className="mt-4 rounded-lg bg-warning-soft px-3 py-2 text-xs text-warning">
          {tr('thisPeriodSPlanIsNot2')}{' '}
          <Link to="/budgets" className="font-semibold underline">
            {tr('budgets')}
          </Link>
        </p>
      )}
      {t.IncomeShort && (
        <p className="mt-2 rounded-lg bg-warning-soft px-3 py-2 text-xs text-warning">
          {tr('incomeReceived')} {rp(t.IncomeShort.Received)} {tr('is')} {rp(t.IncomeShort.Short)} {tr('belowYourPlan')}{rp(t.IncomeShort.Expected)}{tr('theSpendingLimitStillUsesThe2')}{' '}
          <Link to="/budgets" className="font-semibold underline">
            {tr('updateExpectedIncome')}
          </Link>
          .
        </p>
      )}
      {sAdd && (
        <Sheet sTitle={tr('sheetAddTxn')} onClose={() => setAdd('')} sWidth="sm:max-w-xl" bStatic>
          <TransactionForm key={sAdd} vOptions={vOptions} sDefaultType={sAdd} onSaved={() => (setAdd(''), onAdded())} onSavedAnother={onAdded} onCancel={() => setAdd('')} />
        </Sheet>
      )}
    </Section>
  )
}

function Recent({ aRecent }) {
  return (
    <Section
      sTitle={tr('recentActivity')}
      className="lg:col-span-5"
      aside={
        <Link to="/transactions" className="link text-sm">
          {tr('viewAll')}
        </Link>
      }
    >
      {aRecent.length === 0 && <p className="text-sm text-muted">{tr('noTransactionsYet')}</p>}
      <ul className="divide-y divide-line">
        {aRecent.map((v) => {
          const bIn = v.Type === 'INCOME'
          return (
            <li key={v.TransId} className="flex items-center gap-3 py-2.5">
              {/* masuk = panah hijau, keluar (termasuk cicilan) = panah merah */}
              <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl ${bIn ? 'bg-success-soft text-success' : 'bg-danger-soft text-danger'}`}>
                <Icon sName={bIn ? 'arrow-down' : 'arrow-up'} className="h-4 w-4" />
              </span>
              <span className="min-w-0 flex-1">
                <b className="block truncate text-sm font-semibold text-ink">{v.Category || '-'}</b>
                <span className="block truncate text-xs text-muted">
                  {v.Wallet || tr('noWallet')} · {fmtDate(v.Date)}
                </span>
              </span>
              <span className={`text-sm font-semibold whitespace-nowrap ${bIn ? 'text-success' : 'text-danger'}`}>
                {bIn ? '+' : '−'}
                {rp(v.Amount)}
              </span>
            </li>
          )
        })}
      </ul>
    </Section>
  )
}

function Attention({ a }) {
  const nConfirm = a.Recurring + a.SplitInbox + a.BillsToConfirm
  const bSplit = a.Split.Direction !== 'SETTLED'
  if (!a.Bills.length && !nConfirm && !bSplit) return null
  const sBox = 'rounded-xl bg-panel/70 p-3 text-sm'
  return (
    <section className="rounded-2xl border border-warning/40 bg-warning-soft p-4">
      <p className="mb-2 flex items-center gap-2 text-sm font-semibold text-warning">
        <Icon sName="alert" />
        {tr('needsAttention')}
      </p>
      <div className="grid gap-2 sm:grid-cols-3">
        {a.Bills.length > 0 && (
          <div className={sBox}>
            <p className="font-semibold text-ink">
              {a.Bills.length} {tr('bill')}{pl(a.Bills.length)} {tr('due7Days')}
            </p>
            <ul className="mt-1 space-y-0.5 text-xs text-muted">
              {a.Bills.slice(0, 4).map((b) => (
                <li key={b.ScheduleId} className={b.Overdue ? 'text-danger' : ''}>
                  {b.Provider} {b.Seq}/{b.Tenor} · {fmtDate(b.Due)} · {rp(b.Amount)}
                  {!b.Mine && tr('ownerViewOnly', { owner: b.Owner })}
                  {b.Overdue && tr('overdue3')}
                </li>
              ))}
            </ul>
            <Link to={`/installments?period=${a.Bills[0].Period}&focus=sched-${a.Bills[0].ScheduleId}`} className="link text-xs">
              {tr('openBills')}
            </Link>
          </div>
        )}
        {nConfirm > 0 && (
          <div className={sBox}>
            <p className="font-semibold text-ink">{nConfirm} {tr('toConfirm2')}</p>
            <p className="text-xs text-muted">
              {[a.Recurring && tr('recurringRecurring', { recurring: a.Recurring }), a.SplitInbox && tr('splitinboxSplitBill', { splitInbox: a.SplitInbox }), a.BillsToConfirm && tr('billstoconfirmBillAmount', { billsToConfirm: a.BillsToConfirm })]
                .filter(Boolean)
                .join(' · ')}
            </p>
            <Link to={a.BillsToConfirm && !a.Recurring && !a.SplitInbox ? '/installments' : '/transactions'} className="link text-xs">
              {tr('review2')}
            </Link>
          </div>
        )}
        {bSplit && (
          <div className={sBox}>
            <p className="font-semibold text-ink">{a.Split.Text}</p>
            <p className="text-xs text-muted">{tr('fromSplitBills')}</p>
            <Link to={a.Split.Direction === 'I_OWE' ? '/transfers?settle=1' : '/transactions?splits=1'} className="link text-xs">
              {a.Split.Direction === 'I_OWE' ? tr('settleUp') : tr('remind')}
            </Link>
          </div>
        )}
      </div>
    </section>
  )
}

export default function OverviewPage() {
  // data terakhir (di memori tab ini) langsung tampil saat kembali ke Overview, lalu diperbarui di belakang
  const [vData, setData] = useState(() => peek('/overview'))
  const [aAlerts, setAlerts] = useState(() => peek('/overview/goal-alerts')?.GoalAlerts ?? [])
  const [vOptions, setOptions] = useState(null)
  const [sError, setError] = useState('')
  const [nVer, setVer] = useState(0)

  // ringkasan utama, peringatan Setoran & pilihan form dimuat bersamaan (server menghitungnya paralel);
  // ringkasan tampil begitu datang, peringatan menyusul tanpa saling menunggu
  const load = useCallback(() => {
    fetchFresh(
      '/overview',
      (d) => {
        setData(d)
        setError('')
      },
      (e) => setError(e.message),
    )
    fetchFresh('/overview/goal-alerts', (a) => setAlerts(a.GoalAlerts))
    apiFetch('/transactions/options').then(setOptions).catch(() => {})
  }, [])
  useEffect(load, [load])
  useReloadOnLang(load)
  // data berubah dari tombol ⊕ (HP) -> muat ulang
  useEffect(() => {
    const fn = () => (load(), setVer((n) => n + 1))
    window.addEventListener(sDATA_CHANGED, fn)
    return () => window.removeEventListener(sDATA_CHANGED, fn)
  }, [load])

  if (sError) return <Notice>{sError}</Notice>
  if (!vData) return <p className="text-sm text-muted">{tr('loading')}</p>
  if (!vData.GoLive)
    return (
      <Notice sType="warn">
        {tr('welcomeToMyfinaaStartWith')} <Link to="/settings" className="underline">{tr('usersSettingsInitialSetup')}</Link>.
      </Notice>
    )

  const refresh = () => (load(), setVer((n) => n + 1))
  return (
    <div className="page page-wide">
      <div className="grid gap-5 lg:grid-cols-12">
        <Today t={vData.Today} vOptions={vOptions} onAdded={refresh} />
        <Recent aRecent={vData.Recent} />
      </div>
      <ClosingBanner c={vData.Attention.Closing} onChanged={refresh} />
      {aAlerts.map((g) => (
        <p key={g.GoalId} className="rounded-xl border border-danger/30 bg-danger-soft px-4 py-2.5 text-sm text-danger">
          <b>{g.Goal}:</b>{' '}
          {g.Item
            ? tr(g.Date ? 'stWarnItem' : 'stWarnItemUndated', { item: g.Item, amount: rp(g.Amount), date: g.Date ? fmtDate(g.Date) : g.Label, period: g.Label, funds: rp(g.Funds), short: rp(g.Short) })
            : tr('stWarnPlain', { period: g.Label, short: rp(g.Short) })}{' '}
          <Link to={`/savings/${g.GoalId}?tab=setoran&n=${g.Period}`} className="font-semibold underline">{tr('stOpenTab')}</Link>
        </p>
      ))}
      <Attention a={vData.Attention} />
      <MoneyCard m={vData.Money} vEF={vData.Emergency} vEFKita={vData.EmergencyKita} />
      <Suspense fallback={<Section sTitle={tr('analysis')}><p className="text-sm text-muted">{tr('loadingCharts')}</p></Section>}>
        <AnalysisSection sMe={vData.Me} sPartner={vData.PartnerName} nVersion={nVer} />
      </Suspense>
    </div>
  )
}
