// Satu kontrak: ringkasan, bunga (Formula G), jadwal lengkap, aksi
import { useConfirm } from '../../shared/useConfirm.jsx'
import { useEffect, useState } from 'react'
import { apiFetch } from '../../shared/api.service.js'
import { Chevron, PagedList } from '../../shared/Collapsible.jsx'
import { fmtDate, todayWib } from '../../shared/dates.js'
import FormField from '../../shared/FormField.jsx'
import MoneyInput from '../../shared/MoneyInput.jsx'
import { formatRp } from '../../shared/money.js'
import { useToast } from '../../shared/Toast.jsx'
import VoidAction from '../../shared/VoidAction.jsx'
import BillRow from './BillRow.jsx'
import ContractForm from './ContractForm.jsx'
import { lazy, t } from '../../i18n/index.js'
import Sheet from '../../shared/Sheet.jsx'
import { useSticky } from '../../shared/sticky.js'
import { useReloadOnLang } from '../../shared/events.js'
import { codeLabel } from '../../shared/codeLabel.js'

export const vLIAB = lazy(() => ({ PAYLATER: t('paylater'), CREDITCARD: t('cardInstallment'), LOAN: t('loan'), OTHER: t('other') }))

function CloseEarlyForm({ vC, onDone, onCancel }) {
  const toast = useToast()
  const [ask, confirmNode] = useConfirm()
  const [sAmount, setAmount] = useState('')
  const [sDate, setDate] = useState(todayWib())
  const [bBusy, setBusy] = useState(false)
  async function submit(e) {
    e.preventDefault()
    if (!(await ask({ sTitle: t('closeEarlyT', { name: vC.Provider || '' }), sBody: t('upcomingBillsThatAreNotConfirmed'), sOk: t('createPayoffBill') }))) return
    setBusy(true)
    try {
      const vRes = await apiFetch(`/installments/${vC.InstallmentId}/close-early`, {
        sMethod: 'POST',
        vBody: { payoffAmount: sAmount || '0', dueDate: sDate },
      })
      toast.success(t('payoffBillCreatedCancelledUpcomingBill', { cancelled: vRes.Cancelled }))
      onDone()
    } catch (vErr) {
      toast.error(vErr.message)
      setBusy(false)
    }
  }
  return (
    <form onSubmit={submit} noValidate className="space-y-3">
      <p className="text-sm text-muted">
        {t('upcomingBillsThatAreNotConfirmed')}
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        <MoneyInput sLabel={t('payoffAmountFromTheProviderApp')} sValue={sAmount} onChange={setAmount} />
        <FormField sLabel={t('payoffDate')} type="date" value={sDate} onChange={(e) => setDate(e.target.value)} />
      </div>
      <div className="flex gap-2">
        <button type="submit" disabled={bBusy} className="btn btn-primary">
          {t('createPayoffBill')}
        </button>
        <button type="button" onClick={onCancel} className="btn">
          {t('cancel')}
        </button>
      </div>
      {confirmNode}
    </form>
  )
}

export default function ContractCard({ vC, vOptions, onChanged }) {
  const [bOpen, setOpen] = useSticky(`inst.contract.${vC.InstallmentId}`, false)
  const [vDetail, setDetail] = useState(null)
  const [sMode, setMode] = useState('') // '' | 'edit' | 'close'
  const vI = vC.Interest || {}
  const nPct = vC.ActiveCount ? Math.round((vC.PaidCount / vC.ActiveCount) * 100) : 0

  const loadDetail = () => apiFetch(`/installments/${vC.InstallmentId}`).then(setDetail).catch(() => {})
  const toggle = () => {
    if (!bOpen) loadDetail()
    setOpen(!bOpen)
  }
  const changed = () => {
    setMode('')
    onChanged()
    if (bOpen) loadDetail()
  }
  // jadwal yang sudah terbuka (diingat dari kunjungan lalu) langsung dimuat; ikut dimuat ulang saat ganti bahasa
  useEffect(() => {
    if (bOpen && !vDetail) loadDetail()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bOpen])
  useReloadOnLang(() => bOpen && loadDetail())

  if (sMode === 'edit') {
    return (
      <Sheet sTitle={t('sheetEditContract')} onClose={() => setMode('')} sWidth="sm:max-w-xl" bStatic>
        <ContractForm vOptions={vOptions} vContract={vC} onSaved={changed} onCancel={() => setMode('')} />
      </Sheet>
    )
  }

  return (
    <div className={`rounded-xl border border-line p-4 ${vC.Status !== 'ACTIVE' ? 'opacity-60' : ''}`}>
      <div className="flex flex-wrap items-start gap-2">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[15px] font-bold text-ink">{vC.Provider}</span>
            <span className="rounded-full bg-sunken px-2 py-0.5 text-xs text-muted">{vLIAB[vC.LiabType]}</span>
            {vC.LiabType === 'CREDITCARD' && (
              <span className={`rounded-full px-2 py-0.5 text-xs ${vC.CardName ? 'bg-sunken text-muted' : 'bg-warning-soft text-warning'}`}>
                {vC.CardName || `${t('cardNotChosen')} · ${t('cardNotChosenHint')}`}
              </span>
            )}
            {vC.Status !== 'ACTIVE' && (
              <span className="rounded-full bg-sunken px-2 py-0.5 text-xs text-muted">{codeLabel(vC.Status)}</span>
            )}
            {vC.Overdue > 0 && (
              <span className="rounded-full bg-danger-soft px-2 py-0.5 text-xs font-semibold text-danger">{vC.Overdue} {t('overdue2')}</span>
            )}
          </div>
          <p className="text-xs text-muted">
            {formatRp(vC.BaseAmount)} × {vC.Tenor} {t('dueDay')} {vC.DueDay} · {fmtDate(vC.FirstDue)} – {fmtDate(vC.LastDue)}
            {vC.DefaultMode === 'ADJUSTMENT' && t('amountVaries')}
          </p>
        </div>
        <div className="text-right">
          <p className="text-xs text-muted">{t('remaining')}</p>
          <p className="font-bold text-danger">{formatRp(vC.Outstanding)}</p>
        </div>
      </div>

      <div className="mt-2 h-2 overflow-hidden rounded-full bg-sunken">
        <div className="h-full bg-success" style={{ width: `${nPct}%` }} />
      </div>
      <p className="mt-1 text-xs text-muted">
        {vC.PaidCount}/{vC.ActiveCount} {t('paid2')}
        {vC.NextDue && t('nextV1V2', { v1: fmtDate(vC.NextDue), v2: formatRp(vC.NextAmount) })}
      </p>

      {vI.InterestTotal !== undefined && (
        <div className="mt-2 grid grid-cols-2 gap-2 rounded-lg bg-sunken p-2 text-xs sm:grid-cols-4">
          <div>
            <p className="text-muted">{t('loan')}</p>
            <p className="font-semibold">{formatRp(vC.Principal)}</p>
          </div>
          <div>
            <p className="text-muted">{t('interestMonth')}</p>
            <p className="font-semibold">
              {formatRp(vI.InterestPerMonth)} ({vI.RatePerMonthPct}%)
            </p>
          </div>
          <div>
            <p className="text-muted">{t('plannedInterest')}</p>
            <p className="font-semibold">
              {formatRp(vI.InterestTotal)} ({vI.RateTotalPct}%)
            </p>
          </div>
          <div>
            <p className="text-muted">{t('projectedTotalCost')}</p>
            <p className="font-semibold text-warning">
              {formatRp(vI.ProjectedCost)} ({vI.ProjectedCostPct}%)
            </p>
          </div>
        </div>
      )}
      {vI.InterestTotal === undefined && vI.AdjustmentTotal !== undefined && vI.AdjustmentTotal - (vI.HistoryAdjustment || 0) !== 0 && (
        <p className="mt-2 text-xs text-warning">
          {t('extraCostFromConfirmedAdjustments')} {formatRp(vI.AdjustmentTotal - (vI.HistoryAdjustment || 0))}
        </p>
      )}
      {vI.HistoryAdjustment !== undefined && vI.HistoryAdjustment !== 0 && (
        <p className="mt-1 text-xs text-warning">
          {vI.HistoryAdjustment > 0 ? t('extraPaidBeforeGoLiveFees') : t('paidLessThanScheduledBeforeGo')}:{' '}
          {formatRp(Math.abs(vI.HistoryAdjustment))} {t('fromTotalAlreadyPaidVs')} {vC.HistPaidCount} ×{' '}
          {formatRp(vC.BaseAmount)})
        </p>
      )}
      {vI.LowInstallment && <p className="mt-1 text-xs text-danger">{t('installmentIsLowerThanPrincipalPer')}</p>}

      <div className="mt-2 flex flex-wrap gap-3 text-sm">
        <button type="button" onClick={toggle} aria-expanded={bOpen} className="flex items-center gap-1 text-link hover:underline">
          <Chevron bOpen={bOpen} />
          {t('schedule')}
        </button>
        {vC.CanEdit && (
          <>
            <button type="button" onClick={() => setMode('edit')} className="text-link hover:underline">
              {t('edit')}
            </button>
            {vC.Locked ? (
              <button type="button" onClick={() => setMode(sMode === 'close' ? '' : 'close')} className="text-muted hover:underline">
                {t('closeEarly')}
              </button>
            ) : (
              <VoidAction
                sPath={`/installments/${vC.InstallmentId}/cancel`}
                sLabel={t('delete')}
                sConfirm={t('confirmDelete')}
                sSuccess={t('installmentDeleted')}
                onDone={onChanged}
              />
            )}
          </>
        )}
      </div>

      {sMode === 'close' && (
        <Sheet sTitle={`${t('closeEarly')} · ${vC.Provider}`} onClose={() => setMode('')}>
          <CloseEarlyForm vC={vC} onDone={changed} onCancel={() => setMode('')} />
        </Sheet>
      )}

      {bOpen && !vDetail && <p className="mt-2 border-t border-line py-2 text-sm text-muted">{t('loading')}</p>}
      {bOpen && vDetail && (
        // 3 baris per halaman, dimulai dari tagihan pertama yang belum lunas
        <PagedList
          aItems={vDetail.Schedules}
          sTag="ul"
          className="mt-2 divide-y divide-line border-t border-line"
          nStartAt={Math.max(0, vDetail.Schedules.findIndex((x) => x.PayStatus !== 'PAID'))}
          renderItem={(s) => (
            <BillRow key={s.ScheduleId} vBill={s} aWallets={vOptions.Wallets} onChanged={changed} bShowProvider={false} />
          )}
        />
      )}
    </div>
  )
}
