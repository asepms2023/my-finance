// =========================
// MYFFAFIN001 - OVERVIEW (sementara: status koneksi API & database)
// =========================
import { useEffect, useState } from 'react'
import { apiFetch } from '../../shared/api.service.js'

export default function OverviewPage() {
  const [vHealth, setHealth] = useState(null)
  const [sError, setError] = useState('')

  useEffect(() => {
    apiFetch('/health')
      .then(setHealth)
      .catch((vError) => setError(vError.message))
  }, [])

  return (
    <div className="space-y-4">
      <div className="rounded-xl bg-white p-6 shadow-sm">
        <h1 className="text-xl font-semibold text-primary">Welcome to MY FINANCE</h1>
        <p className="mt-1 text-sm text-slate-500">Couple & Personal Wealth Tracker</p>
      </div>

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
