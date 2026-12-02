// =========================
// DAFTAR TEMPLATE TRANSAKSI BERULANG (gaji, listrik, wifi, uang bulanan ke pasangan, ...)
// =========================
import { useCallback, useEffect, useState } from 'react'
import { apiFetch } from '../../shared/api.service.js'
import { formatRp } from '../../shared/money.js'
import { useToast } from '../../shared/Toast.jsx'
import RecurringForm from './RecurringForm.jsx'

export default function RecurringPanel({ onChanged }) {
  const toast = useToast()
  const [vData, setData] = useState(null)
  const [vEdit, setEdit] = useState(null) // null | 'new' | template

  const load = useCallback(() => {
    apiFetch('/recurring').then(setData).catch((e) => toast.error(e.message))
  }, [toast])

  useEffect(load, [load])

  if (!vData) return <p className="text-sm text-slate-500">Loading…</p>

  const saved = () => {
    setEdit(null)
    load()
    onChanged()
  }

  async function toggle(vT) {
    try {
      await apiFetch(`/recurring/${vT.RecurringId}/active`, { sMethod: 'POST', vBody: { active: !vT.Active } })
      toast.success(vT.Active ? `${vT.Name} stopped` : `${vT.Name} resumed`)
      saved()
    } catch (vErr) {
      toast.error(vErr.message)
    }
  }

  return (
    <section className="space-y-3 rounded-2xl bg-white p-5 shadow-sm">
      <div className="flex items-center gap-3">
        <h3 className="text-base font-semibold text-primary">Recurring items</h3>
        {vEdit === null && vData.Options.MyWallets.length > 0 && (
          <button
            type="button"
            onClick={() => setEdit('new')}
            className="ml-auto rounded-lg bg-accent px-3 py-1.5 text-sm font-semibold text-white"
          >
            + New
          </button>
        )}
      </div>
      <p className="text-xs text-slate-500">
        Every period, each active item appears in “To confirm”. Changes apply from the next period.
      </p>
      {vEdit === 'new' && <RecurringForm vOptions={vData.Options} onSaved={saved} onCancel={() => setEdit(null)} />}
      {vData.Templates.length === 0 && vEdit === null && (
        <p className="text-sm text-slate-500">No recurring items yet (e.g. salary, electricity, internet).</p>
      )}
      <ul className="divide-y divide-slate-100">
        {vData.Templates.map((t) =>
          vEdit?.RecurringId === t.RecurringId ? (
            <li key={t.RecurringId} className="py-3">
              <RecurringForm vOptions={vData.Options} vTpl={t} onSaved={saved} onCancel={() => setEdit(null)} />
            </li>
          ) : (
            <li key={t.RecurringId} id={`recur-${t.RecurringId}`} className={`flex flex-wrap items-center gap-x-3 gap-y-1 py-3 ${t.Active ? '' : 'opacity-50'}`}>
              <div className="min-w-0 flex-1">
                <p className="font-medium text-slate-800">
                  {t.Name}
                  {!t.Active && <span className="ml-2 text-xs text-slate-500">(stopped)</span>}
                </p>
                <p className="text-xs text-slate-500">
                  {t.Type === 'TRANSFER' ? `Transfer ${t.Wallet} → ${t.ToWallet}` : `${t.Type.toLowerCase()} · ${t.Wallet}`} ·
                  every day {t.DayOfMonth}
                  {t.Mode === 'ADJUSTMENT' && ' · amount varies'}
                  {t.EndDate && ` · until ${t.EndDate}`}
                </p>
              </div>
              <span className="font-semibold text-slate-800">{formatRp(t.Amount)}</span>
              <div className="flex w-full justify-end gap-3 text-sm sm:w-auto">
                {t.Active && (
                  <button type="button" onClick={() => setEdit(t)} className="text-accent hover:underline">
                    Edit
                  </button>
                )}
                <button type="button" onClick={() => toggle(t)} className="text-slate-500 hover:underline">
                  {t.Active ? 'Stop' : 'Resume'}
                </button>
              </div>
            </li>
          ),
        )}
      </ul>
    </section>
  )
}
