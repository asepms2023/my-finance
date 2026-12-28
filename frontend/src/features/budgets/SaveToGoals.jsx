// =========================
// SETOR KE BEBERAPA GOAL SEKALIGUS (dipakai "Put savings into goals" & "Move leftover")
// Usulan dari /goals/allocate: porsi "Urgent goals" (default 70%, diingat per browser) untuk goal ber-deadline &
// Dana Darurat yang belum penuh (sesuai kebutuhan bulan ini), sisanya ke goal santai (sesuai sisa target).
// Nominal per goal bisa diubah; goal lain otomatis menyesuaikan agar total tetap sama.
// =========================
import { useEffect, useState } from 'react'
import { apiFetch } from '../../shared/api.service.js'
import MoneyInput from '../../shared/MoneyInput.jsx'
import { formatRp } from '../../shared/money.js'
import { t as tr } from '../../i18n/index.js'
import SmartSelect from '../../shared/SmartSelect.jsx'

const sPCT_KEY = 'myf-urgent-pct'
const sINPUT = 'input input-sm'

function readPct() {
  try {
    const n = Number(window.localStorage.getItem(sPCT_KEY))
    return Number.isFinite(n) && n >= 0 && n <= 100 && window.localStorage.getItem(sPCT_KEY) !== null ? n : 70
  } catch {
    return 70
  }
}

// Ubah satu goal; goal lain yang tidak dikunci menyesuaikan (sebanding usulan awal, maks. sisa targetnya)
function rebalance(aRows, vAmt, iChanged, nTotal, vLocked) {
  const vNext = { ...vAmt }
  const nFixed = aRows.filter((r) => vLocked[r.GoalId] || r.GoalId === iChanged).reduce((n, r) => n + (vNext[r.GoalId] || 0), 0)
  const aFree = aRows.filter((r) => !vLocked[r.GoalId] && r.GoalId !== iChanged)
  let nLeft = Math.max(0, nTotal - nFixed)
  const nW = aFree.reduce((n, r) => n + (r.Amount || 0), 0)
  aFree.forEach((r) => {
    const nGive = nW > 0 ? Math.floor((nLeft * (r.Amount || 0)) / nW) : 0
    vNext[r.GoalId] = Math.min(nGive, r.Remaining)
  })
  const nGap = nLeft - aFree.reduce((n, r) => n + vNext[r.GoalId], 0)
  const vBig = aFree.filter((r) => vNext[r.GoalId] + nGap <= r.Remaining).sort((a, b) => vNext[b.GoalId] - vNext[a.GoalId])[0]
  if (vBig && nGap > 0 && nW > 0) vNext[vBig.GoalId] += nGap
  return vNext
}

export default function SaveToGoals({ nAmount, sSubmitLabel, fnSubmit, bBusy }) {
  const [nPct, setPctState] = useState(readPct)
  const [vData, setData] = useState(null)
  const [vAmt, setAmt] = useState({})
  const [vLocked, setLocked] = useState({})
  const [sFrom, setFrom] = useState('')
  const [sTo, setTo] = useState('')
  const [sError, setError] = useState('')

  useEffect(() => {
    let bLive = true
    if (nAmount <= 0) return undefined
    const t = setTimeout(() => {
      apiFetch('/goals/allocate', { sMethod: 'POST', vBody: { amount: String(nAmount), urgentPct: nPct } })
        .then((d) => {
          if (!bLive) return
          setData(d)
          setAmt(Object.fromEntries(d.Rows.map((r) => [r.GoalId, r.Amount])))
          setLocked({})
          setError('')
          const aW = d.Wallets
          setFrom((s) => s || String([...aW].sort((a, b) => b.Free - a.Free)[0]?.WalletId ?? ''))
        })
        .catch((e) => bLive && setError(e.message))
    }, 250)
    return () => {
      bLive = false
      clearTimeout(t)
    }
  }, [nAmount, nPct])

  const setPct = (n) => {
    const v = Math.max(0, Math.min(100, Number(n) || 0))
    setPctState(v)
    try {
      window.localStorage.setItem(sPCT_KEY, String(v))
    } catch {
      // penyimpanan browser tidak tersedia
    }
  }

  if (nAmount <= 0) return null
  if (sError) return <p className="text-sm text-danger">{sError}</p>
  if (!vData) return <p className="text-sm text-muted">{tr('workingOutTheSplit')}</p>
  if (vData.Rows.length === 0)
    return <p className="text-sm text-muted">{tr('noActiveGoalsToFillAdd')}</p>

  // dompet penyimpan: pilihan user, atau default dompet non-tunai lain selain dompet asal
  const aOther = vData.Wallets.filter((w) => String(w.WalletId) !== sFrom)
  const sKeep = aOther.some((w) => String(w.WalletId) === sTo)
    ? sTo
    : String((aOther.find((w) => w.Type === 'CASHLESS') || aOther[0])?.WalletId ?? '')
  const nTotal = vData.Rows.reduce((n, r) => n + (vAmt[r.GoalId] || 0), 0)
  const vFromW = vData.Wallets.find((w) => String(w.WalletId) === sFrom)
  const bOver = nTotal > nAmount
  const bNoFree = vFromW && nTotal > vFromW.Free
  const change = (r, sRaw) => {
    const n = Math.min(Number(sRaw || 0), r.Remaining)
    setLocked({ ...vLocked, [r.GoalId]: true })
    setAmt(rebalance(vData.Rows, { ...vAmt, [r.GoalId]: n }, r.GoalId, nAmount, vLocked))
  }

  return (
    <div className="space-y-3">
      <label className="flex flex-wrap items-center gap-2 text-sm">
        <span className="text-body">{tr('urgentGoalsGet')}</span>
        <input
          type="number"
          min={0}
          max={100}
          value={nPct}
          onChange={(e) => setPct(e.target.value)}
          className={`${sINPUT} w-20 text-right`}
          aria-label={tr('urgentGoalsPercent')}
        />
        <span className="text-muted">{tr('theRestGoesToGoalsWithout')}</span>
      </label>

      <ul className="divide-y divide-line rounded-xl border border-line">
        {vData.Rows.map((r) => (
          <li key={r.GoalId} className="flex flex-wrap items-center gap-2 px-3 py-2">
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium text-body">{r.Name}</p>
              <p className="text-xs text-muted">
                {r.Group === 'urgent' ? (
                  <span className="text-warning">{r.Emergency && !r.Deadline ? tr('emergencyFund2') : tr('dueDeadline', { deadline: r.Deadline })}</span>
                ) : (
                  tr('noDeadline')
                )}
                {r.Group === 'urgent' && tr('needsV1ThisMonth', { v1: formatRp(r.Need) })} · {formatRp(r.Remaining)} {tr('toGo')}
              </p>
            </div>
            <div className="w-32 sm:w-40">
              <MoneyInput sValue={String(vAmt[r.GoalId] ?? 0)} onChange={(s) => change(r, s)} aria-label={tr('amountForName', { name: r.Name })} />
            </div>
          </li>
        ))}
      </ul>

      <p className={`text-sm ${bOver ? 'text-danger' : 'text-muted'}`}>
        {tr('total')} {formatRp(nTotal)} {tr('of')} {formatRp(nAmount)}
        {nTotal < nAmount && tr('v1StaysInYourWallet', { v1: formatRp(nAmount - nTotal) })}
        {bOver && tr('moreThanTheAmountToSave')}
      </p>

      <div className="grid gap-2 sm:grid-cols-2">
        <label className="text-sm">
          <span className="text-body">{tr('takeFrom')}</span>
          <SmartSelect value={sFrom} onChange={(e) => setFrom(e.target.value)} className={`${sINPUT} mt-1 w-full`}>
            {vData.Wallets.map((w) => (
              <option key={w.WalletId} value={w.WalletId}>
                {w.Name} {tr('free')} {formatRp(w.Free)})
              </option>
            ))}
          </SmartSelect>
        </label>
        <label className="text-sm">
          <span className="text-body">{tr('keepTheSavingsIn')}</span>
          <SmartSelect value={sKeep} onChange={(e) => setTo(e.target.value)} className={`${sINPUT} mt-1 w-full`}>
            {aOther.map((w) => (
              <option key={w.WalletId} value={w.WalletId}>
                {w.Name}
              </option>
            ))}
          </SmartSelect>
        </label>
      </div>
      {bNoFree && <p className="text-xs text-danger">{vFromW.Name} {tr('onlyHas')} {formatRp(vFromW.Free)} {tr('free2')}</p>}

      <button
        type="button"
        disabled={bBusy || nTotal <= 0 || bOver || bNoFree || !sKeep}
        onClick={() =>
          fnSubmit({
            items: vData.Rows.filter((r) => (vAmt[r.GoalId] || 0) > 0).map((r) => ({ goalId: r.GoalId, amount: String(vAmt[r.GoalId]) })),
            fromWalletId: Number(sFrom),
            toWalletId: Number(sKeep),
          })
        }
        className="btn btn-primary"
      >
        {bBusy ? tr('saving') : sSubmitLabel}
      </button>
    </div>
  )
}
