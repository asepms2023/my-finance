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
import { t } from '../../i18n/index.js'
import GoalPart, { mixedOk, vGOAL_EMPTY } from './GoalPart.jsx'
import SmartSelect from '../../shared/SmartSelect.jsx'

function daysAgo(sDate) {
  const nMs = new Date(`${todayWib()}T00:00:00`) - new Date(`${sDate}T00:00:00`)
  return Math.round(nMs / 86400000)
}

// Teks peringatan tanggal (kosong bila tanggal = hari ini)
function dateNote(sDate, vCur) {
  if (!sDate || sDate === todayWib()) return null
  if (vCur && (sDate < vCur.Start || sDate > vCur.End)) {
    return { sCls: 'text-warning font-semibold', sText: t('v1IsOutsideTheCurrentPeriod', { v1: fmtDate(sDate, true), v2: fmtDate(vCur.Start), v3: fmtDate(vCur.End) }) }
  }
  const n = daysAgo(sDate)
  return { sCls: 'text-link', sText: `${fmtDate(sDate, true)} · ${n === 1 ? t('yesterday') : t('nDaysAgo', { n: n })}` }
}

// vPreset (dari goal): { goalId, itemId, amount, note } -> bagian 'Untuk goal' langsung terisi
export default function TransactionForm({ vOptions, vItem, vPreset, sDefaultDate, sDefaultType = 'EXPENSE', onSaved, onSavedAnother, onCancel }) {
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
          refCategoryId: vItem.RefCategoryId ? String(vItem.RefCategoryId) : '',
        }
      : {
          type: sDefaultType,
          date: sDefaultDate || todayWib(),
          walletId: '',
          categoryId: '',
          amount: vPreset?.amount ? String(vPreset.amount) : '',
          note: vPreset?.note || '',
          oneOff: false,
          refCategoryId: '',
        },
  )
  const [vGoal, setGoal] = useState(() =>
    vItem?.GoalItemId
      ? { ...vGOAL_EMPTY, on: true, itemId: String(vItem.GoalItemId), goalId: String(vItem.GoalId || '') }
      : vPreset
        ? { ...vGOAL_EMPTY, on: true, goalId: String(vPreset.goalId), itemId: String(vPreset.itemId || ''), markDone: Boolean(vPreset.markDone) }
        : vGOAL_EMPTY,
  )
  const bFromGoal = vForm.type === 'EXPENSE' && vGoal.on && vGoal.from === 'GOAL' && !vItem
  const bSplit = vForm.type === 'EXPENSE' && vGoal.on && vGoal.from === 'MONTHLY' && vGoal.splitOn && !vItem
  // Campuran: sebagian dari tabungan goal (catatan 1) + sisanya dari uang bulanan (catatan 2)
  const bMixed = vForm.type === 'EXPENSE' && vGoal.on && vGoal.from === 'MIXED' && !vItem
  const nGoalPart = bMixed ? Math.round(Number(vGoal.goalPart || 0)) : 0
  const nMonthPart = Number(vForm.amount || 0) - nGoalPart
  const [bBusy, setBusy] = useState(false)
  const [nRound, setRound] = useState(0) // naik setiap "Save & add another" -> kolom Amount fokus lagi
  const [nCount, setCount] = useState(0)
  const set = (sKey) => (vVal) => setForm((v) => ({ ...v, [sKey]: vVal?.target ? vVal.target.value : vVal }))
  const aCats = vOptions.Categories.filter((c) => c.Type === vForm.type)
  // Dompet tabungan: hanya untuk Income dan Expense kategori Bank Fee (biaya admin); belanja lain lewat Savings Goals
  const bFee = aCats.find((c) => String(c.CategoryId) === String(vForm.categoryId))?.Name === 'Bank Fee'
  // Pengembalian (mis. Reimbursement): pilih kategori belanja yang diganti
  const bRefund = vForm.type === 'INCOME' && Boolean(aCats.find((c) => String(c.CategoryId) === String(vForm.categoryId))?.Refund)
  const aExpenseCats = vOptions.Categories.filter((c) => c.Type === 'EXPENSE')
  const aWallets = vOptions.Wallets.filter(
    (w) => vForm.type === 'INCOME' || bFee || !w.IsSavings || String(w.WalletId) === String(vForm.walletId),
  )
  // Expense tidak boleh melebihi saldo dompet; sisanya boleh dari dompet lain (hanya saat tambah baru)
  const vCover = useWalletCover({
    aWallets: vOptions.Wallets.filter((w) => !w.IsSavings || String(w.WalletId) === String(vForm.walletId)),
    sMainId: vForm.walletId,
    nTotal: bMixed ? Math.max(0, nMonthPart) : Number(vForm.amount || 0),
    nRelease: vItem && vItem.Type === 'EXPENSE' && String(vItem.WalletId) === vForm.walletId ? Number(vItem.Amount) : 0,
    bEnabled: vForm.type === 'EXPENSE' && !bFromGoal,
    bAllowParts: !vItem,
  })
  const vNote = dateNote(vForm.date, vOptions.CurrentPeriod)
  const bAnother = !vItem && Boolean(onSavedAnother)
  const bGoalOk = !(vForm.type === 'EXPENSE' && vGoal.on) || Boolean(vGoal.itemId && (!bFromGoal || vGoal.holdWalletId)
    && (!bMixed || (vGoal.holdWalletId && mixedOk(Number(vForm.amount || 0), nGoalPart))))
  const bReady = Boolean((bFromGoal || vForm.walletId) && vForm.categoryId && Number(vForm.amount) > 0 && bGoalOk)
  const nItemId = vForm.type === 'EXPENSE' && vGoal.on && vGoal.itemId ? Number(vGoal.itemId) : vItem?.GoalItemId ? 0 : null

  async function submit(e, bKeepOpen = false) {
    e?.preventDefault()
    setBusy(true)
    let bGoalSaved = false
    try {
      if (bMixed) {
        await apiFetch(`/goals/${vGoal.goalId}/withdraw`, {
          sMethod: 'POST',
          vBody: { walletId: Number(vGoal.holdWalletId), mode: 'SPENT', categoryId: Number(vForm.categoryId), amount: String(nGoalPart),
                   date: vForm.date, note: vForm.note, goalItemId: nItemId },
        })
        bGoalSaved = true
      }
      const vData = bFromGoal
        ? await apiFetch(`/goals/${vGoal.goalId}/withdraw`, {
            sMethod: 'POST',
            vBody: { walletId: Number(vGoal.holdWalletId), mode: 'SPENT', categoryId: Number(vForm.categoryId), amount: vForm.amount,
                     date: vForm.date, note: vForm.note, goalItemId: nItemId },
          })
        : bSplit
          ? await apiFetch('/splits', {
              sMethod: 'POST',
              vBody: { date: vForm.date, total: vForm.amount, myShare: String(Math.round((Number(vForm.amount) * vGoal.myPct) / 100)),
                       categoryId: Number(vForm.categoryId), walletId: Number(vForm.walletId), mode: 'ONEPAYS', note: vForm.note, goalItemId: nItemId },
            })
          : await apiFetch(vItem ? `/transactions/${vItem.TransId}` : '/transactions', {
        sMethod: vItem ? 'PUT' : 'POST',
        vBody: {
          goalItemId: nItemId,
          type: vForm.type,
          date: vForm.date,
          walletId: Number(vForm.walletId) || null,
          categoryId: Number(vForm.categoryId) || null,
          amount: bMixed ? String(nMonthPart) : vForm.amount || '0',
          note: vForm.note,
          oneOff: vForm.type === 'EXPENSE' && vForm.oneOff,
          refCategoryId: bRefund && vForm.refCategoryId ? Number(vForm.refCategoryId) : null,
          parts: vForm.type === 'EXPENSE' ? vCover.aPayload : [],
        },
      })
      if (!vItem && vForm.type === 'EXPENSE' && vGoal.on && vGoal.itemId && vGoal.markDone) {
        await apiFetch(`/goals/items/${vGoal.itemId}/status`, { sMethod: 'POST', vBody: { status: 'DONE' } }).catch(() => {})
      }
      toast.success(vItem ? t('transactionUpdated') : t('savedV1', { v1: fmtDate(vForm.date) }))
      vData.Warnings?.forEach((s) => toast.info(s))
      if (bKeepOpen) {
        // tanggal & jenis tetap; dompet ikut dikosongkan agar dipilih ulang
        setForm((v) => ({ ...v, walletId: '', categoryId: '', amount: '', note: '', oneOff: false }))
        vCover.reset()
        setGoal((g) => ({ ...g, splitOn: false }))
        setRound((n) => n + 1)
        setCount((n) => n + 1)
        setBusy(false)
        onSavedAnother()
      } else {
        onSaved()
      }
    } catch (vErr) {
      if (bGoalSaved) {
        // bagian tabungan sudah tersimpan: sisakan bagian bulanan saja supaya bisa dicoba lagi tanpa dobel
        toast.error(t('mixedHalfSaved', { goal: formatRp(nGoalPart), msg: vErr.message }))
        setForm((v) => ({ ...v, amount: String(nMonthPart) }))
        setGoal((g) => ({ ...g, from: 'MONTHLY', goalPart: '' }))
      } else {
        toast.error(vErr.message)
      }
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} noValidate className="form-box space-y-3 rounded-xl border border-line bg-sunken p-4">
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
                : 'border border-line-strong bg-panel text-muted'
            }`}
          >
            {s === 'EXPENSE' ? t('expense') : t('income2')}
          </button>
        ))}
      </div>

      {nCount > 0 && (
        <p className="text-xs text-success">
          {nCount} {t('savedTheDateIsKeptFor')}
        </p>
      )}

      <MoneyInput key={nRound} sLabel={t('amount')} sValue={vForm.amount} onChange={set('amount')} autoFocus />

      <div className="grid gap-3 sm:grid-cols-2">
        <CategorySelect aCategories={aCats} sValue={vForm.categoryId} onChange={set('categoryId')} />
        {!bFromGoal && <label className="block">
          <span className="text-sm font-medium text-body">{t('wallet')}</span>
          <SmartSelect
            value={vForm.walletId}
            onChange={set('walletId')}
            className="mt-1 w-full input"
          >
            <option value="" disabled>
              {t('choose')}
            </option>
            {aWallets.map((w) => (
              <option key={w.WalletId} value={w.WalletId}>
                {w.Name} ({formatRp(w.Balance)}){w.IsSavings ? t('savings2') : ''}
              </option>
            ))}
          </SmartSelect>
        </label>}
      </div>

      {!bFromGoal && vCover.node}

      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <FormField sLabel={t('date')} type="date" value={vForm.date} max={todayWib()} onChange={set('date')} />
          {vNote && <p className={`mt-1 text-xs ${vNote.sCls}`}>{vNote.sText}</p>}
        </div>
        <FormField sLabel={t('noteOptional')} value={vForm.note} maxLength={200} onChange={set('note')} />
      </div>

      {bRefund && (
        <label className="block">
          <span className="text-sm font-medium text-body">{t('refundForCategory')}</span>
          <SmartSelect value={vForm.refCategoryId} onChange={set('refCategoryId')} className="mt-1 w-full input">
            <option value="">{t('refundDefaultOther')}</option>
            {aExpenseCats.map((c) => (
              <option key={c.CategoryId} value={c.CategoryId}>
                {c.Name}
              </option>
            ))}
          </SmartSelect>
          <span className="mt-1 block text-xs text-muted">{t('refundHint')}</span>
        </label>
      )}

      {vForm.type === 'EXPENSE' && (
        <GoalPart vVal={vGoal} onChange={setGoal} bEdit={Boolean(vItem)} nAmount={Number(vForm.amount || 0)} sPartner={vOptions.PartnerName} onAmount={set('amount')}
            onPrefill={({ categoryId, bOneOff }) =>
              setForm((f) => ({
                ...f,
                categoryId: f.categoryId || (categoryId && aCats.some((c) => c.CategoryId === categoryId) ? String(categoryId) : ''),
                oneOff: f.type === 'EXPENSE' && bOneOff ? true : f.oneOff,
              }))
            }
          />
      )}

      {vForm.type === 'EXPENSE' && !bFromGoal && !(vGoal.on && vGoal.itemId) && (
        <label className="flex items-start gap-2 text-sm text-body">
          <input
            type="checkbox"
            checked={vForm.oneOff}
            onChange={(e) => setForm((v) => ({ ...v, oneOff: e.target.checked }))}
            className="mt-0.5 h-4 w-4"
          />
          <span>
            {t('oneOffNotAUsualExpense')}
            <span className="block text-xs text-muted">
              {t('stillCountsInThisPeriodS')}
            </span>
          </span>
        </label>
      )}

      <div className="flex flex-wrap gap-2">
        {(vCover.bOk || bFromGoal) && (
          <button
            type="submit"
            disabled={bBusy || !bReady}
            className="btn btn-primary max-sm:px-3"
          >
            {bBusy ? t('saving') : t('save')}
          </button>
        )}
        {(vCover.bOk || bFromGoal) && bAnother && (
          <button
            type="button"
            disabled={bBusy || !bReady}
            onClick={(e) => submit(e, true)}
            className="btn btn-outline max-sm:px-3"
          >
            {t('saveAddAnother')}
          </button>
        )}
        <button type="button" onClick={onCancel} className="btn max-sm:px-3">
          {nCount > 0 ? t('done') : t('cancel')}
        </button>
        {/* petunjuk di baris sendiri, di bawah tombol, agar urutan tombol tidak bergeser */}
        {!bReady && <p className="basis-full text-xs text-muted">{t('fillInAmountCategoryAndWallet')}</p>}
      </div>
    </form>
  )
}
