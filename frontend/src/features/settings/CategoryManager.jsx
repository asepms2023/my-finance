// Kategori (dipakai berdua): tambah, ganti nama, nonaktifkan / aktifkan. Tidak ada hapus agar laporan lama utuh.
// Tanda: Regular (income tetap, dipakai untuk rencana & rata-rata) dan Fixed (pengeluaran tetap, tidak dipotong Fit to cap).
import { useEffect, useState } from 'react'
import { apiFetch } from '../../shared/api.service.js'
import { PagedList } from '../../shared/Collapsible.jsx'
import { useToast } from '../../shared/Toast.jsx'
import { t } from '../../i18n/index.js'

const sINPUT = 'input input-sm'

function Row({ r, onSaved }) {
  const toast = useToast()
  const [bEdit, setEdit] = useState(false)
  const [sName, setName] = useState(r.Name)
  const [bBusy, setBusy] = useState(false)
  async function call(sPath, sMethod, vBody) {
    setBusy(true)
    try {
      const d = await apiFetch(sPath, { sMethod, vBody })
      onSaved(d)
      setEdit(false)
    } catch (e) {
      toast.error(e.message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className={`flex flex-wrap items-center gap-2 py-2 text-sm ${r.Active ? '' : 'opacity-60'}`}>
      {bEdit ? (
        <form
          onSubmit={(e) => (e.preventDefault(), call(`/categories/${r.CategoryId}`, 'PUT', { name: sName }))}
          className="flex flex-1 flex-wrap gap-2"
        >
          <input value={sName} onChange={(e) => setName(e.target.value)} maxLength={40} className={`${sINPUT} min-w-0 flex-1`} autoFocus />
          <button type="submit" disabled={bBusy} className="btn btn-primary btn-sm">
            {t('save')}
          </button>
          <button type="button" onClick={() => (setEdit(false), setName(r.Name))} className="btn btn-sm">
            {t('cancel')}
          </button>
        </form>
      ) : (
        <>
          <span className="min-w-0 flex-1">
            <span className="font-medium text-ink">{r.Name}</span>
            <span className="ml-2 text-xs text-muted">
              {r.Used} {t('transactionS')}{r.Recurring ? t('recurringRecurring2', { recurring: r.Recurring }) : ''}
              {!r.Active && t('inactive')}
              {r.Locked && t('system')}
            </span>
          </span>
          {(r.Type === 'INCOME' || r.Type === 'EXPENSE') && (
            <label
              className="flex items-center gap-1 text-xs text-muted"
              title={
                r.Type === 'INCOME'
                  ? t('yesRegularIncomeSalaryUsedFor')
                  : t('yesFixedExpenseFamilySubscriptionsBills')
              }
            >
              <input
                type="checkbox"
                disabled={bBusy}
                checked={r.Type === 'INCOME' ? r.Regular : r.Fixed}
                onChange={(e) =>
                  call(`/categories/${r.CategoryId}/flag`, 'POST', {
                    flag: r.Type === 'INCOME' ? 'regular' : 'fixed',
                    value: e.target.checked,
                  })
                }
                className="h-4 w-4"
              />
              {r.Type === 'INCOME' ? t('regular') : t('fixed')}
            </label>
          )}
          {r.Type === 'INCOME' && (
            <label className="flex items-center gap-1 text-xs text-muted" title={t('refundFlagHint')}>
              <input
                type="checkbox"
                disabled={bBusy}
                checked={Boolean(r.Refund)}
                onChange={(e) => call(`/categories/${r.CategoryId}/flag`, 'POST', { flag: 'refund', value: e.target.checked })}
                className="h-4 w-4"
              />
              {t('refundFlag')}
            </label>
          )}
          {!r.Locked && (
            <>
              <button type="button" onClick={() => setEdit(true)} className="text-link hover:underline">
                {t('rename')}
              </button>
              <button
                type="button"
                disabled={bBusy}
                onClick={() => call(`/categories/${r.CategoryId}/active`, 'POST', { active: !r.Active })}
                className={r.Active ? 'text-muted hover:underline' : 'text-link hover:underline'}
              >
                {r.Active ? t('deactivate') : t('activate')}
              </button>
            </>
          )}
        </>
      )}
    </div>
  )
}

export default function CategoryManager() {
  const toast = useToast()
  const [vData, setData] = useState(null)
  const [sName, setName] = useState('')
  const [sType, setType] = useState('EXPENSE')
  const [bBusy, setBusy] = useState(false)
  useEffect(() => {
    apiFetch('/categories').then(setData).catch(() => setData({ Expense: [], Income: [] }))
  }, [])
  if (!vData) return <p className="text-sm text-muted">{t('loading')}</p>

  async function add(e) {
    e.preventDefault()
    setBusy(true)
    try {
      setData(await apiFetch('/categories', { sMethod: 'POST', vBody: { name: sName, type: sType } }))
      toast.success(t('v1Added', { v1: sName.trim() }))
      setName('')
    } catch (vErr) {
      toast.error(vErr.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted">
        {t('sharedByBothOfYouA')} <b>{t('regular')}</b> {t('forFixedIncomeSalaryAnd')} <b>{t('fixed')}</b> {t('forFixedExpensesFamilySubscriptionsBills')}
      </p>
      <form onSubmit={add} noValidate className="flex flex-wrap gap-2">
        <select value={sType} onChange={(e) => setType(e.target.value)} className={sINPUT} aria-label={t('categoryType')}>
          <option value="EXPENSE">{t('expense')}</option>
          <option value="INCOME">{t('income2')}</option>
        </select>
        <input value={sName} onChange={(e) => setName(e.target.value)} maxLength={40} placeholder={t('eGPersonalCare')} className={`${sINPUT} min-w-0 flex-1`} />
        <button type="submit" disabled={bBusy || sName.trim().length < 2} className="btn btn-primary">
          {t('addCategory')}
        </button>
      </form>
      {[
        [t('expense'), vData.Expense],
        [t('income2'), vData.Income],
      ].map(([sTitle, aRows]) => (
        <div key={sTitle}>
          <p className="text-xs font-semibold tracking-wide text-muted uppercase">
            {sTitle} ({aRows.length})
          </p>
          <PagedList aItems={aRows} renderItem={(r) => <Row key={`${r.CategoryId}-${r.Name}-${r.Active}-${r.Regular}-${r.Fixed}-${r.Refund}`} r={r} onSaved={setData} />} />
        </div>
      ))}
    </div>
  )
}
