// Form tambah/ubah Income & Expense
// - Kategori yang sering dipakai di atas
// - Dompet TIDAK dipilih otomatis: wajib dipilih setiap transaksi (dompet yang dipakai sering berganti)
// - "Save & add another": form tetap terbuka, tanggal & jenis tetap; nominal, kategori, dompet, catatan dikosongkan
// - Peringatan bila tanggal bukan hari ini atau di luar periode berjalan
import { useState } from 'react'
import { apiFetch } from '../../shared/api.service.js'
import CategorySelect from '../../shared/CategorySelect.jsx'
import { fmtDate, todayWib } from '../../shared/dates.js'
import FormField from '../../shared/FormField.jsx'
import MoneyInput from '../../shared/MoneyInput.jsx'
import { formatRp } from '../../shared/money.js'
import { useToast } from '../../shared/Toast.jsx'
import { useWalletCover } from '../../shared/WalletCover.jsx'

function daysAgo(sDate) {
  const nMs = new Date(`${todayWib()}T00:00:00`) - new Date(`${sDate}T00:00:00`)
  return Math.round(nMs / 86400000)
}

// Teks peringatan tanggal (kosong bila tanggal = hari ini)
function dateNote(sDate, vCur) {
  if (!sDate || sDate === todayWib()) return null
  if (vCur && (sDate < vCur.Start || sDate > vCur.End)) {
    return { sCls: 'text-warning font-semibold', sText: `${fmtDate(sDate, true)} is outside the current period (${fmtDate(vCur.Start)} – ${fmtDate(vCur.End)}).` }
  }
  const n = daysAgo(sDate)
  return { sCls: 'text-accent', sText: `${fmtDate(sDate, true)} · ${n === 1 ? 'yesterday' : `${n} days ago`}` }
}

export default function TransactionForm({ vOptions, vItem, sDefaultDate, sDefaultType = 'EXPENSE', onSaved, onSavedAnother, onCancel }) {
  const toast = useToast()
  const [vForm, setForm] = useState(() =>
    vItem
      ? {
          type: vItem.Type,
          date: vItem.Date,
          walletId: String(vItem.WalletId),
          categoryId: String(vItem.CategoryId),
          amount: String(vItem.Amount),
          note: vItem.Note || '',
          oneOff: Boolean(vItem.OneOff),
        }
      : {
          type: sDefaultType,
          date: sDefaultDate || todayWib(),
          walletId: '',
          categoryId: '',
          amount: '',
          note: '',
          oneOff: false,
        },
  )
  const [bBusy, setBusy] = useState(false)
  const [nRound, setRound] = useState(0) // naik setiap "Save & add another" -> kolom Amount fokus lagi
  const [nCount, setCount] = useState(0)
  const set = (sKey) => (vVal) => setForm((v) => ({ ...v, [sKey]: vVal?.target ? vVal.target.value : vVal }))
  const aCats = vOptions.Categories.filter((c) => c.Type === vForm.type)
  // Dompet tabungan: hanya untuk Income dan Expense kategori Bank Fee (biaya admin); belanja lain lewat Savings Goals
  const bFee = aCats.find((c) => String(c.CategoryId) === String(vForm.categoryId))?.Name === 'Bank Fee'
  const aWallets = vOptions.Wallets.filter(
    (w) => vForm.type === 'INCOME' || bFee || !w.IsSavings || String(w.WalletId) === String(vForm.walletId),
  )
  // Expense tidak boleh melebihi saldo dompet; sisanya boleh dari dompet lain (hanya saat tambah baru)
  const vCover = useWalletCover({
    aWallets: vOptions.Wallets.filter((w) => !w.IsSavings || String(w.WalletId) === String(vForm.walletId)),
    sMainId: vForm.walletId,
    nTotal: Number(vForm.amount || 0),
    nRelease: vItem && vItem.Type === 'EXPENSE' && String(vItem.WalletId) === vForm.walletId ? Number(vItem.Amount) : 0,
    bEnabled: vForm.type === 'EXPENSE',
    bAllowParts: !vItem,
  })
  const vNote = dateNote(vForm.date, vOptions.CurrentPeriod)
  const bAnother = !vItem && Boolean(onSavedAnother)
  const bReady = Boolean(vForm.walletId && vForm.categoryId && Number(vForm.amount) > 0)

  async function submit(e, bKeepOpen = false) {
    e?.preventDefault()
    setBusy(true)
    try {
      const vData = await apiFetch(vItem ? `/transactions/${vItem.TransId}` : '/transactions', {
        sMethod: vItem ? 'PUT' : 'POST',
        vBody: {
          type: vForm.type,
          date: vForm.date,
          walletId: Number(vForm.walletId) || null,
          categoryId: Number(vForm.categoryId) || null,
          amount: vForm.amount || '0',
          note: vForm.note,
          oneOff: vForm.type === 'EXPENSE' && vForm.oneOff,
          parts: vForm.type === 'EXPENSE' ? vCover.aPayload : [],
        },
      })
      toast.success(vItem ? 'Transaction updated' : `Saved · ${fmtDate(vForm.date)}`)
      vData.Warnings?.forEach((s) => toast.info(s))
      if (bKeepOpen) {
        // tanggal & jenis tetap; dompet ikut dikosongkan agar dipilih ulang
        setForm((v) => ({ ...v, walletId: '', categoryId: '', amount: '', note: '', oneOff: false }))
        vCover.reset()
        setRound((n) => n + 1)
        setCount((n) => n + 1)
        setBusy(false)
        onSavedAnother()
      } else {
        onSaved()
      }
    } catch (vErr) {
      toast.error(vErr.message)
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-3 rounded-xl border border-slate-200 bg-surface p-4">
      <div className="flex gap-2">
        {['EXPENSE', 'INCOME'].map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => setForm((v) => ({ ...v, type: s, categoryId: '' }))}
            className={`flex-1 rounded-lg py-2 text-sm font-semibold ${
              vForm.type === s
                ? s === 'EXPENSE'
                  ? 'bg-danger text-white'
                  : 'bg-success text-white'
                : 'border border-slate-300 bg-white text-slate-600'
            }`}
          >
            {s === 'EXPENSE' ? 'Expense' : 'Income'}
          </button>
        ))}
      </div>

      {nCount > 0 && (
        <p className="text-xs text-success">
          {nCount} saved. The date is kept for the next one; choose the wallet again.
        </p>
      )}

      <MoneyInput key={nRound} sLabel="Amount" sValue={vForm.amount} onChange={set('amount')} autoFocus />

      <div className="grid gap-3 sm:grid-cols-2">
        <CategorySelect aCategories={aCats} sValue={vForm.categoryId} onChange={set('categoryId')} />
        <label className="block">
          <span className="text-sm font-medium text-slate-700">Wallet</span>
          <select
            value={vForm.walletId}
            onChange={set('walletId')}
            className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5"
          >
            <option value="" disabled>
              Choose…
            </option>
            {aWallets.map((w) => (
              <option key={w.WalletId} value={w.WalletId}>
                {w.Name} ({formatRp(w.Balance)}){w.IsSavings ? ' · savings' : ''}
              </option>
            ))}
          </select>
        </label>
      </div>

      {vCover.node}

      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <FormField sLabel="Date" type="date" value={vForm.date} max={todayWib()} onChange={set('date')} />
          {vNote && <p className={`mt-1 text-xs ${vNote.sCls}`}>{vNote.sText}</p>}
        </div>
        <FormField sLabel="Note (optional)" value={vForm.note} maxLength={200} onChange={set('note')} />
      </div>

      {vForm.type === 'EXPENSE' && (
        <label className="flex items-start gap-2 text-sm text-slate-700">
          <input
            type="checkbox"
            checked={vForm.oneOff}
            onChange={(e) => setForm((v) => ({ ...v, oneOff: e.target.checked }))}
            className="mt-0.5 h-4 w-4"
          />
          <span>
            One-off (not a usual expense)
            <span className="block text-xs text-slate-500">
              Still counts in this period&apos;s spending, but is left out of averages and suggested budgets (e.g. motor
              service, a trip).
            </span>
          </span>
        </label>
      )}

      <div className="flex flex-wrap gap-2">
        {vCover.bOk && (
          <button
            type="submit"
            disabled={bBusy || !bReady}
            className="rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
          >
            {bBusy ? 'Saving…' : 'Save'}
          </button>
        )}
        {vCover.bOk && bAnother && (
          <button
            type="button"
            disabled={bBusy || !bReady}
            onClick={(e) => submit(e, true)}
            className="rounded-lg border border-accent bg-white px-4 py-2 text-sm font-semibold text-accent disabled:opacity-50"
          >
            Save &amp; add another
          </button>
        )}
        {!bReady && <span className="self-center text-xs text-slate-500">Fill in amount, category and wallet.</span>}
        <button type="button" onClick={onCancel} className="rounded-lg border border-slate-300 px-4 py-2 text-sm">
          {nCount > 0 ? 'Done' : 'Cancel'}
        </button>
      </div>
    </form>
  )
}
