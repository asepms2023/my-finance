// Form Savings Goal (tambah / ubah)
import { useState } from 'react'
import { apiFetch } from '../../shared/api.service.js'
import FormField from '../../shared/FormField.jsx'
import MoneyInput from '../../shared/MoneyInput.jsx'
import { formatRp } from '../../shared/money.js'
import { useToast } from '../../shared/Toast.jsx'

export default function GoalForm({ vGoal, sPartnerName, bSetupDone, sGoLive, aWallets = [], vEFSuggest, onSaved, onCancel }) {
  const toast = useToast()
  const [vF, setF] = useState(() =>
    vGoal
      ? {
          name: vGoal.Name,
          scope: vGoal.Scope,
          target: String(vGoal.Target),
          deadline: vGoal.Deadline || '',
          mySharePct: String(vGoal.MySharePct ?? 50),
          emergency: vGoal.Emergency,
          note: vGoal.Note || '',
          initialBalance: '',
        }
      : { name: '', scope: 'PERSONAL', target: '', deadline: '', mySharePct: '50', emergency: false, note: '', initialBalance: '', initialWalletId: '' },
  )
  const [bBusy, setBusy] = useState(false)
  // Saran target Dana Darurat: N bulan × (belanja rutin + cicilan); goal bersama memakai angka berdua
  const nSuggest = vEFSuggest ? Number(vF.scope === 'JOINT' ? vEFSuggest.TargetKita : vEFSuggest.TargetMine) || 0 : 0
  const nMonthly = vEFSuggest ? Number(vF.scope === 'JOINT' ? vEFSuggest.MonthlyKita : vEFSuggest.MonthlyMine) || 0 : 0
  const toggleEmergency = (e) => {
    const b = e.target.checked
    setF((o) => ({ ...o, emergency: b, target: b && !o.target && nSuggest > 0 ? String(nSuggest) : o.target }))
  }
  const set = (k) => (v) => setF((o) => ({ ...o, [k]: v?.target ? (v.target.type === 'checkbox' ? v.target.checked : v.target.value) : v }))

  async function submit(e) {
    e.preventDefault()
    setBusy(true)
    try {
      await apiFetch(vGoal ? `/goals/${vGoal.GoalId}` : '/goals', {
        sMethod: vGoal ? 'PUT' : 'POST',
        vBody: {
          name: vF.name,
          scope: vF.scope,
          target: vF.target || '0',
          deadline: vF.deadline || null,
          mySharePct: vF.scope === 'JOINT' ? Number(vF.mySharePct) : null,
          emergency: vF.emergency,
          note: vF.note,
          initialBalance: !vGoal && !bSetupDone && vF.initialBalance ? vF.initialBalance : null,
          initialWalletId: !vGoal && vF.initialBalance ? Number(vF.initialWalletId) || null : null,
        },
      })
      toast.success(vGoal ? 'Goal updated' : 'Goal created')
      onSaved()
    } catch (vErr) {
      toast.error(vErr.message)
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-3 rounded-xl border border-slate-200 bg-surface p-4">
      <h4 className="font-semibold text-primary">{vGoal ? 'Edit goal' : 'New goal'}</h4>
      {!vGoal && (
        <div className="flex gap-2">
          {[
            ['PERSONAL', 'Personal (only me)'],
            ['JOINT', `Joint (with ${sPartnerName || 'partner'})`],
          ].map(([k, s]) => (
            <button
              key={k}
              type="button"
              disabled={k === 'JOINT' && !sPartnerName}
              onClick={() => setF((o) => ({ ...o, scope: k }))}
              className={`flex-1 rounded-lg py-2 text-sm font-semibold ${
                vF.scope === k ? 'bg-primary text-white' : 'border border-slate-300 bg-white text-slate-600'
              }`}
            >
              {s}
            </button>
          ))}
        </div>
      )}
      <FormField sLabel="Goal name" value={vF.name} maxLength={50} onChange={set('name')} placeholder="e.g. Emergency Fund, Lebaran, Vehicle tax" />
      <div className="grid gap-3 sm:grid-cols-2">
        <MoneyInput sLabel="Target amount" sValue={vF.target} onChange={set('target')} />
        <FormField
          sLabel="Deadline (optional)"
          type="month"
          value={vF.deadline}
          onChange={set('deadline')}
          sHint="Used to calculate how much to save per month"
        />
      </div>
      {vF.scope === 'JOINT' && (
        <FormField
          sLabel={`My share of the target (%) — ${sPartnerName}: ${100 - (Number(vF.mySharePct) || 0)}%`}
          type="number"
          min={1}
          max={99}
          sHint="Each person needs 1-99%. If only one person saves, make it a personal goal."
          value={vF.mySharePct}
          onChange={set('mySharePct')}
        />
      )}
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={vF.emergency} onChange={toggleEmergency} className="h-4 w-4" />
        This is an Emergency Fund
      </label>
      {vF.emergency && (
        <p className="text-xs text-slate-600">
          {nSuggest > 0 ? (
            <>
              Suggested target {formatRp(nSuggest)} = {vEFSuggest.Months} months × {formatRp(nMonthly)} (everyday
              spending + installments per month).{' '}
              {String(nSuggest) !== vF.target && (
                <button type="button" onClick={() => setF((o) => ({ ...o, target: String(nSuggest) }))} className="font-semibold text-accent underline">
                  Use this
                </button>
              )}
            </>
          ) : (
            'A suggested target appears after 1 complete period of data.'
          )}
          <span className="block text-slate-500">Only for emergencies (job loss, illness, urgent repairs), not daily spending.</span>
        </p>
      )}
      {!vGoal && !bSetupDone && sGoLive && (
        <div className="grid gap-3 sm:grid-cols-2">
          <MoneyInput
            sLabel="Balance already saved before go-live (optional)"
            sValue={vF.initialBalance}
            onChange={set('initialBalance')}
            sHint={`Recorded on ${sGoLive}. It is already part of that wallet's initial balance, so no wallet changes.`}
          />
          {vF.initialBalance && (
            <label className="block">
              <span className="text-sm font-medium text-slate-700">Kept in wallet</span>
              <select value={vF.initialWalletId} onChange={set('initialWalletId')} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5">
                <option value="" disabled>Choose…</option>
                {aWallets.map((w) => (
                  <option key={w.WalletId} value={w.WalletId}>
                    {w.Name} (free {formatRp(w.Free)})
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
      )}
      <FormField sLabel="Note (optional)" value={vF.note} maxLength={200} onChange={set('note')} />
      <div className="flex gap-2">
        <button type="submit" disabled={bBusy} className="rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">
          {bBusy ? 'Saving…' : 'Save'}
        </button>
        <button type="button" onClick={onCancel} className="rounded-lg border border-slate-300 px-4 py-2 text-sm">
          Cancel
        </button>
      </div>
    </form>
  )
}
