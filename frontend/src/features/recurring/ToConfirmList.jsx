// =========================
// DAFTAR "TO CONFIRM" (BRD 6.11): item transaksi berulang di periode terpilih
// PENDING belum memengaruhi saldo. Confirm -> transaksi/transfer biasa. Skip bila bulan ini tidak terjadi.
// =========================
import { useCallback, useEffect, useState } from 'react'
import { apiFetch } from '../../shared/api.service.js'
import { fmtDate, todayWib } from '../../shared/dates.js'
import FormField from '../../shared/FormField.jsx'
import MoneyInput from '../../shared/MoneyInput.jsx'
import { formatRp } from '../../shared/money.js'
import { Collapsible, PagedList } from '../../shared/Collapsible.jsx'
import { useToast } from '../../shared/Toast.jsx'
import VoidAction from '../../shared/VoidAction.jsx'
import NoteText from '../../shared/NoteText.jsx'
import { t } from '../../i18n/index.js'
import Sheet from '../../shared/Sheet.jsx'
import { codeLabel } from '../../shared/codeLabel.js'

const vTYPE = {
  INCOME: 'bg-success-soft text-success',
  EXPENSE: 'bg-danger-soft text-danger',
  TRANSFER: 'bg-info-soft text-link',
}

function ConfirmForm({ vItem, onDone, onCancel }) {
  const toast = useToast()
  const [sAmount, setAmount] = useState(String(vItem.SuggestedAmount))
  const [sDate, setDate] = useState(vItem.DueDate <= todayWib() ? vItem.DueDate : todayWib())
  const [bBusy, setBusy] = useState(false)

  async function submit(e) {
    e.preventDefault()
    setBusy(true)
    try {
      const vRes = await apiFetch(`/recurring/items/${vItem.ItemId}/confirm`, {
        sMethod: 'POST',
        vBody: { amount: sAmount || '0', date: sDate },
      })
      toast.success(t('nameConfirmed', { name: vItem.Name }))
      vRes.Warnings?.forEach((s) => toast.info(s))
      onDone()
    } catch (vErr) {
      toast.error(vErr.message)
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <MoneyInput
          sLabel={vItem.Mode === 'ADJUSTMENT' ? t('actualAmountThisMonth') : t('amount')}
          sValue={sAmount}
          onChange={setAmount}
          sHint={vItem.Mode === 'ADJUSTMENT' ? t('preFilledWithLastMonthS') : ''}
        />
        <FormField sLabel={t('date')} type="date" value={sDate} max={todayWib()} onChange={(e) => setDate(e.target.value)} />
      </div>
      <div className="flex gap-2">
        <button
          type="submit"
          disabled={bBusy}
          className="btn btn-primary"
        >
          {bBusy ? t('saving') : t('confirm')}
        </button>
        <button type="button" onClick={onCancel} className="btn">
          {t('cancel')}
        </button>
      </div>
    </form>
  )
}

export default function ToConfirmList({ sPeriod, nVersion, onChanged }) {
  const toast = useToast()
  const [vData, setData] = useState(null)
  const [nOpen, setOpen] = useState(0)

  const load = useCallback(() => {
    const sQ = sPeriod ? `?period=${sPeriod}` : ''
    apiFetch(`/recurring/items${sQ}`).then(setData).catch(() => setData(null))
  }, [sPeriod])

  useEffect(load, [load, nVersion])

  if (!vData || vData.Items.length === 0) return null

  const changed = () => {
    setOpen(0)
    load()
    onChanged()
  }

  async function act(vItem, sAction, vBody) {
    try {
      await apiFetch(`/recurring/items/${vItem.ItemId}/${sAction}`, { sMethod: 'POST', vBody })
      toast.success(sAction === 'skip' ? t('nameSkipped', { name: vItem.Name }) : t('nameBackToToConfirm', { name: vItem.Name }))
      changed()
    } catch (vErr) {
      toast.error(vErr.message)
    }
  }

  return (
    <Collapsible
      sTitle={
        <>
          {t('recurThisPeriod')} {vData.DueCount > 0 && <span className="ml-1 rounded-full bg-warning px-2 text-xs text-white">{t('recurPendingBadge', { n: vData.DueCount })}</span>}
        </>
      }
      sSub={t('recurringItemsForThisPeriodThey')}
    >
      <PagedList
        aItems={vData.Items}
        sTag="ul"
        sResetKey={sPeriod}
        renderItem={(v) => (
          <li key={v.ItemId} className={`py-3 ${v.Status === 'SKIPPED' ? 'opacity-60' : ''}`}>
            <div className="flex items-start gap-3">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold text-ink">{v.Name}</span>
                  <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${vTYPE[v.Type]}`}>
                    {v.Type === 'TRANSFER' ? t('transferTrftype', { trfType: codeLabel(v.TrfType) }) : v.Type === 'INCOME' ? t('income2') : t('expense')}
                  </span>
                  {v.Mode === 'ADJUSTMENT' && (
                    <span className="rounded-full bg-sunken px-2 py-0.5 text-xs text-muted">{t('varies')}</span>
                  )}
                  {v.Status === 'CONFIRMED' && (
                    <span className="rounded-full bg-success-soft px-2 py-0.5 text-xs font-semibold text-success">{t('confirmed')}</span>
                  )}
                  {v.Status === 'SKIPPED' && (
                    <span className="rounded-full bg-sunken px-2 py-0.5 text-xs text-muted">{t('skipped')}</span>
                  )}
                  {v.Status === 'PENDING' && !v.IsDue && (
                    <span className="rounded-full bg-sunken px-2 py-0.5 text-xs text-muted">{t('upcoming')}</span>
                  )}
                </div>
                <p className="text-xs text-muted">
                  {fmtDate(v.DueDate)} · {v.Wallet}
                  {v.ToWallet && ` → ${v.ToWallet}`}
                </p>
                <p className="text-xs">
                  <NoteText sText={v.Note} />
                </p>
              </div>
              <span className="font-semibold whitespace-nowrap text-ink">
                {formatRp(v.ActualAmount ?? v.PlanAmount)}
              </span>
            </div>

            {v.Status === 'PENDING' && (
              <div className="mt-1 flex items-center justify-end gap-4 text-sm">
                <button type="button" onClick={() => act(v, 'skip', { note: null })} className="text-muted hover:underline">
                  {t('skipThisMonth')}
                </button>
                <button
                  type="button"
                  onClick={() => setOpen(v.ItemId)}
                  className="btn btn-primary btn-sm"
                >
                  {t('confirm')}
                </button>
              </div>
            )}
            {nOpen === v.ItemId && (
              <Sheet sTitle={`${t('confirm')} · ${v.Name}`} onClose={() => setOpen(0)}>
                <ConfirmForm vItem={v} onDone={changed} onCancel={() => setOpen(0)} />
              </Sheet>
            )}
            {v.Status === 'SKIPPED' && (
              <div className="mt-1 flex justify-end text-sm">
                <button type="button" onClick={() => act(v, 'unskip')} className="text-link hover:underline">
                  {t('restore')}
                </button>
              </div>
            )}
            {v.Status === 'CONFIRMED' && (
              <div className="mt-1 flex justify-end text-sm">
                <VoidAction
                  sPath={`/recurring/items/${v.ItemId}/undo`}
                  sLabel={t('undoConfirm')}
                  sConfirm={t('undo')}
                  sSuccess={t('confirmationUndone')}
                  onDone={changed}
                />
              </div>
            )}
          </li>
        )}
      />
    </Collapsible>
  )
}
