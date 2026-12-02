// Langkah 2: cocokkan saldo. Isi saldo ASLI sekarang (lihat di aplikasi bank / e-wallet / dompet), aplikasi
// langsung menunjukkan selisihnya. Dompet pasangan hanya bisa dilihat statusnya.
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { apiFetch } from '../../shared/api.service.js'
import { formatRp } from '../../shared/money.js'
import MoneyInput from '../../shared/MoneyInput.jsx'
import { useToast } from '../../shared/Toast.jsx'

function DiffBadge({ r }) {
  if (r.Status === 'NOT_CHECKED') return <span className="text-xs text-slate-400">not checked</span>
  if (r.Status === 'MATCH') return <span className="rounded-full bg-green-50 px-2 py-0.5 text-xs font-semibold text-success">✓ matches</span>
  return (
    <span className="rounded-full bg-amber-50 px-2 py-0.5 text-xs font-semibold text-warning">
      real is {formatRp(Math.abs(r.Diff))} {r.Diff > 0 ? 'more' : 'less'}
    </span>
  )
}

export default function ReconcileCard({ sCode, vRec, onSaved }) {
  const toast = useToast()
  const [vInput, setInput] = useState({})
  const [bBusy, setBusy] = useState(false)
  const aMine = vRec.Rows.filter((r) => r.Mine)
  const aOther = vRec.Rows.filter((r) => !r.Mine)
  const bDirty = Object.values(vInput).some((s) => s !== '' && s !== undefined)

  async function save() {
    setBusy(true)
    try {
      const rows = Object.entries(vInput)
        .filter(([, s]) => s !== '' && s !== undefined)
        .map(([k, s]) => ({ walletId: Number(k), real: s }))
      await apiFetch(`/closing/${sCode}/reconcile`, { sMethod: 'PUT', vBody: { rows } })
      toast.success('Balances saved')
      setInput({})
      onSaved()
    } catch (e) {
      toast.error(e.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-3">
      <p className="text-sm text-slate-600">
        Open your bank / e-wallet app and type the balance you see <b>right now</b>. If it doesn&apos;t match, a
        transaction is probably missing — <Link to="/transactions" className="text-accent">record it</Link> and the
        difference updates by itself.
      </p>
      <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
        {aMine.map((r) => (
          <div key={r.WalletId} className="grid grid-cols-1 items-center gap-2 p-3 sm:grid-cols-[1fr_10rem_12rem]">
            <div>
              <p className="font-medium text-slate-800">
                {r.Wallet} <span className="text-xs font-normal text-slate-400">{r.Type.toLowerCase()}</span>
              </p>
              <p className="text-xs text-slate-500">
                In app: {formatRp(r.App)}
                {r.Real != null && ` · you entered ${formatRp(r.Real)}`}
              </p>
            </div>
            <DiffBadge r={r} />
            <MoneyInput
              aria-label={`Real balance of ${r.Wallet}`}
              sValue={vInput[r.WalletId] ?? ''}
              onChange={(s) => setInput((v) => ({ ...v, [r.WalletId]: s }))}
              bAllowNegative={r.Type === 'CREDIT'}
              placeholder={r.Type === 'CREDIT' ? 'bill as minus' : 'real balance'}
            />
          </div>
        ))}
      </div>
      {aMine.length > 0 && (
        <button
          type="button"
          onClick={save}
          disabled={!bDirty || bBusy}
          className="rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
        >
          {bBusy ? 'Saving…' : 'Save & compare'}
        </button>
      )}
      {aOther.length > 0 && (
        <div className="rounded-xl bg-surface p-3 text-sm">
          <p className="mb-1 text-xs font-semibold text-slate-500">{aOther[0].Owner}&apos;s wallets (checked by {aOther[0].Owner})</p>
          {aOther.map((r) => (
            <p key={r.WalletId} className="flex items-center gap-2 py-0.5">
              <span className="flex-1 text-slate-600">{r.Wallet}</span>
              <DiffBadge r={r} />
            </p>
          ))}
        </div>
      )}
    </div>
  )
}
