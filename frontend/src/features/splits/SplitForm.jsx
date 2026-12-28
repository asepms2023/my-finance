// Form split bill: total, porsi saya (default 50%), cara bayar (masing-masing / saya bayar penuh)
import { useRef, useState } from 'react'
import { apiFetch } from '../../shared/api.service.js'
import CategorySelect from '../../shared/CategorySelect.jsx'
import { todayWib } from '../../shared/dates.js'
import FormField from '../../shared/FormField.jsx'
import MoneyInput from '../../shared/MoneyInput.jsx'
import { formatRp } from '../../shared/money.js'
import { useToast } from '../../shared/Toast.jsx'
import { useWalletCover } from '../../shared/WalletCover.jsx'
import { t } from '../../i18n/index.js'
import SmartSelect from '../../shared/SmartSelect.jsx'

const sSELECT = 'input mt-1 w-full'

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
          walletId: '', // dipilih sendiri setiap kali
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
  const aSpend = vOptions.Wallets.filter((w) => !w.IsSavings) // dompet tabungan tidak untuk split bill
  const vCover = useWalletCover({ aWallets: aSpend, sMainId: vF.walletId, nTotal: nOut, nRelease: nOld, bAllowParts: false })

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
      toast.success(vItem ? t('splitBillUpdated') : t('splitBillSaved'))
      vRes?.Warnings?.forEach((s) => toast.info(s))
      onSaved()
    } catch (vErr) {
      toast.error(vErr.message)
      bSending.current = false
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} noValidate className="form-box space-y-3 rounded-xl border border-line bg-sunken p-4">
      <p className="form-title text-sm font-semibold text-heading">{vItem ? t('editSplitBill') : t('splitABillWithPartner', { partner: sPartner })}</p>
      <div className="flex gap-2">
        {[
          ['ONEPAYS', t('iPaidTheFullBill'), t('partnerSShareBecomesMoneyPartner2', { partner: sPartner, partner2: sPartner })],
          ['EACH', t('eachPaysOwnShare'), t('partnerConfirmsAndPaysFromTheir', { partner: sPartner })],
        ].map(([k, s, sDesc]) => (
          <button
            key={k}
            type="button"
            disabled={Boolean(vItem)}
            onClick={() => setF((o) => ({ ...o, mode: k }))}
            className={`flex-1 rounded-lg px-3 py-2 text-left text-sm disabled:opacity-70 ${
              vF.mode === k ? 'sel' : 'border border-line-strong bg-panel text-muted'
            }`}
          >
            <span className="block font-semibold">{s}</span>
            <span className={`block text-xs ${vF.mode === k ? 'text-on-strong/80' : 'text-muted'}`}>{sDesc}</span>
          </button>
        ))}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <MoneyInput sLabel={t('totalBill')} sValue={vF.total} onChange={setTotal} />
        <MoneyInput
          sLabel={t('myShare')}
          sValue={vF.myShare}
          onChange={(v) => (setAutoHalf(false), set('myShare')(v))}
          sHint={bBad ? t('mustBeBetween0AndThe') : t('partnerSShareV2', { partner: sPartner, v2: formatRp(Math.max(0, nPartner)) })}
        />
        <label className="block">
          <span className="text-sm font-medium text-body">{vF.mode === 'ONEPAYS' ? t('paidFrom') : t('mySharePaidFrom')}</span>
          <SmartSelect value={vF.walletId} onChange={set('walletId')} className={sSELECT}>
            <option value="" disabled>
              {t('choose')}
            </option>
            {aSpend.map((w) => (
              <option key={w.WalletId} value={w.WalletId}>
                {w.Name} ({formatRp(w.Balance)})
              </option>
            ))}
          </SmartSelect>
        </label>
        <CategorySelect
          aCategories={vOptions.Categories.filter((c) => c.Type === 'EXPENSE')}
          sValue={vF.categoryId}
          onChange={set('categoryId')}
        />
        <FormField sLabel={t('date')} type="date" value={vF.date} max={todayWib()} onChange={set('date')} />
        <FormField sLabel={t('noteOptional')} value={vF.note} maxLength={200} onChange={set('note')} />
      </div>
      {nTotal > 0 && !bBad && (
        <p className="text-xs text-muted">
          {vF.mode === 'ONEPAYS'
            ? t('yourWalletV1YourExpenseV2', { v1: formatRp(nTotal), v2: formatRp(nMine), v3: formatRp(nPartner), partner: sPartner })
            : t('yourExpenseV1NowPartnerGets', { v1: formatRp(nMine), partner: sPartner, v3: formatRp(nPartner) })}
        </p>
      )}
      {vCover.node}
      <div className="flex gap-2">
        {vCover.bOk && (
          <button type="submit" disabled={bBusy || bBad} className="btn btn-primary">
            {bBusy ? t('saving') : t('save')}
          </button>
        )}
        <button type="button" onClick={onCancel} className="btn">
          {t('cancel')}
        </button>
      </div>
    </form>
  )
}
