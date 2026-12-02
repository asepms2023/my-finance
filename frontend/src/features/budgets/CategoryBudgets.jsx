// Budget per kategori EXPENSE (opsional): total tidak boleh melebihi Expense Cap (Formula E langkah 8)
// Ringkas: hanya kategori yang punya budget atau sudah ada belanja; kategori lain lewat "Add a category".
import { useState } from 'react'
import { apiFetch } from '../../shared/api.service.js'
import { Collapsible, PagedList } from '../../shared/Collapsible.jsx'
import MoneyInput from '../../shared/MoneyInput.jsx'
import { formatRp } from '../../shared/money.js'
import { useToast } from '../../shared/Toast.jsx'

function CategoryRow({ r, sValue, bEdit, onChange }) {
  const nB = Number(sValue || 0)
  const nPct = nB > 0 ? Math.min(100, (r.Spent / nB) * 100) : 0
  const bOver = nB > 0 && r.Spent > nB
  return (
    <div className="grid grid-cols-[1fr_8.5rem] items-center gap-x-3 py-1.5">
      <div className="min-w-0">
        <div className="flex justify-between gap-2 text-sm">
          <span className="truncate text-slate-700">{r.Name}</span>
          <span className={`text-xs whitespace-nowrap ${bOver ? 'text-danger' : 'text-slate-500'}`}>
            {formatRp(r.Spent)}
            {nB > 0 && (bOver ? ` · over ${formatRp(r.Spent - nB)}` : ` · ${formatRp(nB - r.Spent)} left`)}
          </span>
        </div>
        <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-100">
          {nB > 0 && <div className={`h-full ${bOver ? 'bg-danger' : nPct > 80 ? 'bg-warning' : 'bg-success'}`} style={{ width: `${nPct}%` }} />}
        </div>
      </div>
      <MoneyInput sValue={sValue} disabled={!bEdit} onChange={onChange} placeholder="no limit" aria-label={`${r.Name} budget`} />
    </div>
  )
}

export default function CategoryBudgets({ vData, onSaved }) {
  const toast = useToast()
  const aCats = vData.Categories
  const [vVal, setVal] = useState(() => Object.fromEntries(aCats.map((r) => [r.CategoryId, r.Budget != null ? String(r.Budget) : ''])))
  const [aExtra, setExtra] = useState([])
  const [bBusy, setBusy] = useState(false)
  const bEdit = vData.CanEdit
  const nCap = Number(vData.Cap.Cap)
  const nTotal = Object.values(vVal).reduce((n, s) => n + Number(s || 0), 0)
  const nGap = nCap - nTotal
  const aShown = aCats.filter((r) => r.Budget != null || r.Spent > 0 || aExtra.includes(r.CategoryId))
  const aHidden = aCats.filter((r) => !aShown.includes(r))
  const nWithBudget = aCats.filter((r) => r.Budget != null).length
  // kategori yang baru ditambahkan langsung terlihat (halaman yang memuatnya dibuka)
  const nLastAdded = aExtra.length ? Math.max(0, aShown.findIndex((r) => r.CategoryId === aExtra[aExtra.length - 1])) : 0

  async function submit(e) {
    e.preventDefault()
    setBusy(true)
    try {
      await apiFetch(`/budgets/${vData.Period}/categories`, {
        sMethod: 'PUT',
        vBody: { rows: aCats.map((r) => ({ categoryId: r.CategoryId, amount: vVal[r.CategoryId] || null })) },
      })
      toast.success('Category budgets saved')
      onSaved()
    } catch (vErr) {
      toast.error(vErr.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Collapsible
      sTitle="Category budgets"
      sSub={`optional · ${nWithBudget ? `${nWithBudget} set · ${formatRp(nTotal)} of ${formatRp(nCap)}` : 'split the Expense Cap by category'}`}
    >
      <form onSubmit={submit} noValidate className="space-y-2">
        <p className="text-xs text-slate-500">
          Only for watching where money goes; nothing is blocked. Total must stay within the cap
          {nGap < 0 ? (
            <b className="text-danger"> · over by {formatRp(-nGap)}</b>
          ) : (
            <span> · {formatRp(nGap)} not assigned</span>
          )}
          .
        </p>
        {aShown.length === 0 && <p className="text-sm text-slate-500">No spending yet this period.</p>}
        <PagedList
          aItems={aShown}
          nStartAt={nLastAdded}
          renderItem={(r) => (
            <CategoryRow key={r.CategoryId} r={r} sValue={vVal[r.CategoryId]} bEdit={bEdit} onChange={(v) => setVal((o) => ({ ...o, [r.CategoryId]: v }))} />
          )}
        />
        {bEdit && (
          <div className="flex flex-wrap items-center gap-2 pt-1">
            {aHidden.length > 0 && (
              <select
                value=""
                onChange={(e) => setExtra((a) => [...a, Number(e.target.value)])}
                className="rounded-lg border border-slate-300 bg-white px-2 py-2 text-sm"
              >
                <option value="" disabled>+ Add a category…</option>
                {aHidden.map((r) => (
                  <option key={r.CategoryId} value={r.CategoryId}>
                    {r.Name}
                  </option>
                ))}
              </select>
            )}
            <button type="submit" disabled={bBusy || nGap < 0} className="ml-auto rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">
              {bBusy ? 'Saving…' : 'Save budgets'}
            </button>
          </div>
        )}
      </form>
    </Collapsible>
  )
}
