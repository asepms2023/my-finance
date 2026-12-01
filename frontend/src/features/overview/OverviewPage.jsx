// =========================
// MYFFAFIN001 - OVERVIEW (sementara: status koneksi API & database)
// =========================
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { apiFetch } from '../../shared/api.service.js'

export default function OverviewPage() {
  const [vHealth, setHealth] = useState(null)
  const [sError, setError] = useState('')
  const [vPeriod, setPeriod] = useState(null)
  const [sGoLive, setGoLive] = useState(undefined)

  useEffect(() => {
    apiFetch('/health')
      .then(setHealth)
      .catch((vError) => setError(vError.message))
    apiFetch('/periods')
      .then((vData) => setPeriod(vData.Periods.find((v) => v.IsCurrent)))
      .catch(() => {})
    apiFetch('/settings')
      .then((vData) => setGoLive(vData.Global.GoLive))
      .catch(() => {})
  }, [])

  return (
    <div className="space-y-4">
      <div className="rounded-xl bg-white p-6 shadow-sm">
        <h1 className="text-xl font-semibold text-primary">Welcome to MY FINANCE</h1>
        <p className="mt-1 text-sm text-slate-500">Couple & Personal Wealth Tracker</p>
        {vPeriod && (
          <p className="mt-3 text-sm">
            Current period: <b className="text-primary">{vPeriod.Label}</b>{' '}
            <span className="text-slate-500">
              ({vPeriod.Start} → {vPeriod.End})
            </span>
          </p>
        )}
      </div>

      {sGoLive === null && (
        <div className="rounded-xl bg-amber-50 p-4 text-sm text-warning">
          Go-live date is not set yet.{' '}
          <Link to="/settings" className="font-semibold underline">
            Set it in Users &amp; Settings
          </Link>
          .
        </div>
      )}

      <div className="rounded-xl bg-white p-6 shadow-sm">
        <h3 className="text-sm font-semibold text-slate-700">System Status</h3>
        {!vHealth && !sError && <p className="mt-2 text-sm text-slate-500">Checking…</p>}
        {sError && <p className="mt-2 text-sm font-medium text-danger">API error: {sError}</p>}
        {vHealth && (
          <dl className="mt-3 grid grid-cols-2 gap-y-2 text-sm">
            <dt className="text-slate-500">API</dt>
            <dd className="font-medium text-success">Running</dd>
            <dt className="text-slate-500">Database</dt>
            <dd className="font-medium text-success">
              {vHealth.Db} ({vHealth.DbStatus})
            </dd>
            <dt className="text-slate-500">Environment</dt>
            <dd className="font-medium">{vHealth.Env}</dd>
            <dt className="text-slate-500">Server time (WIB)</dt>
            <dd className="font-medium">{new Date(vHealth.ServerTimeWib).toLocaleString('id-ID')}</dd>
          </dl>
        )}
      </div>
    </div>
  )
}
