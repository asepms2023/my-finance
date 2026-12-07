// =========================
// STORAGE: pemakaian database (real-time) + bersih-bersih manual
// < 75% Healthy (hijau) · ≥ 75% Getting full (oranye) · ≥ 90% Almost full (merah)
// Bersih-bersih hanya menghapus log, tidak pernah data keuangan.
// =========================
import { useEffect, useState } from 'react'
import { apiFetch } from '../../shared/api.service.js'
import { fmtBytes } from '../../shared/bytes.js'
import { useToast } from '../../shared/Toast.jsx'

const vLEVEL = {
  green: { sBar: 'bg-success', sText: 'text-success', sBg: 'bg-emerald-50' },
  orange: { sBar: 'bg-warning', sText: 'text-warning', sBg: 'bg-amber-50' },
  red: { sBar: 'bg-danger', sText: 'text-danger', sBg: 'bg-red-50' },
}

function CleanupRow({ o, onDone }) {
  const toast = useToast()
  const [bAsk, setAsk] = useState(false)
  const [bBusy, setBusy] = useState(false)
  async function run() {
    setBusy(true)
    try {
      const d = await apiFetch('/settings/storage/cleanup', { sMethod: 'POST', vBody: { option: o.Key } })
      toast.success(`${d.Deleted} record(s) removed · now ${fmtBytes(d.UsedAfter)}`)
      onDone()
    } catch (e) {
      toast.error(e.message)
    } finally {
      setBusy(false)
      setAsk(false)
    }
  }
  return (
    <li className="py-2.5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-medium text-slate-700">{o.Title}</p>
          <p className="text-xs text-slate-500">
            {o.Count} record(s) · about {fmtBytes(o.Bytes)}
          </p>
        </div>
        {!bAsk && (
          <button
            type="button"
            disabled={o.Count === 0}
            onClick={() => setAsk(true)}
            className="shrink-0 rounded-lg border border-slate-300 px-3 py-1 text-xs text-slate-700 hover:bg-slate-50 disabled:opacity-40"
          >
            {o.Count === 0 ? 'Nothing to clean' : 'Clean up'}
          </button>
        )}
      </div>
      <p className="mt-1 text-xs text-slate-500">
        <span className="font-semibold">If you run this: </span>
        {o.Effect}
      </p>
      {bAsk && (
        <div className="mt-2 rounded-lg bg-amber-50 p-2 text-xs text-slate-700">
          <p>
            Remove {o.Count} record(s) permanently? This cannot be undone. Money, balances and reports are not affected.
          </p>
          <div className="mt-2 flex gap-2">
            <button type="button" disabled={bBusy} onClick={run} className="rounded-lg bg-danger px-3 py-1 font-semibold text-white disabled:opacity-50">
              {bBusy ? 'Removing…' : 'Yes, remove'}
            </button>
            <button type="button" onClick={() => setAsk(false)} className="rounded-lg border border-slate-300 px-3 py-1">
              Cancel
            </button>
          </div>
        </div>
      )}
    </li>
  )
}

export default function StorageCard() {
  const [v, setV] = useState(null)
  const [sErr, setErr] = useState('')
  const load = () =>
    apiFetch('/settings/storage')
      .then(setV)
      .catch((e) => setErr(e.message))
  useEffect(() => {
    load()
  }, [])
  if (sErr) return <p className="text-sm text-danger">{sErr}</p>
  if (!v) return <p className="text-sm text-slate-500">Reading database size…</p>
  const s = vLEVEL[v.Level] || vLEVEL.green
  const nBar = Math.min(100, Math.max(Number(v.Pct), 0.5))

  return (
    <div className="space-y-4 text-sm">
      <div className={`rounded-xl p-3 ${s.sBg}`}>
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <p className={`text-base font-bold ${s.sText}`}>{v.Label}</p>
          <p className="text-slate-700">
            <b>{fmtBytes(v.UsedBytes)}</b> of {fmtBytes(v.LimitBytes)} ·{' '}
            <b className={s.sText}>{Number(v.Pct).toLocaleString('id-ID', { maximumFractionDigits: 2 })}%</b>
          </p>
        </div>
        <div className="mt-2 h-2 overflow-hidden rounded-full bg-white">
          <div className={`h-full ${s.sBar}`} style={{ width: `${nBar}%` }} />
        </div>
        <p className="mt-1 text-xs text-slate-600">
          {v.OtherDatabases?.length ? (
            <>
              This app ({v.Database}) {fmtBytes(v.DatabaseBytes)} + other database(s) on the same Atlas cluster{' '}
              {v.OtherDatabases.map((x) => `${x.Name} ${fmtBytes(x.Bytes)}`).join(', ')}. The 512 MB limit is shared by all of them.
            </>
          ) : (
            <>Database {v.Database} (the only one on this Atlas cluster).</>
          )}
        </p>
        <p className="mt-1 text-xs text-slate-600">
          {v.GrowthPerMonth == null
            ? 'Growth per month appears after 7 days of daily readings.'
            : `${v.GrowthPerMonth >= 0 ? '+' : '−'}${fmtBytes(Math.abs(v.GrowthPerMonth))} per month`}
        </p>
        <p className="mt-1 text-[11px] text-slate-500">
          Below 75% Healthy · 75% or more Getting full · 90% or more Almost full (both of you get an email at 90% and again at
          95%). At 100% new data can no longer be saved. Free plan limit: 512 MB.
          {v.AlertSent && ` Email already sent at ${v.AlertSent}%.`}
        </p>
      </div>

      <div>
        <p className="font-semibold text-slate-700">Largest data in {v.Database}</p>
        <p className="text-xs text-slate-500">Size includes the search indexes, so even small tables (e.g. Users) take some space.</p>
        <ul className="mt-1 divide-y divide-slate-100">
          {v.Top.map((x) => (
            <li key={x.Name} className="flex justify-between gap-2 py-1.5">
              <span className="text-slate-700">{x.Name}</span>
              <span className="shrink-0 tabular-nums text-slate-600">
                {fmtBytes(x.Bytes)} <span className="text-xs text-slate-400">· {x.Docs.toLocaleString('id-ID')} rows</span>
              </span>
            </li>
          ))}
        </ul>
      </div>

      <div>
        <p className="font-semibold text-slate-700">Clean up (logs only)</p>
        <p className="text-xs text-slate-500">
          Only logs are removed. Transactions, balances, installments, goals and reports are never touched here. {v.AutoClean}
        </p>
        <ul className="divide-y divide-slate-100">
          {v.Cleanup.map((o) => (
            <CleanupRow key={o.Key} o={o} onDone={load} />
          ))}
        </ul>
      </div>
    </div>
  )
}
