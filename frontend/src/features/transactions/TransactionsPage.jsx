// =========================
// MYFFAFIN002 - INCOME & EXPENSE
// Transaksi sendiri: tambah / ubah / void. Transaksi pasangan: hanya lihat.
// (Transaksi berulang & Split Bill menyusul)
// =========================
import { useCallback, useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { apiFetch } from '../../shared/api.service.js'
import { Notice } from '../../shared/AuthCard.jsx'
import { formatRp } from '../../shared/money.js'
import PeriodSelect from '../../shared/PeriodSelect.jsx'
import useFocusTarget from '../../shared/useFocusTarget.js'
import RecurringPanel from '../recurring/RecurringPanel.jsx'
import ToConfirmList from '../recurring/ToConfirmList.jsx'
import SplitSection from '../splits/SplitSection.jsx'
import TransactionSection from './TransactionSection.jsx'
import Segmented from '../../shared/Segmented.jsx'
import Icon from '../../shared/Icon.jsx'
import { t } from '../../i18n/index.js'
import { useSticky } from '../../shared/sticky.js'
import { useReloadOnLang } from '../../shared/events.js'
import { Note } from '../../shared/Explain.jsx'

function Card({ sLabel, nValue, sCls, children }) {
  return (
    <div className="card p-4">
      <p className="text-xs text-muted">{sLabel}</p>
      <p className={`mt-1 text-lg font-bold ${sCls}`}>{formatRp(nValue)}</p>
      {children}
    </div>
  )
}

function Breakdown({ aRows }) {
  const aShow = aRows.filter(([, n], i) => i === 0 || n > 0)
  if (aShow.length < 2) return null
  return (
    <div className="mt-1 space-y-0.5 text-xs text-muted">
      {aShow.map(([sLabel, n]) => (
        <p key={sLabel} className="flex justify-between gap-2">
          <span>{sLabel}</span>
          <span>{formatRp(n)}</span>
        </p>
      ))}
    </div>
  )
}

export default function TransactionsPage() {
  const [vParams] = useSearchParams()
  const [sOwner, setOwner] = useSticky('txn.owner', vParams.get('owner') || 'me', Boolean(vParams.get('owner'))) // dari link goal
  const [sPeriod, setPeriod] = useSticky('txn.period', vParams.get('period') || '', Boolean(vParams.get('period'))) // dari link Period Closing
  const [sType, setType] = useState(vParams.get('type') || '')
  const [bVoid, setVoid] = useSticky('txn.void', false)
  const [vData, setData] = useState(null)
  const [vOptions, setOptions] = useState(null)
  const [sError, setError] = useState('')
  const [vEditing, setEditing] = useState(null) // null | 'new' | item
  const [bRecurring, setRecurring] = useState(vParams.get('recurring') === '1')
  const sRecurParam = vParams.get('recurring')
  useEffect(() => {
    if (sRecurParam === '1') setRecurring(true)
  }, [sRecurParam])
  const [nRecurVer, setRecurVer] = useState(0)

  const load = useCallback(() => {
    const sQ = new URLSearchParams({ owner: sOwner, includeVoid: bVoid })
    if (sPeriod) sQ.set('period', sPeriod)
    if (sType) sQ.set('type', sType)
    apiFetch(`/transactions?${sQ}`)
      .then((d) => {
        setData(d)
        setError('')
      })
      .catch((e) => setError(e.message))
    apiFetch('/transactions/options').then(setOptions).catch(() => {})
  }, [sOwner, sPeriod, sType, bVoid])

  useEffect(load, [load])
  useReloadOnLang(load)
  useFocusTarget(Boolean(vData) && (bRecurring || vParams.get('splits') === '1' || (vParams.get('focus') || '').startsWith('txn-')))

  if (sError) return <Notice>{sError}</Notice>
  if (!vData || !vOptions) return <p className="text-sm text-muted">{t('loading')}</p>

  const onSaved = () => {
    setEditing(null)
    load()
  }

  return (
    <div className="page">
      {!vOptions.GoLive && (
        <Notice sType="warn">
          {t('setTheGoLiveDateAnd')}
          <Link to="/settings" className="underline">
            {t('initialSetup')}
          </Link>
          ).
        </Notice>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <PeriodSelect aPeriods={vData.Periods} sValue={vData.Period} onChange={setPeriod} />
        {vData.PartnerName && (
          <Segmented aOptions={[['me', t('me')], ['partner', vData.PartnerName]]} sValue={sOwner} onChange={(k) => (setOwner(k), setEditing(null))} />
        )}
        <select
          value={sType}
          onChange={(e) => setType(e.target.value)}
          className="input input-sm"
        >
          <option value="">{t('allTypes')}</option>
          <option value="INCOME">{t('income2')}</option>
          <option value="EXPENSE">{t('expense')}</option>
          <option value="TRANSFER">{t('transfersWith')} {vData.PartnerName || 'partner'}</option>
          {vData.PartnerName && <option value="SPLIT">{t('splitBills')}</option>}
        </select>
        <label className="flex items-center gap-1 text-sm text-muted">
          <input type="checkbox" checked={bVoid} onChange={(e) => setVoid(e.target.checked)} /> {t('showVoid')}
        </label>
        {sOwner === 'me' && (
          <button
            type="button"
            onClick={() => setRecurring(!bRecurring)}
            className={`ml-auto inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-sm ${
              bRecurring ? 'sel' : 'border-line-strong bg-panel text-muted'
            }`}
          >
            <Icon sName="refresh" className="h-4 w-4" />
            {t('recurring')}
          </button>
        )}
      </div>

      {sOwner === 'me' && bRecurring && <RecurringPanel onChanged={() => setRecurVer((n) => n + 1)} />}
      {sOwner === 'me' && (
        <ToConfirmList sPeriod={vData.Period} nVersion={nRecurVer} onChanged={load} />
      )}
      {sOwner === 'me' && vData.PartnerName && (
        <SplitSection sPeriod={vData.Period} vOptions={vOptions} nVersion={vData.Items.length} onChanged={load} />
      )}

      <div className="grid gap-3 sm:grid-cols-3">
        <Card sLabel={t('moneyIn')} nValue={vData.Summary.MoneyIn} sCls="text-success">
          <Breakdown
            aRows={[
              [t('income2'), vData.Summary.Income],
              [t('fromV1', { v1: vData.PartnerName || 'partner' }), vData.Summary.ReceivedFromPartner],
              [t('paidBackByV1', { v1: vData.PartnerName || 'partner' }), vData.Summary.PaidBack],
            ]}
          />
        </Card>
        <Card sLabel={t('moneyOut')} nValue={vData.Summary.MoneyOut} sCls="text-danger">
          <Breakdown
            aRows={[
              [t('routineExpense'), vData.Summary.RoutineFromWallets ?? vData.Summary.RoutineExpense],
              [t('installments'), vData.Summary.DebtExpense],
              [t('fromSavings'), vData.Summary.FromSavings],
              [t('calcToName', { name: vData.PartnerName || t('partnerWord') }), vData.Summary.SentToPartner],
              [t('paidForV1', { v1: vData.PartnerName || 'partner' }), vData.Summary.PaidForPartner],
              [t('paidBackToV1', { v1: vData.PartnerName || 'partner' }), vData.Summary.PaidBackOut],
            ]}
          />
          {Number(vData.Summary.SharePaidByPartner) > 0 && (
            <Note className="mt-1 text-xs text-muted">
              {t('notCountedYet')} {formatRp(vData.Summary.SharePaidByPartner)} {t('ofYourSplitBillShareWas')}{' '}
              {vData.PartnerName || 'partner'}{t('itLeavesYourWalletWhenYou')}
            </Note>
          )}
        </Card>
        <Card
          sLabel={t('leftOverInOut')}
          nValue={vData.Summary.AfterTransfers}
          sCls={vData.Summary.AfterTransfers < 0 ? 'text-danger' : 'text-heading'}
        >
          {Number(vData.Summary.SplitNet) !== 0 && (
            <Note sTitle={t('howCalculated')} className="mt-1 text-xs text-muted">
              {t('net4')} {formatRp(vData.Summary.AfterTransfers - vData.Summary.SplitNet)} {t('incomeSpending')}{' '}
              {Number(vData.Summary.SplitNet) > 0 ? '+' : '−'} {formatRp(Math.abs(vData.Summary.SplitNet))} {t('splitBillsPaidForPaidBack')}
            </Note>
          )}
        </Card>
      </div>

      <TransactionSection
        vData={vData}
        vOptions={vOptions}
        vEditing={vEditing}
        setEditing={setEditing}
        onSaved={onSaved}
        onChanged={load}
      />
    </div>
  )
}
