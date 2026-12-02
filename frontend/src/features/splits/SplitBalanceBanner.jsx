// Saldo antar pasangan dari split bill (Formula I.4)
// - Yang berhutang: tombol Settle up
// - Yang menalangi: "Write off" = relakan sebagian/seluruh sisa (menjadi expense sendiri, expense pasangan berkurang)
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { apiFetch } from '../../shared/api.service.js'
import MoneyInput from '../../shared/MoneyInput.jsx'
import { formatRp } from '../../shared/money.js'
import { useToast } from '../../shared/Toast.jsx'

function WriteOff({ vBalance, onDone }) {
  const toast = useToast()
  const [bOpen, setOpen] = useState(false)
  const [sAmount, setAmount] = useState(String(vBalance.Amount))
  const [bBusy, setBusy] = useState(false)
  const nAmount = Number(sAmount || 0)
  async function submit(e) {
    e.preventDefault()
    setBusy(true)
    try {
      await apiFetch('/splits/write-off', { sMethod: 'POST', vBody: { amount: sAmount || '0' } })
      toast.success(`${formatRp(nAmount)} written off`)
      setOpen(false)
      onDone()
    } catch (vErr) {
      toast.error(vErr.message)
    } finally {
      setBusy(false)
    }
  }
  if (!bOpen)
    return (
      <button type="button" onClick={() => setOpen(true)} className="rounded-lg border border-accent bg-white px-3 py-1.5 text-xs font-semibold text-accent">
        Write off…
      </button>
    )
  return (
    <form onSubmit={submit} noValidate className="mt-2 w-full space-y-2 rounded-lg bg-white p-3 text-slate-700">
      <p className="text-xs">
        Treat part of what {vBalance.PartnerName} owes as settled. That amount moves from {vBalance.PartnerName}&apos;s expense to
        yours, and no money moves.
      </p>
      <div className="flex flex-wrap items-end gap-2">
        <div className="w-44">
          <MoneyInput sValue={sAmount} onChange={setAmount} aria-label="Amount to write off" />
        </div>
        <button type="submit" disabled={bBusy || nAmount <= 0 || nAmount > vBalance.Amount} className="rounded-lg bg-accent px-3 py-2 text-xs font-semibold text-white disabled:opacity-50">
          {bBusy ? 'Saving…' : `Write off ${formatRp(nAmount)}`}
        </button>
        <button type="button" onClick={() => setOpen(false)} className="rounded-lg border border-slate-300 px-3 py-2 text-xs">
          Cancel
        </button>
      </div>
      {nAmount > vBalance.Amount && <p className="text-xs text-danger">Max {formatRp(vBalance.Amount)}</p>}
    </form>
  )
}

export default function SplitBalanceBanner({ vBalance, onSettle, onChanged }) {
  if (!vBalance || vBalance.Direction === 'SETTLED') return null
  const bIOwe = vBalance.Direction === 'I_OWE'
  return (
    <div className={`flex flex-wrap items-center gap-3 rounded-xl p-3 text-sm ${bIOwe ? 'bg-amber-50 text-warning' : 'bg-blue-50 text-accent'}`}>
      <span className="flex-1">
        <b>{vBalance.Text}</b> <span className="text-xs text-slate-500">from split bills</span>
      </span>
      {bIOwe &&
        (onSettle ? (
          <button type="button" onClick={() => onSettle(vBalance.Amount)} className="rounded-lg bg-warning px-3 py-1.5 text-xs font-semibold text-white">
            Settle up {formatRp(vBalance.Amount)}
          </button>
        ) : (
          <Link to="/transfers?settle=1" className="rounded-lg bg-warning px-3 py-1.5 text-xs font-semibold text-white">
            Settle up
          </Link>
        ))}
      {!bIOwe && onChanged && <WriteOff key={vBalance.Amount} vBalance={vBalance} onDone={onChanged} />}
    </div>
  )
}
