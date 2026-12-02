// Form tambah/ubah Income & Expense
// - Kategori yang sering dipakai di atas; dompet terakhir dipilih otomatis (LastWalletId)
// - "Save & add another": form tetap terbuka, tanggal / jenis / dompet tidak berubah (input banyak baris sekaligus)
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

// Dompet awal: dompet transaksi terakhir bila masih bisa dipakai, lalu dompet pertama yang bersaldo
function defaultWallet(vOptions) {
  const aW = vOptions.Wallets
  const bUsable = (w) => w.Type === 'CREDIT' || Number(w.Balance) > 0
  const vPick = aW.find((w) => w.WalletId === vOptions.LastWalletId && bUsable(w)) || aW.find(bUsable) || aW[0]
  return vPick ? String(vPick.WalletId) : ''
}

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
        }
      : {
          type: sDefaultType,
          date: sDefaultDate || todayWib(),
          walletId: defaultWallet(vOptions),
          categoryId: '',
          amount: '',
          note: '',
        },
  )
  const [bBusy, setBusy] = useState(false)
  const [nRound, setRound] = useState(0) // naik setiap "Save & add another" -> kolom Amount fokus lagi
  const [nCount, setCount] = useState(0)
  const set = (sKey) => (vVal) => setForm((v) => ({ ...v, [sKey]: vVal?.target ? vVal.target.value : vVal }))
  const aCats = vOptions.Categories.filter((c) => c.Type === vForm.type)
  // Expense tidak boleh melebihi saldo dompet; sisanya boleh dari dompet lain (hanya saat tambah baru)
  const vCover = useWalletCover({
    aWallets: vOptions.Wallets,
    sMainId: vForm.walletId,
    nTotal: Number(vForm.amount || 0),
    nRelease: vItem && vItem.Type === 'EXPENSE' && String(vItem.WalletId) === vForm.walletId ? Number(vItem.Amount) : 0,
    bEnabled: vForm.type === 'EXPENSE',
    bAllowParts: !vItem,
  })
  const vNote = dateNote(vForm.date, vOptions.CurrentPeriod)
  const bAnother = !vItem && Boolean(onSavedAnother)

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
          parts: vForm.type === 'EXPENSE' ? vCover.aPayload : [],
        },
      })
      toast.success(vItem ? 'Transaction updated' : `Saved · ${fmtDate(vForm.date)}`)
      vData.Warnings?.forEach((s) => toast.info(s))
      if (bKeepOpen) {
        // tanggal, jenis, dompet tetap; sisanya dikosongkan
        setForm((v) => ({ ...v, categoryId: '', amount: '', note: '' }))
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
          {nCount} saved. Date and wallet are kept for the next one.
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
            {vOptions.Wallets.map((w) => (
              <option key={w.WalletId} value={w.WalletId}>
                {w.Name} ({formatRp(w.Balance)})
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

      <div className="flex flex-wrap gap-2">
        {vCover.bOk && (
          <button
            type="submit"
            disabled={bBusy}
            className="rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
          >
            {bBusy ? 'Saving…' : 'Save'}
          </button>
        )}
        {vCover.bOk && bAnother && (
          <button
            type="button"
            disabled={bBusy}
            onClick={(e) => submit(e, true)}
            className="rounded-lg border border-accent bg-white px-4 py-2 text-sm font-semibold text-accent disabled:opacity-50"
          >
            Save &amp; add another
          </button>
        )}
        <button type="button" onClick={onCancel} className="rounded-lg border border-slate-300 px-4 py-2 text-sm">
          {nCount > 0 ? 'Done' : 'Cancel'}
        </button>
      </div>
    </form>
  )
}
