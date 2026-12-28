// =========================
// DAFTAR TEMPLATE TRANSAKSI BERULANG (gaji, listrik, wifi, uang bulanan ke pasangan, ...)
// =========================
import { useConfirm } from '../../shared/useConfirm.jsx'
import Sheet from '../../shared/Sheet.jsx'
import { useCallback, useEffect, useState } from 'react'
import { apiFetch } from '../../shared/api.service.js'
import { formatRp } from '../../shared/money.js'
import { periodLabel } from '../../shared/dates.js'
import { useToast } from '../../shared/Toast.jsx'
import RecurringForm from './RecurringForm.jsx'
import { t as tr } from '../../i18n/index.js'
import { useReloadOnLang } from '../../shared/events.js'
import { Note } from '../../shared/Explain.jsx'

export default function RecurringPanel({ onChanged }) {
  const toast = useToast()
  const [vData, setData] = useState(null)
  const [vEdit, setEdit] = useState(null) // null | 'new' | template
  const [ask, confirmNode] = useConfirm()

  const load = useCallback(() => {
    apiFetch('/recurring').then(setData).catch((e) => toast.error(e.message))
  }, [toast])

  useEffect(load, [load])
  useReloadOnLang(load)

  if (!vData) return <p className="text-sm text-muted">{tr('loading')}</p>

  const saved = () => {
    setEdit(null)
    load()
    onChanged()
  }

  async function toggle(vT) {
    if (vT.Active && !(await ask({ sTitle: tr('recurStopT', { name: vT.Name }), sBody: tr('recurStopB'), sOk: tr('stop') }))) return
    try {
      await apiFetch(`/recurring/${vT.RecurringId}/active`, { sMethod: 'POST', vBody: { active: !vT.Active } })
      toast.success(vT.Active ? tr('nameStopped', { name: vT.Name }) : tr('nameResumed', { name: vT.Name }))
      saved()
    } catch (vErr) {
      toast.error(vErr.message)
    }
  }

  return (
    <section className="card space-y-3 p-5">
      <div className="flex items-center gap-3">
        <h3 className="card-title">{tr('recurringItems')}</h3>
        {vEdit === null && vData.Options.MyWallets.length > 0 && (
          <button
            type="button"
            onClick={() => setEdit('new')}
            className="ml-auto btn btn-primary btn-sm"
          >
            {tr('new')}
          </button>
        )}
      </div>
      <Note className="text-xs text-muted">
        {tr('everyPeriodEachActiveItemAppears')}
      </Note>
      {vEdit === 'new' && (
        <Sheet sTitle={tr('sheetNewRecurring')} onClose={() => setEdit(null)} sWidth="sm:max-w-xl" bStatic>
          <RecurringForm vOptions={vData.Options} onSaved={saved} onCancel={() => setEdit(null)} />
        </Sheet>
      )}
      {vData.Templates.length === 0 && vEdit === null && (
        <p className="text-sm text-muted">{tr('noRecurringItemsYetEG')}</p>
      )}
      <ul className="divide-y divide-line">
        {vData.Templates.map((t) =>
          vEdit?.RecurringId === t.RecurringId ? (
            <Sheet key={t.RecurringId} sTitle={tr('sheetEditRecurring')} onClose={() => setEdit(null)} sWidth="sm:max-w-xl" bStatic>
              <RecurringForm vOptions={vData.Options} vTpl={t} onSaved={saved} onCancel={() => setEdit(null)} />
            </Sheet>
          ) : (
            <li key={t.RecurringId} id={`recur-${t.RecurringId}`} className={`flex flex-wrap items-center gap-x-3 gap-y-1 py-3 ${t.Active ? '' : 'opacity-50'}`}>
              <div className="min-w-0 flex-1">
                <p className="font-semibold text-ink">
                  {t.Name}
                  {!t.Active && <span className="ml-2 text-xs text-muted">{tr('stopped')}</span>}
                </p>
                <p className="text-xs text-muted">
                  {t.Type === 'TRANSFER' ? tr('transferWalletTowallet', { wallet: t.Wallet, toWallet: t.ToWallet }) : `${t.Type === 'INCOME' ? tr('income2') : tr('expense')} · ${t.Wallet}`} {tr('everyDay')} {t.DayOfMonth}
                  {t.Mode === 'ADJUSTMENT' && tr('amountVaries')}
                  {t.EndDate && tr('untilEnddate', { endDate: t.EndDate })}
                  {t.EveryMonths > 1 && ` · ${tr('everyNMonths', { n: t.EveryMonths })}`}
                  {t.EveryMonths > 1 && t.NextDue && ` · ${tr('nextDueMonth', { m: periodLabel(t.NextDue) })}`}
                </p>
              </div>
              <span className="font-semibold text-ink">{formatRp(t.Amount)}</span>
              <div className="flex w-full justify-end gap-3 text-sm sm:w-auto">
                {t.Active && (
                  <button type="button" onClick={() => setEdit(t)} className="text-link hover:underline">
                    {tr('edit')}
                  </button>
                )}
                <button type="button" onClick={() => toggle(t)} className="text-muted hover:underline">
                  {t.Active ? tr('stop') : tr('resume')}
                </button>
              </div>
            </li>
          ),
        )}
      </ul>
      {confirmNode}
    </section>
  )
}
