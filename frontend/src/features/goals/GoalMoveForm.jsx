// Form setor / tarik goal.
// Setor  : dari dompet A -> disimpan di dompet tabungan B (A ≠ B).
// Tarik  : dari dompet tabungan yang memegang uang goal ini -> Move (ke dompet lain) / Spent (expense otomatis) / Keep.
// Saran setor = terkecil dari: bagian goal periode ini, saldo bebas dompet asal, dan Free to save. Tidak pernah minus.
import { useState } from 'react'
import { apiFetch } from '../../shared/api.service.js'
import { todayWib } from '../../shared/dates.js'
import FormField from '../../shared/FormField.jsx'
import MoneyInput from '../../shared/MoneyInput.jsx'
import { formatRp } from '../../shared/money.js'
import { useToast } from '../../shared/Toast.jsx'
import OutlookBox from './OutlookBox.jsx'

const sSELECT = 'mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5'
const aMODES = [
  ['MOVE', 'Move to another wallet', 'A transfer. Record the expense later from that wallet.'],
  ['SPENT', 'Spent from this wallet', 'Recorded as an expense now (funded by savings).'],
  ['KEEP', 'Keep in this wallet', 'Only removes the goal label; the wallet balance does not change.'],
]

function WalletSelect({ sLabel, sValue, onChange, aOptions, sHint, sHintCls = 'text-slate-500' }) {
  return (
    <label className="block">
      <span className="text-sm font-medium text-slate-700">{sLabel}</span>
      <select value={sValue} onChange={(e) => onChange(e.target.value)} className={sSELECT}>
        {aOptions.length === 0 && <option value="" disabled>—</option>}
        {aOptions.map(([v, s]) => (
          <option key={v} value={v} disabled={v === ''}>
            {s}
          </option>
        ))}
      </select>
      {sHint && <span className={`mt-1 block text-xs ${sHintCls}`}>{sHint}</span>}
    </label>
  )
}

export default function GoalMoveForm({ vGoal, sDir, aWallets, aCategories, vOutlook, onDone, onCancel }) {
  const toast = useToast()
  const bDeposit = sDir === 'deposit'
  const aHeld = vGoal.Holdings.filter((h) => h.Mine && h.Amount > 0)
  const firstOther = (sId) => String(aWallets.find((w) => String(w.WalletId) !== String(sId))?.WalletId ?? '')
  const sStart = bDeposit ? String(aWallets[0]?.WalletId ?? '') : String(aHeld[0]?.WalletId ?? '')
  const [sFrom, setFrom] = useState(sStart)
  const [sTo, setTo] = useState(firstOther(sStart))
  const [sMode, setMode] = useState('MOVE')
  const [sCat, setCat] = useState('')
  const [sAmount, setAmount] = useState('')
  const [sNote, setNote] = useState('')
  const [sDate, setDate] = useState(todayWib())
  const [bBusy, setBusy] = useState(false)

  async function submit(e) {
    e.preventDefault()
    setBusy(true)
    try {
      await apiFetch(`/goals/${vGoal.GoalId}/${sDir}`, {
        sMethod: 'POST',
        vBody: {
          walletId: Number(sFrom) || null,
          toWalletId: bDeposit || sMode === 'MOVE' ? Number(sTo) || null : null,
          mode: bDeposit ? null : sMode,
          categoryId: !bDeposit && sMode === 'SPENT' ? Number(sCat) || null : null,
          amount: sAmount || '0',
          date: sDate,
          note: sNote,
        },
      })
      toast.success(bDeposit ? 'Deposit saved' : 'Withdrawal saved')
      onDone()
    } catch (vErr) {
      toast.error(vErr.message)
      setBusy(false)
    }
  }

  if (aWallets.length < 2 && bDeposit)
    return <p className="mt-2 text-sm text-warning">You need at least 2 cash / bank / e-wallet wallets: one to pay from, one to keep the savings in.</p>
  if (!bDeposit && aHeld.length === 0)
    return <p className="mt-2 text-sm text-slate-500">None of this goal&apos;s money is kept in your wallets.</p>

  const nAmount = Number(sAmount || 0)
  const vFromW = aWallets.find((w) => String(w.WalletId) === sFrom)
  const vHeld = aHeld.find((h) => String(h.WalletId) === sFrom)
  const aToOpts = aWallets.filter((w) => String(w.WalletId) !== sFrom).map((w) => [w.WalletId, `${w.Name} (${formatRp(w.Balance)})`])
  const changeFrom = (v) => {
    setFrom(v)
    if (v === sTo) setTo(firstOther(v))
  }

  // ---- Setor ----
  let sAmountHint = ''
  let nSuggest = null
  let sFromHint = ''
  let sFromCls = 'text-slate-500'
  let bBlock = false
  if (bDeposit) {
    const nFreeW = Math.max(0, Number(vFromW?.Free ?? 0))
    const nFree = Math.max(0, Number(vOutlook?.FreeToSave ?? nFreeW))
    const nGoalPart = vGoal.SuggestedDeposit != null ? Number(vGoal.SuggestedDeposit) : null
    nSuggest = nGoalPart == null ? null : Math.floor(Math.max(0, Math.min(nGoalPart, nFreeW, nFree)))
    const sShare = vGoal.MySharePct != null ? ` (your ${vGoal.MySharePct}%)` : ''
    if (nGoalPart == null) sAmountHint = 'No deadline, so no monthly suggestion'
    else if (nGoalPart <= 0) sAmountHint = `Your part this period${sShare} is already covered`
    else {
      sAmountHint = `Your part this period${sShare}: ${formatRp(vGoal.MyDueThisPeriod)} · deposited ${formatRp(vGoal.MySavedThisPeriod)}`
      if (nSuggest < Math.floor(nGoalPart))
        sAmountHint += nSuggest === 0 ? ' · nothing suggested now' : nFreeW <= nFree ? ` · limited to what ${vFromW?.Name} has free` : ' · limited so bills stay covered'
    }
    sFromHint = `Free ${formatRp(nFreeW)}${vFromW?.Reserved > 0 ? ` (${formatRp(vFromW.Reserved)} kept for goals)` : ''}`
    if (nAmount > nFreeW) {
      sFromHint = `Not enough: ${vFromW?.Name} only has ${formatRp(nFreeW)} free`
      sFromCls = 'text-danger'
      bBlock = true
    } else if (nAmount > nFree) {
      sFromHint = `This uses money needed for bills / recurring expenses (free to save ${formatRp(nFree)})`
      sFromCls = 'text-warning'
    }
  } else {
    const nHeld = Number(vHeld?.Amount ?? 0)
    sFromHint = `This goal has ${formatRp(nHeld)} here`
    if (nAmount > nHeld) {
      sFromHint = `Only ${formatRp(nHeld)} of this goal is kept in ${vHeld?.Wallet}`
      sFromCls = 'text-danger'
      bBlock = true
    }
  }

  const aFromOpts = bDeposit
    ? aWallets.map((w) => [w.WalletId, `${w.Name} (${formatRp(w.Balance)})`])
    : aHeld.map((h) => [h.WalletId, `${h.Wallet} (goal ${formatRp(h.Amount)})`])

  return (
    <form onSubmit={submit} noValidate className="mt-3 space-y-3 rounded-xl border border-slate-200 bg-surface p-3">
      {bDeposit && <OutlookBox vOutlook={vOutlook} />}
      <div className="grid gap-3 sm:grid-cols-2">
        <WalletSelect sLabel={bDeposit ? 'From wallet' : 'Take from (where it is kept)'} sValue={sFrom} onChange={changeFrom} aOptions={aFromOpts} sHint={sFromHint} sHintCls={sFromCls} />
        {bDeposit && <WalletSelect sLabel="Keep the savings in" sValue={sTo} onChange={setTo} aOptions={aToOpts} sHint="e.g. a separate savings account, or Cash" />}
        {!bDeposit && (
          <div>
            <span className="text-sm font-medium text-slate-700">What happens to the money</span>
            <div className="mt-1 space-y-1">
              {aMODES.map(([k, sLabel, sDesc]) => (
                <label key={k} className="flex items-start gap-2 text-sm">
                  <input type="radio" name={`mode-${vGoal.GoalId}`} checked={sMode === k} onChange={() => setMode(k)} className="mt-1" />
                  <span>
                    {sLabel}
                    <span className="block text-xs text-slate-500">{sDesc}</span>
                  </span>
                </label>
              ))}
            </div>
          </div>
        )}
        {!bDeposit && sMode === 'MOVE' && <WalletSelect sLabel="To wallet" sValue={sTo} onChange={setTo} aOptions={aToOpts} />}
        {!bDeposit && sMode === 'SPENT' && (
          <WalletSelect
            sLabel="Expense category"
            sValue={sCat}
            onChange={setCat}
            aOptions={[['', 'Choose…'], ...aCategories.map((c) => [c.CategoryId, c.Name])]}
            sHint="Shown in Income & Expense as “From savings”"
          />
        )}
        <MoneyInput
          sLabel={bDeposit ? 'Deposit amount' : 'Withdraw amount'}
          sValue={sAmount}
          onChange={setAmount}
          placeholder={nSuggest > 0 ? `Suggested ${formatRp(nSuggest).replace('Rp ', '')}` : ''}
          sHint={sAmountHint}
        />
        <FormField sLabel="Date" type="date" value={sDate} max={todayWib()} onChange={(e) => setDate(e.target.value)} />
        <FormField sLabel="Note (optional)" value={sNote} maxLength={200} onChange={(e) => setNote(e.target.value)} />
      </div>
      <div className="flex flex-wrap gap-2">
        {nSuggest > 0 && !sAmount && (
          <button type="button" onClick={() => setAmount(String(nSuggest))} className="rounded-lg border border-accent px-3 py-2 text-sm text-accent">
            Use suggestion
          </button>
        )}
        {!bDeposit && vHeld && !sAmount && (
          <button type="button" onClick={() => setAmount(String(vHeld.Amount))} className="rounded-lg border border-slate-300 px-3 py-2 text-sm">
            All {formatRp(vHeld.Amount)}
          </button>
        )}
        <button type="submit" disabled={bBusy || bBlock} className="rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">
          {bBusy ? 'Saving…' : 'Save'}
        </button>
        <button type="button" onClick={onCancel} className="rounded-lg border border-slate-300 px-4 py-2 text-sm">
          Cancel
        </button>
      </div>
    </form>
  )
}
