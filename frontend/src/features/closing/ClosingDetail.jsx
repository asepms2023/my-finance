// Detail satu periode: OPEN -> 3 langkah (cek item, cocokkan saldo, tutup); CLOSED -> angka tersimpan & Reopen
import { Calc, InfoIcon } from '../../shared/Explain.jsx'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { apiFetch } from '../../shared/api.service.js'
import { fmtDate } from '../../shared/dates.js'
import FormField from '../../shared/FormField.jsx'
import { formatRp } from '../../shared/money.js'
import { useToast } from '../../shared/Toast.jsx'
import ReconcileCard from './ReconcileCard.jsx'
import Icon from '../../shared/Icon.jsx'
import { t } from '../../i18n/index.js'
import Sheet from '../../shared/Sheet.jsx'

function Step({ n, sTitle, sState, children }) {
  const sCls = { ok: 'bg-success text-white', warn: 'bg-warning text-white' }[sState] || 'bg-line-strong text-muted'
  return (
    <section className="card p-5">
      <div className="mb-3 flex items-center gap-2">
        <span className={`flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold ${sCls}`}>{sState === 'ok' ? <Icon sName="check" className="h-3.5 w-3.5" /> : n}</span>
        <h3 className="card-title">{sTitle}</h3>
      </div>
      {children}
    </section>
  )
}

function Checklist({ c, sCode }) {
  const aDbl = c.Doubles || []
  const nAll = c.Recurring.length + c.Splits.length + c.Bills.length + aDbl.length
  if (!nAll) return <p className="text-sm text-success">{t('nothingLeftToConfirmInThis')}</p>
  return (
    <div className="space-y-3 text-sm">
      {c.Recurring.length > 0 && (
        <div>
          <p className="font-medium text-body">
            {c.Recurring.length} {t('recurringItemSNotConfirmed')} <span className="text-warning">{t('willBeSkipped')}</span>
          </p>
          {c.Recurring.map((r, i) => (
            <p key={i} className="text-muted">
              {r.Owner} · {r.Name} · {fmtDate(r.Due)} · {formatRp(r.Amount)}
            </p>
          ))}
          <Link to={`/transactions?period=${sCode}`} className="text-xs text-link">{t('confirmThemFirst')}</Link>
        </div>
      )}
      {c.Splits.length > 0 && (
        <div>
          <p className="font-medium text-body">
            {c.Splits.length} {t('splitBillShareSNotConfirmed')} <span className="text-warning">{t('willBeSkipped')}</span>
          </p>
          {c.Splits.map((r, i) => (
            <p key={i} className="text-muted">
              {t('possShareFrom', { name: r.Owner, from: r.From })} · {r.Category} · {fmtDate(r.Date)} · {formatRp(r.Amount)}
            </p>
          ))}
          <Link to={`/transactions?period=${sCode}&type=SPLIT`} className="text-xs text-link">{t('openSplitBills')}</Link>
        </div>
      )}
      {c.Bills.length > 0 && (
        <div>
          <p className="font-medium text-body">{c.Bills.length} {t('installmentBillSDueInThis')}</p>
          {c.Bills.map((r, i) => (
            <p key={i} className="text-muted">
              {r.Owner} · {r.Provider} {r.Seq}/{r.Tenor} {t('due')} {fmtDate(r.Due)} {t('left2')} {formatRp(r.Left)}
              {r.NeedConfirm && <span className="text-warning"> {t('amountNotConfirmed')}</span>}
            </p>
          ))}
          <p className="text-xs text-muted">{t('theyStayUnpaidAfterClosingAnd')}</p>
          <Link to={`/installments?period=${sCode}`} className="text-xs text-link">{t('openBills')}</Link>
        </div>
      )}
      {aDbl.length > 0 && (
        <div className="rounded-lg bg-warning-soft px-3 py-2">
          {aDbl.map((r, i) => (
            <p key={i} className="text-warning">
              {t('dupClosingRow', { recur: r.Recurring, ra: formatRp(r.RecurAmount), bill: r.Provider, ba: formatRp(r.BillAmount) })}
            </p>
          ))}
          <p className="text-xs text-muted">{t('dupClosingHint')} {t('dupClosingEx')}</p>
          <span className="flex gap-3 text-xs">
            <Link to={`/transactions?period=${sCode}`} className="text-link">{t('recurringItems')} →</Link>
            <Link to={`/installments?period=${sCode}`} className="text-link">{t('openBills')}</Link>
          </span>
        </div>
      )}
    </div>
  )
}

const nFmt = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 0 })

function Summary({ aRows, bSaved }) {
  // [kunci, label, penjelasan ⓘ, link asal]
  const aCols = [
    ['Total', t('totalMoney'), t('clTotalTip'), '/wallets'],
    ['Debt', t('debtLeft'), t('clDebtTip'), '/installments'],
    ['Net', t('net2'), t('clNetTip')],
    ['Income', t('income2'), t('clIncomeTip'), '/transactions'],
    ['Routine', t('routineSpending'), t('advRoutineMeaning'), '/transactions'],
    ['Cap', t('expenseCap2'), t('calcMeanCap'), '/budgets'],
    ['Deposited', t('putIntoSavings'), t('clDepositTip'), '/savings'],
    ['UsedPlanned', t('usedFromSavingsPlanned'), t('clUsedTip'), '/savings'],
  ]
  return (
    <div className="tbl-scroll">
      <table className="w-full text-xs sm:text-sm">
        <thead className="thead-acc">
          <tr className="text-left text-xs text-muted">
            <th className="py-1 font-medium">{t('atPeriodEndRp')}</th>
            {aRows.map((r) => (
              <th key={r.UserId} className={`py-1 pl-3 text-right align-bottom font-medium ${r.UserId === 0 ? 'text-heading' : ''}`}>{r.UserId === 0 ? t('kita') : r.Name}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {aCols.map(([k, s, sTip, sTo]) => (
            <tr key={k} className="border-t border-line">
              <td className="py-1.5 pr-1 text-muted">
                {s}
                <InfoIcon sTitle={s}>
                  <Calc sMeaning={sTip} aFrom={sTo ? [{ sLabel: t('clOpenMenu'), sTo }] : []} />
                </InfoIcon>
              </td>
              {aRows.map((r) => (
                <td key={r.UserId} className={`py-1.5 pl-3 text-right whitespace-nowrap tabular-nums ${r.UserId === 0 ? 'font-semibold text-heading' : ''}`}>{nFmt.format(r[k] ?? 0)}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-2 text-xs text-muted">
        {bSaved ? t('savedWhenThePeriodWasClosed') : t('previewOfWhatWillBeSaved')}
      </p>
    </div>
  )
}

function CloseBox({ s, onDone }) {
  const toast = useToast()
  const [bAsk, setAsk] = useState(false)
  const [bBusy, setBusy] = useState(false)
  const c = s.Checklist
  const nSkip = c.Recurring.length + c.Splits.length
  const r = s.Reconcile
  async function close() {
    setBusy(true)
    try {
      await apiFetch(`/closing/${s.Code}/close`, { sMethod: 'POST' })
      toast.success(t('labelClosed', { label: s.Label }))
      onDone()
    } catch (e) {
      toast.error(e.message)
      setBusy(false)
    }
  }
  if (s.CloseBlock) return <p className="rounded-xl bg-sunken p-3 text-sm text-muted">{s.CloseBlock}.</p>
  return (
    <div className="flex flex-wrap items-center gap-3">
      <button type="button" onClick={() => setAsk(true)} className="btn btn-strong">
        {t('close')} {s.Label}
      </button>
      {s.AutoCloseOn && <span className="text-xs text-muted">{t('ifNobodyClosesItItCloses')} {fmtDate(s.AutoCloseOn)}.</span>}
      {bAsk && (
    <Sheet sTitle={`${t('close')} ${s.Label}?`} onClose={() => setAsk(false)}>
    <div className="space-y-3 text-sm">
      <ul className="list-disc space-y-1 pl-5 text-body">
        <li>{t('allTransactionsTransfersBillPaymentsGoal')}</li>
        {nSkip > 0 && <li>{nSkip} {t('unconfirmedItemSWillBeSkipped')}</li>}
        {r.Checked < r.Total && <li className="text-warning">{r.Total - r.Checked} {t('walletSNotCheckedAgainstThe')}</li>}
        {r.Mismatch > 0 && <li className="text-warning">{r.Mismatch} {t('walletSDonTMatchThe')}</li>}
        <li>{t('youCanReopenItLaterUp')}</li>
      </ul>
      <div className="flex justify-end gap-2">
        <button type="button" onClick={() => setAsk(false)} className="btn">
          {t('cancel')}
        </button>
        <button type="button" onClick={close} disabled={bBusy} className="btn btn-strong">
          {bBusy ? t('closing') : t('yesCloseIt')}
        </button>
      </div>
    </div>
    </Sheet>
      )}
    </div>
  )
}

function ReopenBox({ s, onDone }) {
  const toast = useToast()
  const [bOpen, setOpen] = useState(false)
  const [sReason, setReason] = useState('')
  const [bBusy, setBusy] = useState(false)
  if (s.ReopenBlock) return <p className="text-sm text-muted">{s.ReopenBlock}.</p>
  async function reopen(e) {
    e.preventDefault()
    setBusy(true)
    try {
      const d = await apiFetch(`/closing/${s.Code}/reopen`, { sMethod: 'POST', vBody: { reason: sReason } })
      toast.success(t('reopenedLengthPeriodS', { length: d.Reopened.length }))
      onDone()
    } catch (e2) {
      toast.error(e2.message)
      setBusy(false)
    }
  }
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="btn">
        {t('reopenToCorrect')}
      </button>
      {bOpen && (
    <Sheet sTitle={t('reopenToCorrect')} onClose={() => setOpen(false)}>
    <form onSubmit={reopen} noValidate className="space-y-3 text-sm">
      {s.WillReopen.length > 1 && (
        <p className="text-warning">
          {t('thesePeriodsWillBeReopenedToo')} {s.WillReopen.map((p) => p.Label).join(', ')}.
        </p>
      )}
      <FormField sLabel={t('reason')} value={sReason} maxLength={200} onChange={(e) => setReason(e.target.value)} placeholder={t('eGForgotToRecordA')} required />
      <div className="flex justify-end gap-2">
        <button type="button" onClick={() => setOpen(false)} className="btn">
          {t('cancel')}
        </button>
        <button type="submit" disabled={bBusy} className="btn btn-primary">
          {bBusy ? t('reopening') : t('reopen')}
        </button>
      </div>
    </form>
    </Sheet>
      )}
    </>
  )
}

export default function ClosingDetail({ s, onChanged }) {
  if (s.Status !== 'OPEN') {
    return (
      <section className="card space-y-4 p-5">
        <div>
          <p className="text-sm font-medium text-muted">
            {s.Status === 'LOCKED' ? t('lockedPermanently') : s.AutoClosed ? t('closedAutomaticallyBalancesNotChecked') : t('closed')}
            {s.ClosedBy && t('byClosedby', { closedBy: s.ClosedBy })}
            {s.Closed && t('onV1', { v1: fmtDate(s.Closed.slice(0, 10)) })}
          </p>
        </div>
        <Summary aRows={s.Summary} bSaved={s.SummarySaved} />
        {s.Status === 'CLOSED' && <ReopenBox s={s} onDone={onChanged} />}
      </section>
    )
  }
  const c = s.Checklist
  const r = s.Reconcile
  const nOpen = c.Recurring.length + c.Splits.length + c.Bills.length
  return (
    <div className="space-y-4">
      {s.ReopenReason && (
        <p className="rounded-xl bg-warning-soft p-3 text-sm text-warning">
          {t('reopenedBy')} {s.ReopenedBy}: “{s.ReopenReason}”
        </p>
      )}
      <Step n={1} sTitle={t('finishWhatSLeft')} sState={nOpen ? 'warn' : 'ok'}>
        <Checklist c={c} sCode={s.Code} />
      </Step>
      <Step n={2} sTitle={t('checkBalancesCheckedTotal', { checked: r.Checked, total: r.Total })} sState={r.Checked === r.Total && !r.Mismatch ? 'ok' : r.Mismatch ? 'warn' : ''}>
        <ReconcileCard key={s.Code} sCode={s.Code} vRec={r} onSaved={onChanged} />
      </Step>
      <Step n={3} sTitle={t('closeLabel', { label: s.Label })}>
        <Summary aRows={s.Summary} bSaved={false} />
        <div className="mt-4">
          <CloseBox s={s} onDone={onChanged} />
        </div>
      </Step>
    </div>
  )
}
