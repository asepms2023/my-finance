// Budget per kategori EXPENSE (opsional): total tidak boleh melebihi Expense Cap (Formula E langkah 8)
// Ringkas: hanya kategori yang punya budget atau sudah ada belanja; kategori lain lewat "Add a category".
// Usulan (Tahap D): rata-rata 3 periode selesai tanpa one-off (atau kecepatan belanja periode ini), tombol Use /
// Use all / Fit to cap hanya MENGISI kotak; tersimpan setelah Save. Tanda: too tight / too loose.
import { useState } from 'react'
import { apiFetch } from '../../shared/api.service.js'
import { Collapsible, PagedList } from '../../shared/Collapsible.jsx'
import MoneyInput from '../../shared/MoneyInput.jsx'
import InfoTip from '../../shared/InfoTip.jsx'
import { formatRp } from '../../shared/money.js'
import { useToast } from '../../shared/Toast.jsx'

const shortCode = (sCode) =>
  new Date(`${sCode}-01T00:00:00`).toLocaleDateString('en-GB', { month: 'short', year: '2-digit' })

// Penjelasan nama kategori (hover di laptop, ketuk di HP): asal usulan & riwayat singkat
function hint(r) {
  const a = [r.Fixed ? 'Fixed: not cut by Fit to cap' : 'Flexible: cut by Fit to cap when limits are more than the cap']
  if (r.Suggest != null) a.push(`Suggested ${formatRp(r.Suggest)}: ${r.SuggestFrom}`)
  r.History?.forEach((h) => a.push(`${shortCode(h.Period)}: spent ${formatRp(h.Actual)}${h.Budget != null ? ` of ${formatRp(h.Budget)}` : ''}`))
  if (r.Flag === 'tight') a.push('Spent more than the limit 2 periods in a row: the limit is too tight')
  if (r.Flag === 'loose') a.push('Spent under 60% of the limit 3 periods in a row: the limit is too loose')
  return a
}

function CategoryRow({ r, sValue, bEdit, onChange }) {
  const nB = Number(sValue || 0)
  const nPct = nB > 0 ? Math.min(100, (r.Spent / nB) * 100) : 0
  const bOver = nB > 0 && r.Spent > nB
  const bShowSug = bEdit && r.Suggest != null && Number(r.Suggest) > 0 && Number(r.Suggest) !== nB
  // Baris 1: nama lengkap (tidak dipotong) + kotak batas. Baris 2: bar + terpakai/sisa selebar baris. Baris 3: usulan.
  return (
    <div className="py-1.5">
      <div className="grid grid-cols-[1fr_8.5rem] items-center gap-x-3">
        <span className="text-sm break-words text-slate-700">
          <InfoTip sTitle={r.Name} aLines={hint(r)}>
            {r.Name}
          </InfoTip>
          {r.Flag === 'tight' && <span className="ml-1 text-[10px] font-semibold text-danger">too tight</span>}
          {r.Flag === 'loose' && <span className="ml-1 text-[10px] font-semibold text-accent">too loose</span>}
        </span>
        <MoneyInput sValue={sValue} disabled={!bEdit} onChange={onChange} placeholder="no limit" aria-label={`${r.Name} budget`} />
      </div>
      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-100">
        {nB > 0 && <div className={`h-full ${bOver ? 'bg-danger' : nPct > 80 ? 'bg-warning' : 'bg-success'}`} style={{ width: `${nPct}%` }} />}
      </div>
      <div className="mt-0.5 flex flex-wrap justify-between gap-x-2 text-[11px]">
        <span className={bOver ? 'text-danger' : 'text-slate-500'}>
          {formatRp(r.Spent)}
          {nB > 0 && (bOver ? ` · over ${formatRp(r.Spent - nB)}` : ` · ${formatRp(nB - r.Spent)} left`)}
        </span>
        {bShowSug && (
          <span className="text-slate-500">
            Suggested {formatRp(r.Suggest)}{' '}
            <button type="button" onClick={() => onChange(String(r.Suggest))} className="font-semibold text-accent hover:underline">
              Use
            </button>
          </span>
        )}
      </div>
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

  // Use all: semua kategori yang punya usulan diisi usulannya (kategori tanpa usulan tidak diubah)
  function useAll() {
    setVal((o) => {
      const v = { ...o }
      aCats.forEach((r) => {
        if (r.Suggest != null && Number(r.Suggest) > 0) v[r.CategoryId] = String(r.Suggest)
      })
      return v
    })
    setExtra((a) => [...new Set([...a, ...aCats.filter((r) => r.Suggest != null && Number(r.Suggest) > 0).map((r) => r.CategoryId)])])
  }
  // Fit to cap: hanya kategori fleksibel dikecilkan proporsional (dibulatkan ke bawah 5.000); Fixed tetap
  function fitToCap() {
    const vFixed = new Set(aCats.filter((r) => r.Fixed).map((r) => r.CategoryId))
    const nFix = aCats.reduce((n, r) => n + (vFixed.has(r.CategoryId) ? Number(vVal[r.CategoryId] || 0) : 0), 0)
    const nFlex = nTotal - nFix
    if (nFlex <= 0) return toast.error('Only fixed categories have limits; lower them yourself.')
    const nFactor = Math.max(0, (nCap - nFix) / nFlex)
    setVal((o) => {
      const v = { ...o }
      aCats.forEach((r) => {
        if (!vFixed.has(r.CategoryId) && Number(o[r.CategoryId] || 0) > 0)
          v[r.CategoryId] = String(Math.floor((Number(o[r.CategoryId]) * nFactor) / 5000) * 5000)
      })
      return v
    })
    const nCut = Math.round((1 - nFactor) * 100)
    toast.info(
      nCut > 50
        ? `Flexible categories cut by ${nCut}%: the cap is very small this period (e.g. last period's overspending). Keep only the limits that matter, then Save.`
        : `Flexible categories cut by ${nCut}% to fit the cap. Check, then Save.`,
    )
  }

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
        {bEdit && (
          <div className="flex flex-wrap gap-3 text-xs">
            {aCats.some((r) => r.Suggest != null && Number(r.Suggest) > 0) && (
              <button type="button" onClick={useAll} className="font-semibold text-accent hover:underline" title="Fill every category with its suggestion (average of the last 3 finished periods, without one-off). Nothing is saved until you press Save.">
                Use all suggestions
              </button>
            )}
            {nGap < 0 && (
              <button type="button" onClick={fitToCap} className="font-semibold text-danger hover:underline" title="Cut flexible categories by the same % so the total fits the cap. Fixed categories (family, subscriptions, bills) stay.">
                Fit to cap
              </button>
            )}
          </div>
        )}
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
            {/* tombol nonaktif harus menjelaskan alasannya (dulu hanya abu-abu tanpa keterangan) */}
            {nGap < 0 && (
              <span className="ml-auto text-right text-xs text-danger">
                Can't save: limits are {formatRp(-nGap)} over the Expense Cap ({formatRp(nCap)}).
                <br />
                Lower some limits or press <b>Fit to cap</b>.
              </span>
            )}
            <button type="submit" disabled={bBusy || nGap < 0} className={`${nGap < 0 ? '' : 'ml-auto '}rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-white disabled:opacity-50`}>
              {bBusy ? 'Saving…' : 'Save budgets'}
            </button>
          </div>
        )}
      </form>
    </Collapsible>
  )
}
