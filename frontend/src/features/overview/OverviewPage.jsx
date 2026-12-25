// =========================
// MYFFAFIN001 - OVERVIEW
// Hari ini (aman belanja + cincin laju, tambah cepat) · Aktivitas terakhir · Perlu diurus · Uang kita · Analisa (grafik, dimuat terpisah)
// =========================
import { Suspense, lazy, useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { apiFetch } from '../../shared/api.service.js'
import { Notice } from '../../shared/AuthCard.jsx'
import { fmtDate } from '../../shared/dates.js'
import { sDATA_CHANGED } from '../../shared/events.js'
import Icon from '../../shared/Icon.jsx'
import TransactionForm from '../transactions/TransactionForm.jsx'
import { rp } from './chartFormat.js'
import ClosingBanner from './ClosingBanner.jsx'
import MoneyCard from './MoneyCard.jsx'

const AnalysisSection = lazy(() => import('./AnalysisSection.jsx')) // grafik (Recharts) dimuat belakangan

function Section({ sTitle, aside, children, className = '' }) {
  return (
    <section className={`card card-pad ${className}`}>
      {(sTitle || aside) && (
        <div className="mb-3 flex items-center gap-3">
          <p className="eyebrow flex-1">{sTitle}</p>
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
  const bFast = !bOver && nSpent > (t.TimePct ?? 0)
  const [sPill, sTone] = bOver ? ['Over the cap', 'bg-danger-soft text-danger'] : bFast ? ['Spending fast', 'bg-warning-soft text-warning'] : ['On track', 'bg-success-soft text-success']
  return (
    <div className="relative mx-auto h-40 w-40 shrink-0 sm:mx-0 sm:ml-auto sm:h-44 sm:w-44" title={`${t.DaysLeft} days left · ${Math.round(t.SpentPct ?? 0)}% of the cap spent`}>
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
          <span className="text-xs text-muted">days left</span>
          <span className="block text-xs text-muted">{Math.round(t.SpentPct ?? 0)}% spent</span>
          <span className={`pill mt-1.5 ${sTone}`}>{sPill}</span>
        </div>
      </div>
    </div>
  )
}

function Stat({ sLabel, sValue, sTone = 'text-ink' }) {
  return (
    <div className="min-w-0">
      <span className="block truncate text-xs text-muted">{sLabel}</span>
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
          <p className="eyebrow">Today · Safe to spend</p>
          <p className={`mt-2 text-4xl font-bold tracking-tight sm:text-5xl ${bOver ? 'text-danger' : 'text-ink'}`}>{rp(t.DailySafe)}</p>
          <p className="mt-1 text-sm text-muted">
            {bOver ? (
              <>
                Over the cap by <b className="text-danger">{rp(t.OverBy)}</b>
              </>
            ) : (
              <>
                <b className="text-ink">{rp(t.Remain)}</b> left of {rp(t.Cap)}
              </>
            )}{' '}
            · {t.DaysLeft} days to go
          </p>
          {vOptions?.Wallets?.length > 0 && (
            <div className="mt-5">
              {/* satu tombol: jenis (Expense / Income) dipilih di dalam form, default Expense */}
              <button type="button" onClick={() => setAdd(sAdd ? '' : 'EXPENSE')} className="btn btn-primary">
                <Icon sName="plus" className="h-4 w-4" />
                Add
              </button>
            </div>
          )}
          <div className="mt-5 grid grid-cols-3 gap-3 border-t border-dashed border-line pt-4">
            <Stat sLabel="Expense Cap" sValue={rp(t.Cap)} />
            <Stat sLabel="Spent so far" sValue={rp(t.Spent)} />
            <Stat sLabel={`Day ${t.Day} of ${t.Days}`} sValue={`${Math.round(t.TimePct)}% of period`} />
          </div>
        </div>
        {t.SpentPct != null && <PaceRing t={t} />}
      </div>
      {!t.PlanSaved && (
        <p className="mt-4 rounded-lg bg-warning-soft px-3 py-2 text-xs text-warning">
          This period&apos;s plan is not saved yet; the cap uses suggestions.{' '}
          <Link to="/budgets" className="font-semibold underline">
            Budgets
          </Link>
        </p>
      )}
      {t.IncomeShort && (
        <p className="mt-2 rounded-lg bg-warning-soft px-3 py-2 text-xs text-warning">
          Income received {rp(t.IncomeShort.Received)} is {rp(t.IncomeShort.Short)} below your plan ({rp(t.IncomeShort.Expected)}). The spending limit still uses the
          plan; if no more income is coming,{' '}
          <Link to="/budgets" className="font-semibold underline">
            update Expected income
          </Link>
          .
        </p>
      )}
      {sAdd && (
        <div className="mt-4">
          <TransactionForm key={sAdd} vOptions={vOptions} sDefaultType={sAdd} onSaved={() => (setAdd(''), onAdded())} onSavedAnother={onAdded} onCancel={() => setAdd('')} />
        </div>
      )}
    </Section>
  )
}

function Recent({ aRecent }) {
  return (
    <Section
      sTitle="Recent activity"
      className="lg:col-span-5"
      aside={
        <Link to="/transactions" className="link text-sm">
          View all →
        </Link>
      }
    >
      {aRecent.length === 0 && <p className="text-sm text-muted">No transactions yet.</p>}
      <ul className="divide-y divide-line">
        {aRecent.map((v) => {
          const bIn = v.Type === 'INCOME'
          return (
            <li key={v.TransId} className="flex items-center gap-3 py-2.5">
              <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-sunken ${bIn ? 'text-success' : 'text-muted'}`}>
                <Icon sName={bIn ? 'arrow-down' : v.Source === 'INSTALLMENT' || v.Source === 'INSTALLPAY' ? 'card' : 'arrow-up'} className="h-4 w-4" />
              </span>
              <span className="min-w-0 flex-1">
                <b className="block truncate text-sm font-semibold text-ink">{v.Category || '-'}</b>
                <span className="block truncate text-xs text-muted">
                  {v.Wallet || 'no wallet'} · {fmtDate(v.Date)}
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
        Needs attention
      </p>
      <div className="grid gap-2 sm:grid-cols-3">
        {a.Bills.length > 0 && (
          <div className={sBox}>
            <p className="font-semibold text-ink">
              {a.Bills.length} bill{a.Bills.length > 1 ? 's' : ''} due ≤ 7 days
            </p>
            <ul className="mt-1 space-y-0.5 text-xs text-muted">
              {a.Bills.slice(0, 4).map((b) => (
                <li key={b.ScheduleId} className={b.Overdue ? 'text-danger' : ''}>
                  {b.Provider} {b.Seq}/{b.Tenor} · {fmtDate(b.Due)} · {rp(b.Amount)}
                  {!b.Mine && ` · ${b.Owner} (view only)`}
                  {b.Overdue && ' · overdue'}
                </li>
              ))}
            </ul>
            <Link to={`/installments?period=${a.Bills[0].Period}&focus=sched-${a.Bills[0].ScheduleId}`} className="link text-xs">
              Open bills →
            </Link>
          </div>
        )}
        {nConfirm > 0 && (
          <div className={sBox}>
            <p className="font-semibold text-ink">{nConfirm} to confirm</p>
            <p className="text-xs text-muted">
              {[a.Recurring && `${a.Recurring} recurring`, a.SplitInbox && `${a.SplitInbox} split bill`, a.BillsToConfirm && `${a.BillsToConfirm} bill amount`]
                .filter(Boolean)
                .join(' · ')}
            </p>
            <Link to={a.BillsToConfirm && !a.Recurring && !a.SplitInbox ? '/installments' : '/transactions'} className="link text-xs">
              Review →
            </Link>
          </div>
        )}
        {bSplit && (
          <div className={sBox}>
            <p className="font-semibold text-ink">{a.Split.Text}</p>
            <p className="text-xs text-muted">from split bills</p>
            <Link to={a.Split.Direction === 'I_OWE' ? '/transfers?settle=1' : '/transactions?splits=1'} className="link text-xs">
              {a.Split.Direction === 'I_OWE' ? 'Settle up →' : 'Remind →'}
            </Link>
          </div>
        )}
      </div>
    </section>
  )
}

export default function OverviewPage() {
  const [vData, setData] = useState(null)
  const [vOptions, setOptions] = useState(null)
  const [sError, setError] = useState('')
  const [nVer, setVer] = useState(0)

  const load = useCallback(() => {
    apiFetch('/overview')
      .then((d) => (setData(d), setError('')))
      .catch((e) => setError(e.message))
  }, [])
  useEffect(load, [load])
  // data berubah dari tombol ⊕ (HP) -> muat ulang
  useEffect(() => {
    const fn = () => (load(), setVer((n) => n + 1))
    window.addEventListener(sDATA_CHANGED, fn)
    return () => window.removeEventListener(sDATA_CHANGED, fn)
  }, [load])
  useEffect(() => {
    apiFetch('/transactions/options').then(setOptions).catch(() => {})
  }, [nVer])

  if (sError) return <Notice>{sError}</Notice>
  if (!vData) return <p className="text-sm text-muted">Loading…</p>
  if (!vData.GoLive)
    return (
      <Notice sType="warn">
        Welcome to myfinaa. Start with <Link to="/settings" className="underline">Users &amp; Settings → Initial Setup</Link>.
      </Notice>
    )

  const refresh = () => (load(), setVer((n) => n + 1))
  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <div className="grid gap-5 lg:grid-cols-12">
        <Today t={vData.Today} vOptions={vOptions} onAdded={refresh} />
        <Recent aRecent={vData.Recent} />
      </div>
      <ClosingBanner c={vData.Attention.Closing} onChanged={refresh} />
      <Attention a={vData.Attention} />
      <MoneyCard m={vData.Money} vEF={vData.Emergency} vEFKita={vData.EmergencyKita} />
      <Suspense fallback={<Section sTitle="Analysis"><p className="text-sm text-muted">Loading charts…</p></Section>}>
        <AnalysisSection sMe={vData.Me} sPartner={vData.PartnerName} nVersion={nVer} />
      </Suspense>
    </div>
  )
}
