// =========================
// MYFFAFIN001 - OVERVIEW
// ① Hari ini (aman belanja, tambah cepat) ② Perlu diurus ③ Uang kita ④ Analisa (grafik, dimuat terpisah)
// =========================
import { Suspense, lazy, useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { apiFetch } from '../../shared/api.service.js'
import { Notice } from '../../shared/AuthCard.jsx'
import { fmtDate } from '../../shared/dates.js'
import TransactionForm from '../transactions/TransactionForm.jsx'
import { rp } from './chartFormat.js'
import ClosingBanner from './ClosingBanner.jsx'
import MoneyCard from './MoneyCard.jsx'

const AnalysisSection = lazy(() => import('./AnalysisSection.jsx')) // grafik (Recharts) dimuat belakangan

function Section({ sTitle, children, sCls = 'bg-white' }) {
  return (
    <section className={`rounded-2xl p-5 shadow-sm ${sCls}`}>
      {sTitle && <p className="mb-2 text-xs font-semibold tracking-wide text-slate-500 uppercase">{sTitle}</p>}
      {children}
    </section>
  )
}

function Today({ t, aRecent, vOptions, onAdded }) {
  const [sAdd, setAdd] = useState('') // '' | 'EXPENSE'
  const bOver = t.OverBy > 0
  const nSpent = Math.min(100, t.SpentPct ?? 0)
  return (
    <Section sTitle="① Today">
      <div className="flex flex-wrap items-end gap-x-8 gap-y-3">
        <div>
          <p className="text-sm text-slate-500">Safe to spend today</p>
          <p className={`text-4xl font-bold ${bOver ? 'text-danger' : 'text-accent'}`}>{rp(t.DailySafe)}</p>
          <p className="text-sm text-slate-500">
            {bOver ? `Over the cap by ${rp(t.OverBy)}` : `${rp(t.Remain)} left of ${rp(t.Cap)}`} · {t.DaysLeft} days left
          </p>
        </div>
        {t.SpentPct != null && (
          <div className="min-w-48 flex-1">
            <div className="relative h-2.5 overflow-hidden rounded-full bg-slate-100">
              <div className={`h-full ${bOver ? 'bg-danger' : nSpent > t.TimePct ? 'bg-warning' : 'bg-success'}`} style={{ width: `${nSpent}%` }} />
              <div className="absolute inset-y-0 w-0.5 bg-slate-700" style={{ left: `${t.TimePct}%` }} title="time passed" />
            </div>
            <p className="mt-1 flex justify-between text-xs text-slate-500">
              <span>spent {Math.round(t.SpentPct)}%</span>
              <span>day {t.Day} of {t.Days} ({Math.round(t.TimePct)}%)</span>
            </p>
          </div>
        )}
        {vOptions?.Wallets?.length > 0 && (
          <div className="flex gap-2">
            {/* satu tombol: jenis (Expense / Income) dipilih di dalam form, default Expense */}
            <button type="button" onClick={() => setAdd('EXPENSE')} className="rounded-lg bg-accent px-5 py-2.5 text-sm font-semibold text-white">
              + Add
            </button>
          </div>
        )}
      </div>
      {!t.PlanSaved && (
        <p className="mt-2 text-xs text-warning">
          This period&apos;s plan is not saved yet; the cap uses suggestions. <Link to="/budgets" className="underline">Budgets</Link>
        </p>
      )}
      {t.IncomeShort && (
        <p className="mt-2 text-xs text-warning">
          Income received {rp(t.IncomeShort.Received)} is {rp(t.IncomeShort.Short)} below your plan
          ({rp(t.IncomeShort.Expected)}). The spending limit still uses the plan; if no more income is coming,{' '}
          <Link to="/budgets" className="underline">
            update Expected income
          </Link>
          .
        </p>
      )}
      {sAdd && (
        <div className="mt-3">
          <TransactionForm key={sAdd} vOptions={vOptions} sDefaultType={sAdd} onSaved={() => (setAdd(''), onAdded())} onSavedAnother={onAdded} onCancel={() => setAdd('')} />
        </div>
      )}
      <ul className="mt-3 divide-y divide-slate-100 text-sm">
        {aRecent.map((v) => (
          <li key={v.TransId} className="flex items-baseline gap-2 py-2">
            <span className={`flex-1 truncate ${v.Type === 'INCOME' ? 'text-success' : 'text-danger'}`}>
              {v.Category || '-'} <span className="text-xs text-slate-500">· {v.Wallet || 'no wallet'} · {fmtDate(v.Date)}</span>
            </span>
            <span className={`font-semibold whitespace-nowrap ${v.Type === 'INCOME' ? 'text-success' : 'text-danger'}`}>
              {v.Type === 'INCOME' ? '+' : '−'}
              {rp(v.Amount)}
            </span>
          </li>
        ))}
      </ul>
      <Link to="/transactions" className="mt-1 inline-block text-sm text-accent hover:underline">
        See all transactions →
      </Link>
    </Section>
  )
}

function Attention({ a }) {
  const nConfirm = a.Recurring + a.SplitInbox + a.BillsToConfirm
  const bSplit = a.Split.Direction !== 'SETTLED'
  if (!a.Bills.length && !nConfirm && !bSplit) return null
  return (
    <Section sTitle="② Needs attention" sCls="bg-amber-50">
      <div className="grid gap-3 sm:grid-cols-3">
        {a.Bills.length > 0 && (
          <div className="rounded-xl bg-white p-3 text-sm">
            <p className="font-semibold">{a.Bills.length} bill{a.Bills.length > 1 ? 's' : ''} due ≤ 7 days</p>
            <ul className="mt-1 space-y-0.5 text-xs text-slate-600">
              {a.Bills.slice(0, 4).map((b) => (
                <li key={b.ScheduleId} className={b.Overdue ? 'text-danger' : ''}>
                  {b.Provider} {b.Seq}/{b.Tenor} · {fmtDate(b.Due)} · {rp(b.Amount)}
                  {!b.Mine && ` · ${b.Owner} (view only)`}
                  {b.Overdue && ' · overdue'}
                </li>
              ))}
            </ul>
            <Link to={`/installments?period=${a.Bills[0].Period}&focus=sched-${a.Bills[0].ScheduleId}`} className="text-xs text-accent">
              Open bills →
            </Link>
          </div>
        )}
        {nConfirm > 0 && (
          <div className="rounded-xl bg-white p-3 text-sm">
            <p className="font-semibold">{nConfirm} to confirm</p>
            <p className="text-xs text-slate-600">
              {[a.Recurring && `${a.Recurring} recurring`, a.SplitInbox && `${a.SplitInbox} split bill`, a.BillsToConfirm && `${a.BillsToConfirm} bill amount`]
                .filter(Boolean)
                .join(' · ')}
            </p>
            <Link to={a.BillsToConfirm && !a.Recurring && !a.SplitInbox ? '/installments' : '/transactions'} className="text-xs text-accent">
              Review →
            </Link>
          </div>
        )}
        {bSplit && (
          <div className="rounded-xl bg-white p-3 text-sm">
            <p className="font-semibold">{a.Split.Text}</p>
            <p className="text-xs text-slate-600">from split bills</p>
            <Link to={a.Split.Direction === 'I_OWE' ? '/transfers?settle=1' : '/transactions?splits=1'} className="text-xs text-accent">
              {a.Split.Direction === 'I_OWE' ? 'Settle up →' : 'Remind →'}
            </Link>
          </div>
        )}
      </div>
    </Section>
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
  useEffect(() => {
    apiFetch('/transactions/options').then(setOptions).catch(() => {})
  }, [nVer])

  if (sError) return <Notice>{sError}</Notice>
  if (!vData) return <p className="text-sm text-slate-500">Loading…</p>
  if (!vData.GoLive)
    return (
      <Notice sType="warn">
        Welcome to myfinaa. Start with <Link to="/settings" className="underline">Users &amp; Settings → Initial Setup</Link>.
      </Notice>
    )

  const refresh = () => (load(), setVer((n) => n + 1))
  return (
    <div className="mx-auto max-w-5xl space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <p className="text-sm text-slate-500">
          {vData.Today.Label} · day {vData.Today.Day} of {vData.Today.Days}
        </p>
      </div>
      <Today t={vData.Today} aRecent={vData.Recent} vOptions={vOptions} onAdded={refresh} />
      <ClosingBanner c={vData.Attention.Closing} onChanged={refresh} />
      <Attention a={vData.Attention} />
      <MoneyCard m={vData.Money} vEF={vData.Emergency} vEFKita={vData.EmergencyKita} />
      <Suspense fallback={<Section sTitle="④ Analysis"><p className="text-sm text-slate-500">Loading charts…</p></Section>}>
        <AnalysisSection sMe={vData.Me} sPartner={vData.PartnerName} nVersion={nVer} />
      </Suspense>
    </div>
  )
}
