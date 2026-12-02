// Daftar transaksi: 3/5/10 baris per halaman (dikelompokkan per tanggal), Show more = semua
// Filter: cari (kategori, dompet, catatan, nominal) + Kategori / Dompet / Sumber
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Collapsible, usePaged } from '../../shared/Collapsible.jsx'
import { fmtDate, todayWib } from '../../shared/dates.js'
import FilterBar from '../../shared/FilterBar.jsx'
import { distinctOptions, textMatch } from '../../shared/filterUtils.js'
import { formatRp } from '../../shared/money.js'
import VoidAction from '../../shared/VoidAction.jsx'
import SplitForm from '../splits/SplitForm.jsx'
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

function TxnList({ aItems, sResetKey, renderRow }) {
  const { aPage, footer } = usePaged(aItems, 3, sResetKey)
  const aGroups = []
  aPage.forEach((v) => {
    const vLast = aGroups[aGroups.length - 1]
    if (vLast && vLast.sDate === v.Date) vLast.aItems.push(v)
    else aGroups.push({ sDate: v.Date, aItems: [v] })
  })
  return (
    <>
      {aGroups.map((g) => (
        <div key={g.sDate} className="mt-3">
          <p className="text-xs font-semibold tracking-wide text-slate-500 uppercase">{fmtDate(g.sDate, true)}</p>
          <ul className="divide-y divide-slate-100">{g.aItems.map(renderRow)}</ul>
        </div>
      ))}
      {footer}
    </>
  )
}

const sourceLabel = (s) => (s === 'MANUAL' ? 'Manual' : vSOURCE[s] || s)

function useTxnFilter(aItems) {
  const [sText, setText] = useState('')
  const [sCat, setCat] = useState('')
  const [sWallet, setWallet] = useState('')
  const [sSource, setSource] = useState('')
  const wallet = (v) => v.Wallet || 'No wallet'
  const aShown = aItems.filter(
    (v) =>
      (!sCat || v.Category === sCat) &&
      (!sWallet || wallet(v) === sWallet) &&
      (!sSource || v.Source === sSource) &&
      textMatch(sText, [v.Category, wallet(v), v.Note, sourceLabel(v.Source), v.Amount]),
  )
  const nIn = aShown.filter((v) => bIn(v) && v.Status !== 'VOID').reduce((n, v) => n + Number(v.Amount), 0)
  const nOut = aShown.filter((v) => !bIn(v) && v.Status !== 'VOID').reduce((n, v) => n + Number(v.Amount), 0)
  const bar = aItems.length > 0 && (
    <FilterBar
      sText={sText}
      onText={setText}
      sPlaceholder="Search note, category, amount…"
      nShown={aShown.length}
      nTotal={aItems.length}
      aSelects={[
        { sKey: 'cat', sLabel: 'Category', sValue: sCat, onChange: setCat, aOptions: distinctOptions(aItems, (v) => v.Category) },
        { sKey: 'wallet', sLabel: 'Wallet', sValue: sWallet, onChange: setWallet, aOptions: distinctOptions(aItems, wallet) },
        { sKey: 'source', sLabel: 'Source', sValue: sSource, onChange: setSource, aOptions: distinctOptions(aItems, (v) => v.Source, sourceLabel) },
      ]}
    >
      {nIn > 0 && <span className="text-success">in {formatRp(nIn)}</span>}
      {nOut > 0 && <span className="text-danger">out {formatRp(nOut)}</span>}
    </FilterBar>
  )
  return { aShown, bar }
}

export default function TransactionSection({ vData, vOptions, vEditing, setEditing, onSaved, onChanged }) {
  const bMine = vData.Owner === 'me'
  const load = onChanged
  const vFilter = useTxnFilter(vData.Items)
  const renderRow = (v) =>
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
    )
  return (
    <Collapsible
      sTitle={bMine ? 'My transactions' : `${vData.PartnerName}'s transactions (view only)`}
      sSub={`${vData.Items.length} in this period`}
      bForceOpen={vEditing !== null}
      aside={
        bMine &&
        vData.CanAdd &&
        vOptions.Wallets.length > 0 &&
        vEditing === null && (
          <>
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
          </>
        )
      }
    >
      {bMine && vData.StartsOn && (
        <p className="mt-2 text-sm text-warning">Recording starts on {fmtDate(vData.StartsOn)} (go-live).</p>
      )}
      {bMine && !vData.CanAdd && !vData.StartsOn && vData.PeriodInfo && vData.PeriodInfo.Start > todayWib() && (
        <p className="mt-2 text-xs text-slate-500">
          Upcoming period (view only). Installment bills confirmed in advance appear here.
        </p>
      )}
      {bMine && !vData.CanAdd && !vData.StartsOn && vData.PeriodInfo && vData.PeriodInfo.Start <= todayWib() && (
        <p className="mt-2 text-xs text-slate-500">
          This period is {vData.PeriodInfo.Status.toLowerCase()}; it cannot be changed.
        </p>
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
            onSavedAnother={onChanged}
            onCancel={() => setEditing(null)}
          />
        </div>
      )}

      {vFilter.bar}
      {vData.Items.length === 0 && <p className="mt-4 text-sm text-slate-500">No transactions in this period.</p>}
      {vData.Items.length > 0 && vFilter.aShown.length === 0 && (
        <p className="mt-4 text-sm text-slate-500">No transactions match the filter.</p>
      )}
      <TxnList aItems={vFilter.aShown} sResetKey={`${vData.Period}-${vData.Owner}`} renderRow={renderRow} />
    </Collapsible>
  )
}
