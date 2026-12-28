// Form setor / tarik goal.
// Setor  : dari dompet A -> disimpan di dompet tabungan B (A ≠ B).
// Tarik  : dari dompet tabungan yang memegang uang goal ini -> Move (ke dompet lain) / Spent (expense otomatis) / Keep.
// Saran setor = terkecil dari: bagian goal periode ini, saldo bebas dompet asal, dan Free to save. Tidak pernah minus.
import { useState } from 'react'
import { apiFetch } from '../../shared/api.service.js'
import { todayWib } from '../../shared/dates.js'
import FormField from '../../shared/FormField.jsx'
import MoneyInput from '../../shared/MoneyInput.jsx'
import { formatRp } from '../../shared/money.js'
import { useToast } from '../../shared/Toast.jsx'
import OutlookBox from './OutlookBox.jsx'
import { lazy, t } from '../../i18n/index.js'
import SmartSelect from '../../shared/SmartSelect.jsx'

const sSELECT = 'input mt-1 w-full'
const aMODES = lazy(() => ([
  ['MOVE', t('moveToAnotherWallet'), t('aTransferRecordTheExpenseLater')],
  ['SPENT', t('spentFromThisWallet'), t('recordedAsAnExpenseNowFunded')],
  ['KEEP', t('keepInThisWallet'), t('onlyRemovesTheGoalLabelThe')],
]))

function WalletSelect({ sLabel, sValue, onChange, aOptions, sHint, sHintCls = 'text-muted' }) {
  return (
    <label className="block">
      <span className="text-sm font-medium text-body">{sLabel}</span>
      <SmartSelect value={sValue} onChange={(e) => onChange(e.target.value)} className={sSELECT}>
        {aOptions.length === 0 && <option value="" disabled>—</option>}
        {aOptions.map(([v, s]) => (
          <option key={v} value={v} disabled={v === ''}>
            {s}
          </option>
        ))}
      </SmartSelect>
      {sHint && <span className={`mt-1 block text-xs ${sHintCls}`}>{sHint}</span>}
    </label>
  )
}

export default function GoalMoveForm({ vGoal, sDir, aWallets, aCategories, vOutlook, onDone, onCancel }) {
  const toast = useToast()
  const bDeposit = sDir === 'deposit'
  const aHeld = vGoal.Holdings.filter((h) => h.Mine && h.Amount > 0)
  const firstOther = (sId) => String(aWallets.find((w) => String(w.WalletId) !== String(sId))?.WalletId ?? '')
  const sStart = bDeposit ? String(aWallets[0]?.WalletId ?? '') : String(aHeld[0]?.WalletId ?? '')
  const [sFrom, setFrom] = useState(sStart)
  const [sTo, setTo] = useState(firstOther(sStart))
  const [sMode, setMode] = useState('MOVE')
  const [sCat, setCat] = useState('')
  const [sAmount, setAmount] = useState('')
  const [sNote, setNote] = useState('')
  const [sDate, setDate] = useState(todayWib())
  const [bBusy, setBusy] = useState(false)

  async function submit(e) {
    e.preventDefault()
    setBusy(true)
    try {
      await apiFetch(`/goals/${vGoal.GoalId}/${sDir}`, {
        sMethod: 'POST',
        vBody: {
          walletId: Number(sFrom) || null,
          toWalletId: bDeposit || sMode === 'MOVE' ? Number(sTo) || null : null,
          mode: bDeposit ? null : sMode,
          categoryId: !bDeposit && sMode === 'SPENT' ? Number(sCat) || null : null,
          amount: sAmount || '0',
          date: sDate,
          note: sNote,
        },
      })
      toast.success(bDeposit ? t('depositSaved') : t('withdrawalSaved'))
      onDone()
    } catch (vErr) {
      toast.error(vErr.message)
      setBusy(false)
    }
  }

  if (aWallets.length < 2 && bDeposit)
    return <p className="mt-2 text-sm text-warning">{t('youNeedAtLeast2Cash')}</p>
  if (!bDeposit && aHeld.length === 0)
    return <p className="mt-2 text-sm text-muted">{t('noneOfThisGoalSMoney')}</p>

  const nAmount = Number(sAmount || 0)
  const vFromW = aWallets.find((w) => String(w.WalletId) === sFrom)
  const vHeld = aHeld.find((h) => String(h.WalletId) === sFrom)
  const aToOpts = aWallets.filter((w) => String(w.WalletId) !== sFrom).map((w) => [w.WalletId, `${w.Name} (${formatRp(w.Balance)})`])
  const changeFrom = (v) => {
    setFrom(v)
    if (v === sTo) setTo(firstOther(v))
  }

  // ---- Setor ----
  let sAmountHint = ''
  let nSuggest = null
  let sFromHint = ''
  let sFromCls = 'text-muted'
  let bBlock = false
  if (bDeposit) {
    const nFreeW = Math.max(0, Number(vFromW?.Free ?? 0))
    const nFree = Math.max(0, Number(vOutlook?.FreeToSave ?? nFreeW))
    const nGoalPart = vGoal.SuggestedDeposit != null ? Number(vGoal.SuggestedDeposit) : null
    nSuggest = nGoalPart == null ? null : Math.floor(Math.max(0, Math.min(nGoalPart, nFreeW, nFree)))
    const sShare = vGoal.MySharePct != null ? t('yourMysharepct', { mySharePct: vGoal.MySharePct }) : ''
    if (nGoalPart == null) sAmountHint = t('noDeadlineSoNoMonthlySuggestion')
    else if (nGoalPart <= 0) sAmountHint = t('yourPartThisPeriodShareIs', { share: sShare })
    else {
      sAmountHint = t('yourPartThisPeriodShareV2', { share: sShare, v2: formatRp(vGoal.MyDueThisPeriod), v3: formatRp(vGoal.MySavedThisPeriod) })
      if (nSuggest < Math.floor(nGoalPart))
        sAmountHint += nSuggest === 0 ? t('nothingSuggestedNow') : nFreeW <= nFree ? t('limitedToWhatV1HasFree', { v1: vFromW?.Name }) : t('limitedSoBillsStayCovered')
    }
    sFromHint = t('freeV1V2', { v1: formatRp(nFreeW), v2: vFromW?.Reserved > 0 ? t('v1KeptForGoals', { v1: formatRp(vFromW.Reserved) }) : '' })
    if (nAmount > nFreeW) {
      sFromHint = t('notEnoughV1OnlyHasV2', { v1: vFromW?.Name, v2: formatRp(nFreeW) })
      sFromCls = 'text-danger'
      bBlock = true
    } else if (nAmount > nFree) {
      sFromHint = t('thisUsesMoneyNeededForBills', { v1: formatRp(nFree) })
      sFromCls = 'text-warning'
    }
  } else {
    const nHeld = Number(vHeld?.Amount ?? 0)
    sFromHint = t('thisGoalHasV1Here', { v1: formatRp(nHeld) })
    if (nAmount > nHeld) {
      sFromHint = t('onlyV1OfThisGoalIs', { v1: formatRp(nHeld), v2: vHeld?.Wallet })
      sFromCls = 'text-danger'
      bBlock = true
    }
  }

  const aFromOpts = bDeposit
    ? aWallets.map((w) => [w.WalletId, `${w.Name} (${formatRp(w.Balance)})`])
    : aHeld.map((h) => [h.WalletId, t('walletGoalV2', { wallet: h.Wallet, v2: formatRp(h.Amount) })])

  return (
    <form onSubmit={submit} noValidate className="space-y-3">
      {bDeposit && <OutlookBox vOutlook={vOutlook} />}
      <div className="grid gap-3 sm:grid-cols-2">
        <WalletSelect sLabel={bDeposit ? t('fromWallet') : t('takeFromWhereItIsKept')} sValue={sFrom} onChange={changeFrom} aOptions={aFromOpts} sHint={sFromHint} sHintCls={sFromCls} />
        {bDeposit && <WalletSelect sLabel={t('keepTheSavingsIn')} sValue={sTo} onChange={setTo} aOptions={aToOpts} sHint={t('eGASeparateSavingsAccount')} />}
        {!bDeposit && (
          <div>
            <span className="text-sm font-medium text-body">{t('whatHappensToTheMoney')}</span>
            <div className="mt-1 space-y-1">
              {aMODES.map(([k, sLabel, sDesc]) => (
                <label key={k} className="flex items-start gap-2 text-sm">
                  <input type="radio" name={`mode-${vGoal.GoalId}`} checked={sMode === k} onChange={() => setMode(k)} className="mt-1" />
                  <span>
                    {sLabel}
                    <span className="block text-xs text-muted">{sDesc}</span>
                  </span>
                </label>
              ))}
            </div>
          </div>
        )}
        {!bDeposit && sMode === 'MOVE' && <WalletSelect sLabel={t('toWallet2')} sValue={sTo} onChange={setTo} aOptions={aToOpts} />}
        {!bDeposit && sMode === 'SPENT' && (
          <WalletSelect
            sLabel={t('expenseCategory')}
            sValue={sCat}
            onChange={setCat}
            aOptions={[['', t('choose')], ...aCategories.map((c) => [c.CategoryId, c.Name])]}
            sHint={t('shownInIncomeExpenseAsFrom')}
          />
        )}
        <MoneyInput
          sLabel={bDeposit ? t('depositAmount') : t('withdrawAmount')}
          sValue={sAmount}
          onChange={setAmount}
          placeholder={nSuggest > 0 ? t('suggestedV1', { v1: formatRp(nSuggest).replace('Rp ', '') }) : ''}
          sHint={
            // saran & isi cepat sebagai link di keterangan (gaya sama dengan saran di Budgets), bukan tombol besar
            (sAmountHint || (nSuggest > 0 && !sAmount) || (!bDeposit && vHeld && !sAmount)) && (
            <>
              {sAmountHint}
              {nSuggest > 0 && !sAmount && (
                <>
                  {' · '}
                  {t('suggested')} {formatRp(nSuggest)}{' '}
                  <button type="button" onClick={() => setAmount(String(nSuggest))} className="font-semibold text-link hover:underline">
                    {t('use')}
                  </button>
                </>
              )}
              {!bDeposit && vHeld && !sAmount && (
                <>
                  {' · '}
                  <button type="button" onClick={() => setAmount(String(vHeld.Amount))} className="font-semibold text-link hover:underline">
                    {t('all')} {formatRp(vHeld.Amount)}
                  </button>
                </>
              )}
            </>
            )
          }
        />
        <FormField sLabel={t('date')} type="date" value={sDate} max={todayWib()} onChange={(e) => setDate(e.target.value)} />
        <FormField sLabel={t('noteOptional')} value={sNote} maxLength={200} onChange={(e) => setNote(e.target.value)} />
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={bBusy || bBlock} className="btn btn-primary">
          {bBusy ? t('saving') : t('save')}
        </button>
        <button type="button" onClick={onCancel} className="btn">
          {t('cancel')}
        </button>
      </div>
    </form>
  )
}
