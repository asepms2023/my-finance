// Kategori (dipakai berdua): tambah, ganti nama, nonaktifkan / aktifkan. Tidak ada hapus agar laporan lama utuh.
// Tanda: Regular (income tetap, dipakai untuk rencana & rata-rata) dan Fixed (pengeluaran tetap, tidak dipotong Fit to cap).
import { useEffect, useState } from 'react'
import { apiFetch } from '../../shared/api.service.js'
import { PagedList } from '../../shared/Collapsible.jsx'
import { useToast } from '../../shared/Toast.jsx'

const sINPUT = 'rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm'

function Row({ r, onSaved }) {
  const toast = useToast()
  const [bEdit, setEdit] = useState(false)
  const [sName, setName] = useState(r.Name)
  const [bBusy, setBusy] = useState(false)
  async function call(sPath, sMethod, vBody) {
    setBusy(true)
    try {
      const d = await apiFetch(sPath, { sMethod, vBody })
      onSaved(d)
      setEdit(false)
    } catch (e) {
      toast.error(e.message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className={`flex flex-wrap items-center gap-2 py-2 text-sm ${r.Active ? '' : 'opacity-60'}`}>
      {bEdit ? (
        <form
          onSubmit={(e) => (e.preventDefault(), call(`/categories/${r.CategoryId}`, 'PUT', { name: sName }))}
          className="flex flex-1 flex-wrap gap-2"
        >
          <input value={sName} onChange={(e) => setName(e.target.value)} maxLength={40} className={`${sINPUT} min-w-0 flex-1`} autoFocus />
          <button type="submit" disabled={bBusy} className="rounded-lg bg-accent px-3 py-1.5 font-semibold text-white disabled:opacity-50">
            Save
          </button>
          <button type="button" onClick={() => (setEdit(false), setName(r.Name))} className="rounded-lg border border-slate-300 px-3 py-1.5">
            Cancel
          </button>
        </form>
      ) : (
        <>
          <span className="min-w-0 flex-1">
            <span className="font-medium text-slate-800">{r.Name}</span>
            <span className="ml-2 text-xs text-slate-500">
              {r.Used} transaction(s){r.Recurring ? ` · ${r.Recurring} recurring` : ''}
              {!r.Active && ' · inactive'}
              {r.Locked && ' · system'}
            </span>
          </span>
          {(r.Type === 'INCOME' || r.Type === 'EXPENSE') && (
            <label
              className="flex items-center gap-1 text-xs text-slate-600"
              title={
                r.Type === 'INCOME'
                  ? 'YES = regular income (salary). Used for expected income, Advisor averages and projections. Leave empty for THR, allowance, incentive: they only raise the limit in the month they arrive.'
                  : 'YES = fixed expense (family, subscriptions, bills). Not cut by "Fit to cap".'
              }
            >
              <input
                type="checkbox"
                disabled={bBusy}
                checked={r.Type === 'INCOME' ? r.Regular : r.Fixed}
                onChange={(e) =>
                  call(`/categories/${r.CategoryId}/flag`, 'POST', {
                    flag: r.Type === 'INCOME' ? 'regular' : 'fixed',
                    value: e.target.checked,
                  })
                }
                className="h-4 w-4"
              />
              {r.Type === 'INCOME' ? 'Regular' : 'Fixed'}
            </label>
          )}
          {!r.Locked && (
            <>
              <button type="button" onClick={() => setEdit(true)} className="text-accent hover:underline">
                Rename
              </button>
              <button
                type="button"
                disabled={bBusy}
                onClick={() => call(`/categories/${r.CategoryId}/active`, 'POST', { active: !r.Active })}
                className={r.Active ? 'text-slate-500 hover:underline' : 'text-accent hover:underline'}
              >
                {r.Active ? 'Deactivate' : 'Activate'}
              </button>
            </>
          )}
        </>
      )}
    </div>
  )
}

export default function CategoryManager() {
  const toast = useToast()
  const [vData, setData] = useState(null)
  const [sName, setName] = useState('')
  const [sType, setType] = useState('EXPENSE')
  const [bBusy, setBusy] = useState(false)
  useEffect(() => {
    apiFetch('/categories').then(setData).catch(() => setData({ Expense: [], Income: [] }))
  }, [])
  if (!vData) return <p className="text-sm text-slate-500">Loading…</p>

  async function add(e) {
    e.preventDefault()
    setBusy(true)
    try {
      setData(await apiFetch('/categories', { sMethod: 'POST', vBody: { name: sName, type: sType } }))
      toast.success(`${sName.trim()} added`)
      setName('')
    } catch (vErr) {
      toast.error(vErr.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-slate-600">
        Shared by both of you. A category that is no longer needed can be deactivated: it disappears from the choices, but old
        transactions and reports keep it. Tick <b>Regular</b> for fixed income (salary) and <b>Fixed</b> for fixed expenses
        (family, subscriptions, bills).
      </p>
      <form onSubmit={add} noValidate className="flex flex-wrap gap-2">
        <select value={sType} onChange={(e) => setType(e.target.value)} className={sINPUT} aria-label="Category type">
          <option value="EXPENSE">Expense</option>
          <option value="INCOME">Income</option>
        </select>
        <input value={sName} onChange={(e) => setName(e.target.value)} maxLength={40} placeholder="e.g. Personal Care" className={`${sINPUT} min-w-0 flex-1`} />
        <button type="submit" disabled={bBusy || sName.trim().length < 2} className="rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">
          + Add category
        </button>
      </form>
      {[
        ['Expense', vData.Expense],
        ['Income', vData.Income],
      ].map(([sTitle, aRows]) => (
        <div key={sTitle}>
          <p className="text-xs font-semibold tracking-wide text-slate-500 uppercase">
            {sTitle} ({aRows.length})
          </p>
          <PagedList aItems={aRows} renderItem={(r) => <Row key={`${r.CategoryId}-${r.Name}-${r.Active}-${r.Regular}-${r.Fixed}`} r={r} onSaved={setData} />} />
        </div>
      ))}
    </div>
  )
}
