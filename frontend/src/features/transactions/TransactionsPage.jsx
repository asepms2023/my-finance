// =========================
// MYFFAFIN002 - INCOME & EXPENSE
// Transaksi sendiri: tambah / ubah / void. Transaksi pasangan: hanya lihat.
// (Transaksi berulang & Split Bill menyusul)
// =========================
import { useCallback, useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { apiFetch } from '../../shared/api.service.js'
import { Notice } from '../../shared/AuthCard.jsx'
import { fmtDate, todayWib } from '../../shared/dates.js'
import { formatRp } from '../../shared/money.js'
import PeriodSelect from '../../shared/PeriodSelect.jsx'
import useFocusTarget from '../../shared/useFocusTarget.js'
import VoidAction from '../../shared/VoidAction.jsx'
import RecurringPanel from '../recurring/RecurringPanel.jsx'
import ToConfirmList from '../recurring/ToConfirmList.jsx'
import SplitForm from '../splits/SplitForm.jsx'
import SplitSection from '../splits/SplitSection.jsx'
import TransactionForm from './TransactionForm.jsx'

const vSOURCE = {
  INSTALLMENT: 'Installment',
  INSTALLPAY: 'Installment · paid early',
  TRFFEE: 'Transfer fee',
  RECUR: 'Recurring',
  SPLIT: 'Split bill',
  GOALSPEND: 'From savings',
  PARTNERTRF: 'Partner transfer',
  SETTLE: 'Split bill payback',
}
const bIn = (v) => v.Type === 'INCOME' || v.Type === 'TRANSFER_IN'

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
  const [sOwner, setOwner] = useState('me')
  const [sPeriod, setPeriod] = useState('')
  const [sType, setType] = useState('')
  const [bVoid, setVoid] = useState(false)
  const [vData, setData] = useState(null)
  const [vOptions, setOptions] = useState(null)
  const [sError, setError] = useState('')
  const [vEditing, setEditing] = useState(null) // null | 'new' | item
  const [vParams] = useSearchParams()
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

  const bMine = vData.Owner === 'me'
  const onSaved = () => {
    setEditing(null)
    load()
  }

  // Kelompokkan per tanggal
  const aGroups = []
  vData.Items.forEach((v) => {
    const vLast = aGroups[aGroups.length - 1]
    if (vLast && vLast.sDate === v.Date) vLast.aItems.push(v)
    else aGroups.push({ sDate: v.Date, aItems: [v] })
  })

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
              ['Routine expense', vData.Summary.RoutineExpense],
              ['Installments', vData.Summary.DebtExpense],
              ['From savings', vData.Summary.FromSavings],
              [`To ${vData.PartnerName || 'partner'}`, vData.Summary.SentToPartner],
              [`Paid for ${vData.PartnerName || 'partner'}`, vData.Summary.PaidForPartner],
            ]}
          />
        </Card>
        <Card
          sLabel="Left over (in − out)"
          nValue={vData.Summary.AfterTransfers}
          sCls={vData.Summary.AfterTransfers < 0 ? 'text-danger' : 'text-primary'}
        />
      </div>

      <section className="rounded-2xl bg-white p-5 shadow-sm">
        <div className="flex items-center gap-3">
          <h3 className="text-base font-semibold text-primary">
            {bMine ? 'My transactions' : `${vData.PartnerName}'s transactions (view only)`}
          </h3>
          {bMine && vData.CanAdd && vOptions.Wallets.length > 0 && vEditing === null && (
            <span className="ml-auto flex gap-2">
              {vData.PartnerName && (
                <button
                  type="button"
                  onClick={() => setEditing('split')}
                  className="rounded-lg border border-accent px-3 py-1.5 text-sm font-semibold text-accent"
                >
                  ⅟₂ Split bill
                </button>
              )}
              <button
                type="button"
                onClick={() => setEditing('new')}
                className="rounded-lg bg-accent px-3 py-1.5 text-sm font-semibold text-white"
              >
                + Add
              </button>
            </span>
          )}
        </div>
        {bMine && vData.StartsOn && (
          <p className="mt-2 text-sm text-warning">Recording starts on {fmtDate(vData.StartsOn)} (go-live).</p>
        )}
        {bMine && !vData.CanAdd && !vData.StartsOn && vData.PeriodInfo && vData.PeriodInfo.Start > todayWib() && (
          <p className="mt-2 text-xs text-slate-500">
            Upcoming period (view only). Installment bills confirmed in advance appear here.
          </p>
        )}
        {bMine && !vData.CanAdd && !vData.StartsOn && vData.PeriodInfo && vData.PeriodInfo.Start <= todayWib() && (
          <p className="mt-2 text-xs text-slate-500">This period is {vData.PeriodInfo.Status.toLowerCase()}; it cannot be changed.</p>
        )}
        {bMine && vData.CanAdd && vOptions.Wallets.length === 0 && (
          <p className="mt-2 text-sm text-slate-500">
            Add a wallet first in{' '}
            <Link to="/wallets" className="text-accent underline">
              Wallets
            </Link>
            .
          </p>
        )}

        {vEditing === 'split' && (
          <div className="mt-3">
            <SplitForm
              vOptions={vOptions}
              sPartner={vData.PartnerName}
              sDefaultDate={vData.PeriodInfo && todayWib() > vData.PeriodInfo.End ? vData.PeriodInfo.End : todayWib()}
              onSaved={onSaved}
              onCancel={() => setEditing(null)}
            />
          </div>
        )}
        {vEditing === 'new' && (
          <div className="mt-3">
            <TransactionForm
              vOptions={vOptions}
              sDefaultDate={vData.PeriodInfo && todayWib() > vData.PeriodInfo.End ? vData.PeriodInfo.End : todayWib()}
              onSaved={onSaved}
              onCancel={() => setEditing(null)}
            />
          </div>
        )}

        {aGroups.length === 0 && <p className="mt-4 text-sm text-slate-500">No transactions in this period.</p>}

        {aGroups.map((g) => (
          <div key={g.sDate} className="mt-4">
            <p className="text-xs font-semibold tracking-wide text-slate-500 uppercase">{fmtDate(g.sDate, true)}</p>
            <ul className="divide-y divide-slate-100">
              {g.aItems.map((v) =>
                vEditing?.TransId === v.TransId ? (
                  <li key={v.TransId} className="py-3">
                    <TransactionForm vOptions={vOptions} vItem={v} onSaved={onSaved} onCancel={() => setEditing(null)} />
                  </li>
                ) : (
                  <li key={v.TransId} className={`py-3 ${v.Status === 'VOID' ? 'opacity-50' : ''}`}>
                    <div className="flex items-start gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className={`font-medium ${bIn(v) ? 'text-success' : 'text-danger'}`}>{v.Category || '-'}</span>
                          {v.Source !== 'MANUAL' &&
                            (v.Link ? (
                              <Link
                                to={v.Link.Path}
                                title={v.Link.Label}
                                className="rounded-full bg-blue-50 px-2 py-0.5 text-xs text-accent hover:underline"
                              >
                                {v.Source === 'PARTNERTRF' ? '⇄' : '🔒'} {vSOURCE[v.Source] || v.Source} ↗
                              </Link>
                            ) : (
                              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600">
                                🔒 {vSOURCE[v.Source] || v.Source}
                              </span>
                            ))}
                          {v.Status === 'VOID' && (
                            <span className="rounded-full bg-red-50 px-2 py-0.5 text-xs text-danger" title={v.VoidReason}>
                              VOID
                            </span>
                          )}
                        </div>
                        <p className="truncate text-xs text-slate-500">
                          {v.Wallet || 'No wallet'}
                          {v.Note && ` · ${v.Note}`}
                          {v.Status === 'VOID' && v.VoidReason && ` · void: ${v.VoidReason}`}
                        </p>
                      </div>
                      <span className={`font-semibold whitespace-nowrap ${bIn(v) ? 'text-success' : 'text-danger'}`}>
                        {bIn(v) ? '+' : '−'}
                        {formatRp(v.Amount)}
                      </span>
                    </div>
                    {v.CanEdit && (
                      <div className="mt-1 flex justify-end gap-3 text-sm">
                        <button type="button" onClick={() => setEditing(v)} className="text-accent hover:underline">
                          Edit
                        </button>
                        <VoidAction sPath={`/transactions/${v.TransId}/void`} onDone={load} />
                      </div>
                    )}
                  </li>
                ),
              )}
            </ul>
          </div>
        ))}
      </section>
    </div>
  )
}
