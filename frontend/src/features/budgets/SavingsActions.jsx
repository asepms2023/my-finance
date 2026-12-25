// =========================
// DUA AKSI TABUNGAN DI BUDGETS (periode berjalan, milik sendiri)
// 1) MoveLeftover: sisa jatah belanja periode lalu -> % ditabung (dibagi ke goal) + % ditambah ke jatah belanja
//    periode ini; sisanya tetap di dompet.
// 2) DepositTarget: setor sisa target tabungan periode ini ke goal (dibagi otomatis menurut urgensi).
// =========================
import { useEffect, useState } from 'react'
import { apiFetch } from '../../shared/api.service.js'
import { Collapsible } from '../../shared/Collapsible.jsx'
import { formatRp } from '../../shared/money.js'
import { useToast } from '../../shared/Toast.jsx'
import SaveToGoals from './SaveToGoals.jsx'

const sINPUT = 'w-20 rounded-lg border border-slate-300 bg-white px-2 py-2 text-right text-sm'
const pct = (v) => Math.max(0, Math.min(100, Number(v) || 0))

export function MoveLeftover({ sPeriod, nRev, onDone }) {
  const toast = useToast()
  const [v, setV] = useState(null)
  const [nSave, setSave] = useState(50)
  const [nSpend, setSpend] = useState(50)
  const [bBusy, setBusy] = useState(false)

  useEffect(() => {
    apiFetch(`/budgets/${sPeriod}/leftover`)
      .then(setV)
      .catch(() => setV(null))
  }, [sPeriod, nRev])

  if (!v) return null
  // Tidak ada yang bisa dipindahkan: kartu tetap tampil dengan alasannya (bukan hilang diam-diam)
  if (v.Status === 'NOT_AVAILABLE' || v.Available <= 0) {
    const nOver = Number(v.Spent) - Number(v.Cap)
    const sWhy =
      v.Status === 'NOT_AVAILABLE'
        ? 'available once your first period after go-live has finished'
        : Number(v.Leftover) <= 0
          ? nOver > 0
            ? `${v.FromLabel} went over the limit by ${formatRp(nOver)}`
            : `${v.FromLabel} used the whole limit`
          : `all ${formatRp(v.Leftover)} from ${v.FromLabel} has already been moved`
    return (
      <Collapsible sTitle="Leftover from last period: Rp 0" sSub={sWhy} className="text-sm">
        <p className="text-sm text-slate-500">Nothing to move this period.</p>
      </Collapsible>
    )
  }
  const nAvail = v.Available
  const bBad = nSave + nSpend > 100
  const nSaveAmt = bBad ? 0 : Math.floor((nAvail * nSave) / 100)
  const nSpendAmt = bBad ? 0 : Math.floor((nAvail * nSpend) / 100)
  const nKeep = nAvail - nSaveAmt - nSpendAmt

  async function send(vSave) {
    setBusy(true)
    try {
      await apiFetch(`/budgets/${sPeriod}/leftover`, {
        sMethod: 'POST',
        vBody: { carry: String(nSpendAmt), items: vSave?.items || [], fromWalletId: vSave?.fromWalletId, toWalletId: vSave?.toWalletId },
      })
      toast.success('Leftover moved')
      onDone()
    } catch (e) {
      toast.error(e.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Collapsible
      sTitle={`Leftover from last period: ${formatRp(nAvail)}`}
      sSub={`${v.FromLabel} · limit ${formatRp(v.Cap)} − spent ${formatRp(v.Spent)}${v.Saved + v.Carried > 0 ? ` · ${formatRp(v.Saved + v.Carried)} already moved` : ''}`}
      className="text-sm"
    >
      {v.Status === 'PLAN_NOT_SAVED' ? (
        <p className="text-sm text-warning">Save this period&apos;s plan first, then come back here.</p>
      ) : (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <label className="flex items-center gap-2">
              <span className="text-slate-700">Save</span>
              <input type="number" min={0} max={100} value={nSave} onChange={(e) => setSave(pct(e.target.value))} className={sINPUT} aria-label="Percent to save" />
              <span className="text-slate-500">% = {formatRp(nSaveAmt)}</span>
            </label>
            <label className="flex items-center gap-2">
              <span className="text-slate-700">Add to this period&apos;s spending</span>
              <input type="number" min={0} max={100} value={nSpend} onChange={(e) => setSpend(pct(e.target.value))} className={sINPUT} aria-label="Percent to spend" />
              <span className="text-slate-500">% = {formatRp(nSpendAmt)}</span>
            </label>
          </div>
          {bBad ? (
            <p className="text-xs text-danger">Save % + spending % can be at most 100%.</p>
          ) : (
            nKeep > 0 && <p className="text-xs text-slate-500">{formatRp(nKeep)} is not moved and stays in your wallets.</p>
          )}
          {nSaveAmt > 0 ? (
            <SaveToGoals nAmount={nSaveAmt} sSubmitLabel={`Save ${formatRp(nSaveAmt)}${nSpendAmt > 0 ? ` & add ${formatRp(nSpendAmt)} to spending` : ''}`} fnSubmit={send} bBusy={bBusy} />
          ) : (
            nSpendAmt > 0 && (
              <button type="button" disabled={bBusy || bBad} onClick={() => send(null)} className="rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">
                {bBusy ? 'Saving…' : `Add ${formatRp(nSpendAmt)} to this period's spending`}
              </button>
            )
          )}
        </div>
      )}
    </Collapsible>
  )
}

export function DepositTarget({ nTarget, nDeposited, onDone }) {
  const toast = useToast()
  const [bBusy, setBusy] = useState(false)
  const nLeft = Math.max(0, nTarget - nDeposited)
  if (nLeft <= 0) {
    const sWhy =
      nTarget <= 0
        ? 'no savings target this period'
        : `target reached: ${formatRp(nDeposited)} deposited of ${formatRp(nTarget)}`
    return (
      <Collapsible sTitle="Put savings into goals: nothing left" sSub={sWhy} className="text-sm">
        <p className="text-sm text-slate-500">
          {nTarget <= 0 ? 'Set a savings target in the plan below.' : 'You can still deposit more from Savings Goals.'}
        </p>
      </Collapsible>
    )
  }

  async function send(vSave) {
    setBusy(true)
    try {
      await apiFetch('/goals/deposit-many', { sMethod: 'POST', vBody: { ...vSave, note: 'Savings target' } })
      toast.success('Deposited to goals')
      onDone()
    } catch (e) {
      toast.error(e.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Collapsible sTitle={`Put savings into goals: ${formatRp(nLeft)} left of this period's target`} sSub="split across your goals by urgency" className="text-sm">
      <SaveToGoals nAmount={nLeft} sSubmitLabel="Deposit to goals" fnSubmit={send} bBusy={bBusy} />
    </Collapsible>
  )
}
