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

function Card({ sLabel, nValue, sCls, children }) {
  return (
    <div className="rounded-2xl bg-white p-4 shadow-sm">
      <p className="text-xs text-slate-500">{sLabel}</p>
      <p className={`mt-1 text-lg font-bold ${sCls}`}>{formatRp(nValue)}</p>
      {children}
    </div>
  )
}

function Breakdown({ aRows }) {
  const aShow = aRows.filter(([, n], i) => i === 0 || n > 0)
  if (aShow.length < 2) return null
  return (
    <div className="mt-1 space-y-0.5 text-xs text-slate-500">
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
  const [sOwner, setOwner] = useState('me')
  const [sPeriod, setPeriod] = useState(vParams.get('period') || '') // dari link Period Closing
  const [sType, setType] = useState(vParams.get('type') || '')
  const [bVoid, setVoid] = useState(false)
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
  useFocusTarget(Boolean(vData) && (bRecurring || vParams.get('splits') === '1'))

  if (sError) return <Notice>{sError}</Notice>
  if (!vData || !vOptions) return <p className="text-sm text-slate-500">Loading…</p>

  const onSaved = () => {
    setEditing(null)
    load()
  }

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      {!vOptions.GoLive && (
        <Notice sType="warn">
          Set the go-live date and add wallets first (
          <Link to="/settings" className="underline">
            Initial Setup
          </Link>
          ).
        </Notice>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <PeriodSelect aPeriods={vData.Periods} sValue={vData.Period} onChange={setPeriod} />
        {vData.PartnerName && (
          <div className="flex overflow-hidden rounded-lg border border-slate-300 text-sm">
            {[
              ['me', 'Me'],
              ['partner', vData.PartnerName],
            ].map(([k, s]) => (
              <button
                key={k}
                type="button"
                onClick={() => (setOwner(k), setEditing(null))}
                className={`px-3 py-2 ${sOwner === k ? 'bg-primary text-white' : 'bg-white text-slate-600'}`}
              >
                {s}
              </button>
            ))}
          </div>
        )}
        <select
          value={sType}
          onChange={(e) => setType(e.target.value)}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
        >
          <option value="">All types</option>
          <option value="INCOME">Income</option>
          <option value="EXPENSE">Expense</option>
          <option value="TRANSFER">Transfers with {vData.PartnerName || 'partner'}</option>
          {vData.PartnerName && <option value="SPLIT">Split bills</option>}
        </select>
        <label className="flex items-center gap-1 text-sm text-slate-600">
          <input type="checkbox" checked={bVoid} onChange={(e) => setVoid(e.target.checked)} /> Show void
        </label>
        {sOwner === 'me' && (
          <button
            type="button"
            onClick={() => setRecurring(!bRecurring)}
            className={`ml-auto rounded-lg border px-3 py-2 text-sm ${
              bRecurring ? 'border-primary bg-primary text-white' : 'border-slate-300 bg-white text-slate-600'
            }`}
          >
            ↻ Recurring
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
        <Card sLabel="Money in" nValue={vData.Summary.MoneyIn} sCls="text-success">
          <Breakdown
            aRows={[
              ['Income', vData.Summary.Income],
              [`From ${vData.PartnerName || 'partner'}`, vData.Summary.ReceivedFromPartner],
              [`Paid back by ${vData.PartnerName || 'partner'}`, vData.Summary.PaidBack],
            ]}
          />
        </Card>
        <Card sLabel="Money out" nValue={vData.Summary.MoneyOut} sCls="text-danger">
          <Breakdown
            aRows={[
              ['Routine expense', vData.Summary.RoutineFromWallets ?? vData.Summary.RoutineExpense],
              ['Installments', vData.Summary.DebtExpense],
              ['From savings', vData.Summary.FromSavings],
              [`To ${vData.PartnerName || 'partner'}`, vData.Summary.SentToPartner],
              [`Paid for ${vData.PartnerName || 'partner'}`, vData.Summary.PaidForPartner],
              [`Paid back to ${vData.PartnerName || 'partner'}`, vData.Summary.PaidBackOut],
            ]}
          />
          {Number(vData.Summary.SharePaidByPartner) > 0 && (
            <p className="mt-1 text-xs text-slate-500">
              Not counted yet: {formatRp(vData.Summary.SharePaidByPartner)} of your split-bill share was paid by{' '}
              {vData.PartnerName || 'partner'}; it leaves your wallet when you pay it back.
            </p>
          )}
        </Card>
        <Card
          sLabel="Left over (in − out)"
          nValue={vData.Summary.AfterTransfers}
          sCls={vData.Summary.AfterTransfers < 0 ? 'text-danger' : 'text-primary'}
        >
          {Number(vData.Summary.SplitNet) !== 0 && (
            <p className="mt-1 text-xs text-slate-500">
              = net {formatRp(vData.Summary.AfterTransfers - vData.Summary.SplitNet)} (income − spending){' '}
              {Number(vData.Summary.SplitNet) > 0 ? '+' : '−'} {formatRp(Math.abs(vData.Summary.SplitNet))} split bills
              (paid for / paid back between you, not income or spending)
            </p>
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
