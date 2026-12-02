// Form split bill: total, porsi saya (default 50%), cara bayar (masing-masing / saya bayar penuh)
import { useRef, useState } from 'react'
import { apiFetch } from '../../shared/api.service.js'
import { todayWib } from '../../shared/dates.js'
import FormField from '../../shared/FormField.jsx'
import MoneyInput from '../../shared/MoneyInput.jsx'
import { formatRp } from '../../shared/money.js'
import { useToast } from '../../shared/Toast.jsx'
import { useWalletCover } from '../../shared/WalletCover.jsx'

const sSELECT = 'mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5'

export default function SplitForm({ vOptions, sPartner, vItem, sDefaultDate, onSaved, onCancel }) {
  const toast = useToast()
  const [vF, setF] = useState(() =>
    vItem
      ? {
          mode: vItem.Mode,
          date: vItem.Date,
          total: String(vItem.Total),
          myShare: String(vItem.CreatorShare),
          categoryId: String(vItem.CategoryId),
          walletId: String(vItem.WalletId),
          note: vItem.Note || '',
        }
      : {
          mode: 'ONEPAYS',
          date: sDefaultDate || todayWib(),
          total: '',
          myShare: '',
          categoryId: '',
          walletId: vOptions.Wallets[0] ? String(vOptions.Wallets[0].WalletId) : '',
          note: '',
        },
  )
  const [bAutoHalf, setAutoHalf] = useState(!vItem)
  const [bBusy, setBusy] = useState(false)
  const set = (k) => (v) => setF((o) => ({ ...o, [k]: v?.target ? v.target.value : v }))
  const nTotal = Number(vF.total || 0)
  const nMine = Number(vF.myShare || 0)
  const nPartner = nTotal - nMine
  const bBad = vF.myShare !== '' && (nMine < 0 || nMine > nTotal)
  // uang yang keluar dari dompet saya harus cukup (split tidak bisa dibagi ke beberapa dompet)
  const nOut = vF.mode === 'ONEPAYS' ? nTotal : nMine
  const nOld = vItem && String(vItem.WalletId) === vF.walletId ? Number(vItem.Mode === 'ONEPAYS' ? vItem.Total : vItem.CreatorShare) : 0
  const vCover = useWalletCover({ aWallets: vOptions.Wallets, sMainId: vF.walletId, nTotal: nOut, nRelease: nOld, bAllowParts: false })

  function setTotal(v) {
    setF((o) => ({ ...o, total: v, myShare: bAutoHalf ? String(Math.round(Number(v || 0) / 2)) : o.myShare }))
  }

  const bSending = useRef(false) // cegah klik ganda

  async function submit(e) {
    e.preventDefault()
    if (bSending.current) return
    bSending.current = true
    setBusy(true)
    try {
      const vRes = await apiFetch(vItem ? `/splits/${vItem.SplitId}` : '/splits', {
        sMethod: vItem ? 'PUT' : 'POST',
        vBody: { ...vF, total: vF.total || '0', myShare: vF.myShare || '0', categoryId: Number(vF.categoryId) || null, walletId: Number(vF.walletId) || null },
      })
      toast.success(vItem ? 'Split bill updated' : 'Split bill saved')
      vRes?.Warnings?.forEach((s) => toast.info(s))
      onSaved()
    } catch (vErr) {
      toast.error(vErr.message)
      bSending.current = false
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-3 rounded-xl border border-slate-200 bg-surface p-4">
      <p className="text-sm font-semibold text-primary">{vItem ? 'Edit split bill' : `Split a bill with ${sPartner}`}</p>
      <div className="flex gap-2">
        {[
          ['ONEPAYS', 'I paid the full bill', `${sPartner}'s share becomes money ${sPartner} owes you`],
          ['EACH', 'Each pays own share', `${sPartner} confirms and pays from their own wallet`],
        ].map(([k, s, sDesc]) => (
          <button
            key={k}
            type="button"
            disabled={Boolean(vItem)}
            onClick={() => setF((o) => ({ ...o, mode: k }))}
            className={`flex-1 rounded-lg px-3 py-2 text-left text-sm disabled:opacity-70 ${
              vF.mode === k ? 'bg-primary text-white' : 'border border-slate-300 bg-white text-slate-600'
            }`}
          >
            <span className="block font-semibold">{s}</span>
            <span className={`block text-xs ${vF.mode === k ? 'text-slate-200' : 'text-slate-500'}`}>{sDesc}</span>
          </button>
        ))}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <MoneyInput sLabel="Total bill" sValue={vF.total} onChange={setTotal} />
        <MoneyInput
          sLabel="My share"
          sValue={vF.myShare}
          onChange={(v) => (setAutoHalf(false), set('myShare')(v))}
          sHint={bBad ? 'Must be between 0 and the total' : `${sPartner}'s share: ${formatRp(Math.max(0, nPartner))}`}
        />
        <label className="block">
          <span className="text-sm font-medium text-slate-700">{vF.mode === 'ONEPAYS' ? 'Paid from' : 'My share paid from'}</span>
          <select value={vF.walletId} onChange={set('walletId')} className={sSELECT}>
            {vOptions.Wallets.map((w) => (
              <option key={w.WalletId} value={w.WalletId}>
                {w.Name} ({formatRp(w.Balance)})
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="text-sm font-medium text-slate-700">Category</span>
          <select value={vF.categoryId} onChange={set('categoryId')} className={sSELECT}>
            <option value="">Choose…</option>
            {vOptions.Categories.filter((c) => c.Type === 'EXPENSE').map((c) => (
              <option key={c.CategoryId} value={c.CategoryId}>
                {c.Name}
              </option>
            ))}
          </select>
        </label>
        <FormField sLabel="Date" type="date" value={vF.date} max={todayWib()} onChange={set('date')} />
        <FormField sLabel="Note (optional)" value={vF.note} maxLength={200} onChange={set('note')} />
      </div>
      {nTotal > 0 && !bBad && (
        <p className="text-xs text-slate-600">
          {vF.mode === 'ONEPAYS'
            ? `Your wallet −${formatRp(nTotal)}: your expense ${formatRp(nMine)} + ${formatRp(nPartner)} paid for ${sPartner} (to be paid back, not your expense).`
            : `Your expense ${formatRp(nMine)} now. ${sPartner} gets a request for ${formatRp(nPartner)}.`}
        </p>
      )}
      {vCover.node}
      <div className="flex gap-2">
        {vCover.bOk && (
          <button type="submit" disabled={bBusy || bBad} className="rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">
            {bBusy ? 'Saving…' : 'Save'}
          </button>
        )}
        <button type="button" onClick={onCancel} className="rounded-lg border border-slate-300 px-4 py-2 text-sm">
          Cancel
        </button>
      </div>
    </form>
  )
}
