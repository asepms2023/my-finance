// Split bill di halaman Income & Expense:
// - Kotak masuk: porsi dari pasangan yang menunggu Confirm (pilih dompet) / Reject
// - Saldo antar pasangan + Settle up
// - Daftar split periode ini (Edit / Void oleh pembuat, Reject oleh pasangan)
import Sheet from '../../shared/Sheet.jsx'
import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { apiFetch } from '../../shared/api.service.js'
import { fmtDate } from '../../shared/dates.js'
import { formatRp } from '../../shared/money.js'
import { Collapsible, PagedList } from '../../shared/Collapsible.jsx'
import { useToast } from '../../shared/Toast.jsx'
import VoidAction from '../../shared/VoidAction.jsx'
import SplitBalanceBanner from './SplitBalanceBanner.jsx'
import SplitForm from './SplitForm.jsx'
import { lazy, t } from '../../i18n/index.js'
import { useSticky } from '../../shared/sticky.js'
import SmartSelect from '../../shared/SmartSelect.jsx'

const vSTATE_CLS = {
  WAITING: 'bg-warning-soft text-warning',
  UNPAID: 'bg-warning-soft text-warning',
  DONE: 'bg-success-soft text-success',
  REJECTED: 'bg-danger-soft text-danger',
  SKIPPED: 'bg-sunken text-muted',
  VOID: 'bg-sunken text-muted',
}
const aFILTERS = lazy(() => ([
  ['ALL', t('all')],
  ['ACTION', t('needsAction')],
  ['DONE', t('settled')],
  ['REJECTED', t('rejectedSkipped')],
  ['VOID', t('void')],
]))

function stateLabel(v) {
  const sOther = v.IsMine ? v.Partner : v.Creator
  if (v.State === 'WAITING') return v.IsMine ? t('waitingForPartnerToConfirm', { partner: v.Partner }) : t('waitingForYouToConfirm')
  if (v.State === 'UNPAID') return v.IsMine ? t('partnerHasnTPaidBackV2', { partner: v.Partner, v2: formatRp(v.Unpaid) }) : t('youHavenTPaidBackV1', { v1: formatRp(v.Unpaid) })
  if (v.State === 'REJECTED') return v.IsMine ? t('rejectedByPartner', { partner: v.Partner }) : t('rejectedByYou')
  if (v.State === 'SKIPPED') return v.IsMine ? t('notConfirmedByPartnerBeforeClosing', { partner: v.Partner }) : t('notConfirmedBeforeClosing')
  if (v.State === 'VOID') return 'void'
  return v.Mode === 'ONEPAYS' ? t('paidBack') : t('confirmedByV1', { v1: v.IsMine ? sOther : 'you' })
}

const fmtTime = (s) => new Date(s).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' })

function ReminderButton({ vRem, sPartner, onDone }) {
  const toast = useToast()
  const [bBusy, setBusy] = useState(false)
  if (!vRem || (vRem.Pending === 0 && !(vRem.Owed > 0))) return null
  async function send() {
    setBusy(true)
    try {
      const d = await apiFetch('/splits/remind', { sMethod: 'POST' })
      toast.success(t(d?.Email ? 'reminderEmailedToPartner' : 'reminderAppOnly', { partner: sPartner }))
      onDone()
    } catch (vErr) {
      toast.error(vErr.message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="flex flex-wrap items-center justify-end gap-2 text-xs text-muted">
      {vRem.LastSent && (
        <span>
          {t('lastReminder')} {fmtTime(vRem.LastSent)} · {vRem.SentRecently}/{vRem.Max} {t('inTheLast6Hours')}
        </span>
      )}
      <button
        type="button"
        disabled={!vRem.CanRemind || bBusy}
        title={vRem.Reason || ''}
        onClick={send}
        className="btn btn-outline btn-sm"
      >
        ✉ {bBusy ? t('sending') : t('remindPartnerByEmail', { partner: sPartner })}
      </button>
      {!vRem.CanRemind && vRem.Reason && (
        <span className="w-full text-right">
          {vRem.NextAt ? t('limitReachedMaxEmailsIn6', { max: vRem.Max, v2: fmtTime(vRem.NextAt) }) : vRem.Reason}
        </span>
      )}
    </div>
  )
}

function InboxRow({ v, aWallets, onDone }) {
  const toast = useToast()
  const vFirst = aWallets.find((w) => w.Type === 'CREDIT' || Number(w.Balance) >= Number(v.MyShare)) || aWallets[0]
  const [sWallet, setWallet] = useState(vFirst ? String(vFirst.WalletId) : '')
  const [bBusy, setBusy] = useState(false)
  const vW = aWallets.find((w) => String(w.WalletId) === sWallet)
  const bEnough = !vW || vW.Type === 'CREDIT' || Number(vW.Balance) >= Number(v.MyShare)
  async function confirm() {
    setBusy(true)
    try {
      await apiFetch(`/splits/${v.SplitId}/confirm`, { sMethod: 'POST', vBody: { walletId: Number(sWallet) || null } })
      toast.success(t('shareConfirmed'))
      onDone()
    } catch (vErr) {
      toast.error(vErr.message)
      setBusy(false)
    }
  }
  return (
    <li className="py-3">
      <div className="flex flex-wrap items-baseline gap-2">
        <span className="font-medium text-danger">{v.Category}</span>
        <span className="text-xs text-muted">
          {fmtDate(v.Date)} {t('from3')} {v.Creator} {t('total2')} {formatRp(v.Total)}
          {v.Note && ` · ${v.Note}`}
        </span>
        <span className="ml-auto font-semibold text-danger">−{formatRp(v.MyShare)}</span>
      </div>
      <div className="mt-2 flex flex-wrap items-center justify-end gap-2 text-sm">
        <SmartSelect value={sWallet} onChange={(e) => setWallet(e.target.value)} className="input input-sm">
          {aWallets.map((w) => (
            <option key={w.WalletId} value={w.WalletId}>
              {w.Name} ({formatRp(w.Balance)})
            </option>
          ))}
        </SmartSelect>
        <VoidAction sPath={`/splits/${v.SplitId}/reject`} sLabel={t('reject')} sConfirm={t('confirmReject')} sSuccess={t('shareRejected')} onDone={onDone} />
        {bEnough ? (
          <button type="button" disabled={bBusy} onClick={confirm} className="btn btn-primary btn-sm">
            {t('confirm')}
          </button>
        ) : (
          <span className="text-xs text-danger">{t('notEnoughIn')} {vW.Name}{t('chooseAnotherWallet')}</span>
        )}
      </div>
    </li>
  )
}

function SplitRow({ v, vOptions, onDone }) {
  const [bEdit, setEdit] = useState(false)
  if (bEdit)
    return (
      <Sheet sTitle={t('sheetEditSplit')} onClose={() => setEdit(false)} sWidth="sm:max-w-xl" bStatic>
        <SplitForm vOptions={vOptions} sPartner={v.Partner} vItem={v} onSaved={() => (setEdit(false), onDone())} onCancel={() => setEdit(false)} />
      </Sheet>
    )
  return (
    <li id={`split-${v.SplitId}`} className={`py-3 ${v.Status === 'VOID' ? 'opacity-50' : ''}`}>
      <div className="flex flex-wrap items-baseline gap-2">
        <span className="font-semibold text-ink">{v.Category}</span>
        <span className={`rounded-full px-2 py-0.5 text-xs ${vSTATE_CLS[v.State] || ''}`}>{stateLabel(v)}</span>
        <span className="ml-auto font-semibold text-ink">{formatRp(v.Total)}</span>
      </div>
      <p className="text-xs text-muted">
        {fmtDate(v.Date)} · {v.Mode === 'ONEPAYS' ? t('creatorPaidInFull', { creator: v.Creator }) : t('eachPaysOwnShare2')} · {v.Creator}{' '}
        {formatRp(v.CreatorShare)} / {v.Partner} {formatRp(v.PartnerShare)}
        {v.Wallet && t('fromWallet2', { wallet: v.Wallet })}
        {v.RejectReason && t('rejectedRejectreason', { rejectReason: v.RejectReason })}
        {v.Note && ` · ${v.Note}`}
      </p>
      {(v.CanEdit || v.CanReject) && (
        <div className="mt-1 flex justify-end gap-3 text-sm">
          {v.CanEdit && (
            <>
              <button type="button" onClick={() => setEdit(true)} className="text-link hover:underline">
                {t('edit')}
              </button>
              <VoidAction sPath={`/splits/${v.SplitId}/void`} sSuccess={t('splitBillVoided')} onDone={onDone} />
            </>
          )}
          {v.CanReject && <VoidAction sPath={`/splits/${v.SplitId}/reject`} sLabel={t('reject')} sConfirm={t('confirmReject')} sSuccess={t('shareRejected')} onDone={onDone} />}
        </div>
      )}
    </li>
  )
}

export default function SplitSection({ sPeriod, vOptions, nVersion, onChanged }) {
  const [vParams] = useSearchParams()
  const [vData, setData] = useState(null)
  const [nLocal, setLocal] = useState(0)
  const [sState, setState] = useSticky('split.state', 'ALL')
  // Periode mengikuti filter periode di halaman Income & Expense
  useEffect(() => {
    if (!sPeriod) return
    apiFetch(`/splits?period=${sPeriod}&state=${sState}`).then(setData).catch(() => setData(null))
  }, [sPeriod, sState, nVersion, nLocal])
  if (!vData) return null
  const bAnySplit = vData.Items.length > 0 || sState !== 'ALL' || vData.Balance.Direction !== 'SETTLED'
  const done = () => (setLocal((n) => n + 1), onChanged())
  const aWallets = (vOptions?.Wallets || []).filter((w) => !w.IsSavings) // dompet tabungan tidak untuk split bill
  const sFocus = vParams.get('focus') || ''
  const bFocus = vParams.get('splits') === '1' && sFocus.startsWith('split-')

  return (
    <>
      {vData.Inbox.length > 0 && (
        <Collapsible
          sTitle={
            <>
              {t('splitBillsToConfirm')} <span className="ml-1 rounded-full bg-warning px-2 text-xs text-white">{vData.Inbox.length}</span>
            </>
          }
          sSub={t('yourShareOfBillsYourPartner')}
        >
          <PagedList
            aItems={vData.Inbox}
            sTag="ul"
            renderItem={(v) => <InboxRow key={v.SplitId} v={v} aWallets={aWallets} onDone={done} />}
          />
        </Collapsible>
      )}
      <SplitBalanceBanner vBalance={vData.Balance} onChanged={done} />
      {bAnySplit && (
        <Collapsible sTitle={t('splitBills')} sSub={t('lengthInThisPeriod', { length: vData.Items.length })} bForceOpen={bFocus}>
          <div className="space-y-2">
            <div className="flex flex-wrap gap-1">
              {aFILTERS.map(([k, s]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setState(k)}
                  className={`rounded-full px-3 py-1 text-xs ${sState === k ? 'sel' : 'border border-line-strong bg-panel text-muted'}`}
                >
                  {s}
                </button>
              ))}
            </div>
            <ReminderButton vRem={vData.Reminder} sPartner={vData.Balance.PartnerName} onDone={done} />
            {vData.Items.length === 0 && <p className="py-2 text-sm text-muted">{t('noSplitBillsMatchThisFilter')}</p>}
          </div>
          <PagedList
            aItems={vData.Items}
            sTag="ul"
            sResetKey={`${sPeriod}-${sState}`}
            bStartAll={bFocus}
            renderItem={(v) => <SplitRow key={v.SplitId} v={v} vOptions={vOptions} onDone={done} />}
          />
        </Collapsible>
      )}
    </>
  )
}
