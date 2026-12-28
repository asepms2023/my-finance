// Form template transaksi berulang (tambah / ubah)
import { useState } from 'react'
import { apiFetch } from '../../shared/api.service.js'
import { todayWib } from '../../shared/dates.js'
import FormField from '../../shared/FormField.jsx'
import MoneyInput from '../../shared/MoneyInput.jsx'
import { useToast } from '../../shared/Toast.jsx'
import { t } from '../../i18n/index.js'
import { Note } from '../../shared/Explain.jsx'
import { formatRp } from '../../shared/money.js'
import SmartSelect from '../../shared/SmartSelect.jsx'
import { useConfirm } from '../../shared/useConfirm.jsx'
import { WhereToPut, confirmNoDouble } from '../../shared/placeGuide.jsx'
import InfoTip from '../../shared/InfoTip.jsx'

const sSEL = 'input mt-1 w-full'

export default function RecurringForm({ vOptions, vTpl, onSaved, onCancel }) {
  const toast = useToast()
  const aMy = vOptions.MyWallets
  const [vF, setF] = useState(() =>
    vTpl
      ? {
          type: vTpl.Type,
          trfType: vTpl.TrfType || 'SELF',
          categoryId: String(vTpl.CategoryId ?? ''),
          walletId: String(vTpl.WalletId),
          toWalletId: String(vTpl.ToWalletId ?? ''),
          amount: String(vTpl.Amount),
          mode: vTpl.Mode,
          dayOfMonth: String(vTpl.DayOfMonth),
          startDate: vTpl.StartDate,
          endDate: vTpl.EndDate || '',
          note: vTpl.Note || '',
          everyMonths: String(vTpl.EveryMonths || 1),
        }
      : {
          type: 'EXPENSE',
          trfType: 'SELF',
          categoryId: '',
          walletId: aMy[0] ? String(aMy[0].WalletId) : '',
          toWalletId: '',
          amount: '',
          mode: 'FLAT',
          dayOfMonth: '',
          startDate: todayWib(),
          endDate: '',
          note: '',
          everyMonths: '1',
        },
  )
  const [bBusy, setBusy] = useState(false)
  const [ask, confirmNode] = useConfirm()
  // tanda kategori (Tetap / Kebutuhan pokok) bisa diatur langsung di sini; berlaku untuk kategori itu di semua tempat
  const [vFlags, setFlags] = useState({})
  const vCat = vOptions.Categories.find((c) => String(c.CategoryId) === String(vF.categoryId))
  const flagOf = (k) => (vFlags[`${vF.categoryId}.${k}`] ?? vCat?.[k === 'fixed' ? 'Fixed' : 'Essential']) || false
  async function toggleFlag(k) {
    const b = !flagOf(k)
    try {
      await apiFetch(`/categories/${vF.categoryId}/flag`, { sMethod: 'POST', vBody: { flag: k, value: b } })
      setFlags((o) => ({ ...o, [`${vF.categoryId}.${k}`]: b }))
    } catch (x) {
      toast.error(x.message)
    }
  }
  const nEvery = Math.min(12, Math.max(1, Number(vF.everyMonths) || 1))
  const set = (k) => (v) => setF((o) => ({ ...o, [k]: v?.target ? v.target.value : v }))
  const bTrf = vF.type === 'TRANSFER'
  const aFrom = bTrf ? aMy.filter((w) => w.Type !== 'CREDIT') : aMy
  // Recurring expense dari dompet tabungan hanya untuk Bank Fee (mis. biaya admin bulanan)
  const bFee = vOptions.Categories.find((c) => String(c.CategoryId) === String(vF.categoryId))?.Name === 'Bank Fee'
  const aTxnW = vF.type === 'EXPENSE' ? aMy.filter((w) => !w.IsSavings || bFee || String(w.WalletId) === String(vF.walletId)) : aMy
  const aTo = vF.trfType === 'SELF' ? aMy.filter((w) => String(w.WalletId) !== vF.walletId) : vOptions.PartnerWallets

  async function submit(e) {
    e.preventDefault()
    if (vF.type === 'EXPENSE') {
      const bGo = await confirmNoDouble(ask, {
        kind: 'RECUR', name: vF.note, amount: vF.amount || '0', day: Number(vF.dayOfMonth) || null, excludeId: vTpl?.RecurringId,
      })
      if (!bGo) return
    }
    setBusy(true)
    try {
      await apiFetch(vTpl ? `/recurring/${vTpl.RecurringId}` : '/recurring', {
        sMethod: vTpl ? 'PUT' : 'POST',
        vBody: {
          type: vF.type,
          trfType: bTrf ? vF.trfType : null,
          categoryId: bTrf ? null : Number(vF.categoryId) || null,
          walletId: Number(vF.walletId) || null,
          toWalletId: bTrf ? Number(vF.toWalletId) || null : null,
          amount: vF.amount || '0',
          mode: vF.mode,
          dayOfMonth: Number(vF.dayOfMonth) || null,
          startDate: vF.startDate || null,
          endDate: vF.endDate || null,
          note: vF.note,
          everyMonths: nEvery,
        },
      })
      toast.success(vTpl ? t('savedChangesApplyFromTheNext') : t('recurringItemCreated'))
      onSaved()
    } catch (vErr) {
      toast.error(vErr.message)
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} noValidate className="form-box space-y-3 rounded-xl border border-line bg-sunken p-4">
      <h4 className="form-title font-semibold text-heading">{vTpl ? t('editRecurringItem') : t('newRecurringItem')}</h4>
      <div className="flex gap-2">
        {[
          ['EXPENSE', t('expense')],
          ['INCOME', t('income2')],
          ['TRANSFER', t('transfer')],
        ].map(([k, s]) => (
          <button
            key={k}
            type="button"
            onClick={() => setF((o) => ({ ...o, type: k, categoryId: '', toWalletId: '' }))}
            className={`flex-1 rounded-lg py-2 text-sm font-semibold ${
              vF.type === k ? 'sel' : 'border border-line-strong bg-panel text-muted'
            }`}
          >
            {s}
          </button>
        ))}
      </div>

      <FormField sLabel={t('name')} value={vF.note} maxLength={200} onChange={set('note')} placeholder={t('eGSalaryElectricityWifi')} />

      <div className="grid items-end gap-3 sm:grid-cols-3">
        <MoneyInput sLabel={t('amount')} sValue={vF.amount} onChange={set('amount')} />
        <FormField sLabel={t('dayEachMonth131')} type="number" min={1} max={31} value={vF.dayOfMonth} onChange={set('dayOfMonth')} />
        <label className="block">
          <span className="text-sm font-medium text-body">{t('amountEachMonth')}</span>
          <SmartSelect value={vF.mode} onChange={set('mode')} className={sSEL}>
            <option value="FLAT">{t('fixedFlat')}</option>
            <option value="ADJUSTMENT">{t('variesEnterWhenConfirmingAdjustment')}</option>
          </SmartSelect>
        </label>
      </div>

      {bTrf ? (
        <>
          <div className="flex gap-2">
            {[
              ['SELF', t('betweenMyWallets')],
              ['PARTNER', `To ${vOptions.PartnerName || 'partner'}`],
            ].map(([k, s]) => (
              <button
                key={k}
                type="button"
                disabled={k === 'PARTNER' && !vOptions.PartnerName}
                onClick={() => setF((o) => ({ ...o, trfType: k, toWalletId: '' }))}
                className={`flex-1 rounded-lg py-2 text-sm ${
                  vF.trfType === k ? 'bg-accent font-semibold text-white' : 'border border-line-strong bg-panel text-muted'
                }`}
              >
                {s}
              </button>
            ))}
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block">
              <span className="text-sm font-medium text-body">{t('from')}</span>
              <SmartSelect value={vF.walletId} onChange={set('walletId')} className={sSEL}>
                {aFrom.map((w) => (
                  <option key={w.WalletId} value={w.WalletId}>
                    {w.Name}
                  </option>
                ))}
              </SmartSelect>
            </label>
            <label className="block">
              <span className="text-sm font-medium text-body">{t('to')}</span>
              <SmartSelect value={vF.toWalletId} onChange={set('toWalletId')} className={sSEL}>
                <option value="" disabled>{t('choose')}</option>
                {aTo.map((w) => (
                  <option key={w.WalletId} value={w.WalletId}>
                    {w.Name}
                  </option>
                ))}
              </SmartSelect>
            </label>
          </div>
        </>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block">
            <span className="text-sm font-medium text-body">{t('category')}</span>
            <SmartSelect value={vF.categoryId} onChange={set('categoryId')} className={sSEL}>
              <option value="" disabled>{t('choose')}</option>
              {vOptions.Categories.filter((c) => c.Type === vF.type).map((c) => (
                <option key={c.CategoryId} value={c.CategoryId}>
                  {c.Name}
                </option>
              ))}
            </SmartSelect>
            {vF.type === 'EXPENSE' && vCat && (
              <span className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
                <InfoTip sTitle={t('catFlagsTitle')} aLines={[t('catFlagsHint'), t('catFixedB2'), t('catEssentialB2')]}>{t('catFlagsOf', { name: vCat.Name })}</InfoTip>
                <label className="flex items-center gap-1">
                  <input type="checkbox" checked={flagOf('fixed')} onChange={() => toggleFlag('fixed')} /> {t('catFixedT')}
                </label>
                <label className="flex items-center gap-1">
                  <input type="checkbox" checked={flagOf('essential')} onChange={() => toggleFlag('essential')} /> {t('catEssentialT')}
                </label>
              </span>
            )}
          </label>
          <label className="block">
            <span className="text-sm font-medium text-body">{t('wallet')}</span>
            <SmartSelect value={vF.walletId} onChange={set('walletId')} className={sSEL}>
              {aTxnW.map((w) => (
                <option key={w.WalletId} value={w.WalletId}>
                  {w.Name}
                </option>
              ))}
            </SmartSelect>
          </label>
        </div>
      )}

      <div className="grid items-end gap-3 sm:grid-cols-3">
        <FormField sLabel={t('repeatEveryMonths')} type="number" min={1} max={12} value={vF.everyMonths} onChange={set('everyMonths')} />
        <FormField sLabel={nEvery > 1 ? t('firstPaymentDate') : t('startDate')} type="date" value={vF.startDate} onChange={set('startDate')} />
        <FormField sLabel={t('endDateOptional')} type="date" value={vF.endDate} onChange={set('endDate')} />
      </div>
      {nEvery > 1 && (
        <div className="space-y-1 text-xs">
          <p className="text-muted">{t('recurEveryHint', { n: nEvery })}</p>
          <Note className="text-xs text-muted" ex={t('recurEveryEx', { n: nEvery, amt: formatRp(Number(vF.amount) || 1200000), per: formatRp(Math.round((Number(vF.amount) || 1200000) / nEvery)) })}>
            {t('recurEveryAvg')}
          </Note>
          <p className="rounded-lg bg-warning-soft px-3 py-2 text-warning">{t('recurOnlyHere')}</p>
        </div>
      )}
      <WhereToPut sHere="RECUR" />

      <div className="flex gap-2">
        <button type="submit" disabled={bBusy} className="btn btn-primary">
          {bBusy ? t('saving') : t('save')}
        </button>
        <button type="button" onClick={onCancel} className="btn">
          {t('cancel')}
        </button>
      </div>
      {confirmNode}
    </form>
  )
}
