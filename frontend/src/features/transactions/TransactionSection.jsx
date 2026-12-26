// Daftar transaksi: 3/5/10 baris per halaman (dikelompokkan per tanggal), Show more = semua
// Tampilan List (seperti mutasi bank, default): filter bar (txnFilter.jsx) = cari + Kategori / Dompet / Sumber + tanggal
// Tampilan Table (TxnTable.jsx): filter ala Excel di judul kolom. Kedua filter terpisah dan tetap tersimpan saat
// pindah tampilan (selama halaman tidak ditutup).
import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Collapsible, usePaged } from '../../shared/Collapsible.jsx'
import { fmtDate, todayWib } from '../../shared/dates.js'
import { formatRp } from '../../shared/money.js'
import VoidAction from '../../shared/VoidAction.jsx'
import SplitForm from '../splits/SplitForm.jsx'
import TransactionForm from './TransactionForm.jsx'
import Sheet from '../../shared/Sheet.jsx'
import { bIn, useTxnFilter, vSOURCE } from './txnFilter.jsx'
import { vEMPTY_TABLE_FILTER } from './txnColumns.js'
import TxnTable from './TxnTable.jsx'
import NoteText from '../../shared/NoteText.jsx'
import Icon from '../../shared/Icon.jsx'
import { t } from '../../i18n/index.js'
import { useSticky } from '../../shared/sticky.js'

function TxnList({ aItems, sResetKey, renderRow, nStartAt = 0 }) {
  const { aPage, footer } = usePaged(aItems, 3, sResetKey, { sKey: 'txnlist', nStartAt })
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
          <p className="text-xs font-semibold tracking-wide text-muted uppercase">{fmtDate(g.sDate, true)}</p>
          <ul className="divide-y divide-line">{g.aItems.map(renderRow)}</ul>
        </div>
      ))}
      {footer}
    </>
  )
}

// Pilihan tampilan disimpan per browser (List = seperti mutasi bank, Table = tabel)
const sVIEW_KEY = 'myf-txn-view'
function readView() {
  try {
    return window.localStorage.getItem(sVIEW_KEY) === 'table' ? 'table' : 'list'
  } catch {
    return 'list'
  }
}

function ViewToggle({ sView, onChange }) {
  return (
    <div className="mt-3 flex items-center justify-end gap-1 text-xs" role="group" aria-label={t('view')}>
      <span className="mr-1 text-muted">{t('view')}</span>
      {[
        ['list', t('list')],
        ['table', t('table')],
      ].map(([k, sLabel]) => (
        <button
          key={k}
          type="button"
          onClick={() => onChange(k)}
          aria-pressed={sView === k}
          className={`rounded-md border px-2.5 py-1 font-semibold ${
            sView === k ? 'sel' : 'border-line-strong text-muted hover:bg-sunken'
          }`}
        >
          {sLabel}
        </button>
      ))}
    </div>
  )
}

export default function TransactionSection({ vData, vOptions, vEditing, setEditing, onSaved, onChanged }) {
  const bMine = vData.Owner === 'me'
  const load = onChanged
  // dibuka dari link (mis. pembayaran goal): ?focus=txn-<id> -> kartu terbuka, halaman yang memuat baris itu
  const [vParams] = useSearchParams()
  const sFocus = vParams.get('focus') || ''
  const iFocus = sFocus.startsWith('txn-') ? Number(sFocus.slice(4)) : 0
  const vFilter = useTxnFilter(vData.Items, vData.PeriodInfo)
  const [sView, setViewState] = useState(readView)
  // Filter ala Excel (Table), terpisah dari List; otomatis kosong lagi saat pindah periode/pemilik
  const sListKey = `${vData.Period}-${vData.Owner}`
  const [vTF, setTF] = useSticky('txn.tableFilter', { sKey: sListKey, v: vEMPTY_TABLE_FILTER })
  const vTableFilter = vTF.sKey === sListKey ? vTF.v : vEMPTY_TABLE_FILTER
  const setTableFilter = (v) => setTF({ sKey: sListKey, v })
  const setView = (k) => {
    setViewState(k)
    try {
      window.localStorage.setItem(sVIEW_KEY, k)
    } catch {
      // penyimpanan browser tidak tersedia: pilihan berlaku sampai halaman ditutup
    }
  }
  const renderForm = (v) => (
    <TransactionForm vOptions={vOptions} vItem={v} onSaved={onSaved} onCancel={() => setEditing(null)} />
  )
  const renderRow = (v) => (
      <li key={v.TransId} id={`txn-${v.TransId}`} className={`py-3 ${v.Status === 'VOID' ? 'opacity-50' : ''}`}>
        <div className="flex items-start gap-3">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className={`font-semibold ${bIn(v) ? 'text-success' : 'text-danger'}`}>{v.Category || '-'}</span>
              {v.Source !== 'MANUAL' &&
                (v.Link ? (
                  <Link
                    to={v.Link.Path}
                    title={v.Link.Label}
                    className="rounded-full bg-info-soft px-2 py-0.5 text-xs text-link hover:underline"
                  >
                    <Icon sName={v.Source === 'PARTNERTRF' ? 'transfer' : 'lock'} className="mr-0.5 inline h-3 w-3 align-[-2px]" />
                    {vSOURCE[v.Source] || v.Source} ↗
                  </Link>
                ) : (
                  <span className="rounded-full bg-sunken px-2 py-0.5 text-xs text-muted">
                    <Icon sName="lock" className="mr-0.5 inline h-3 w-3 align-[-2px]" />
                    {vSOURCE[v.Source] || v.Source}
                  </span>
                ))}
              {v.GoalLink && (
                <Link to={v.GoalLink.Path} title={v.GoalLink.Label} className="max-w-[260px] truncate rounded-full bg-success-soft px-2 py-0.5 text-xs text-success hover:underline">
                  {v.GoalLink.Label} ↗
                </Link>
              )}
              {v.Status === 'VOID' && (
                <span className="rounded-full bg-danger-soft px-2 py-0.5 text-xs text-danger" title={v.VoidReason}>
                  {t('void2')}
                </span>
              )}
            </div>
            <p className="truncate text-xs text-muted">
              {v.Wallet || t('noWallet2')}
              {v.OneOff && t('oneOff')}
              {v.GoalLink && v.Source !== 'GOALSPEND' && v.Type === 'EXPENSE' && (
                <span className="ml-1 rounded bg-accent-soft px-1 text-[10px] font-semibold text-link uppercase" title={t('forGoalTip')}>{t('forGoalBadge')}</span>
              )}
            </p>
            <p className="text-xs">
              <NoteText sText={v.Note} />
              {v.Status === 'VOID' && <NoteText sText={v.VoidReason} sLabel={t('voidReason')} />}
            </p>
          </div>
          <span className={`font-semibold whitespace-nowrap ${bIn(v) ? 'text-success' : 'text-danger'}`}>
            {bIn(v) ? '+' : '−'}
            {formatRp(v.Amount)}
          </span>
        </div>
        {v.CanEdit && (
          <div className="mt-1 flex justify-end gap-3 text-sm">
            <button type="button" onClick={() => setEditing(v)} className="text-link hover:underline">
              {t('edit')}
            </button>
            <VoidAction sPath={`/transactions/${v.TransId}/void`} onDone={load} />
          </div>
        )}
      </li>
    )
  return (
    <Collapsible
      sTitle={bMine ? t('myTransactions') : t('partnernameSTransactionsViewOnly', { partnerName: vData.PartnerName })}
      sSub={t('lengthInThisPeriod', { length: vData.Items.length })}
      bForceOpen={vEditing !== null || iFocus > 0}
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
                className="btn btn-outline btn-sm"
              >
                {t('splitBill')}
              </button>
            )}
            <button
              type="button"
              onClick={() => setEditing('new')}
              className="btn btn-primary btn-sm"
            >
              {t('add2')}
            </button>
          </>
        )
      }
    >
      {bMine && vData.StartsOn && (
        <p className="mt-2 text-sm text-warning">{t('recordingStartsOn')} {fmtDate(vData.StartsOn)} {t('goLive2')}</p>
      )}
      {bMine && !vData.CanAdd && !vData.StartsOn && vData.PeriodInfo && vData.PeriodInfo.Start > todayWib() && (
        <p className="mt-2 text-xs text-muted">
          {t('upcomingPeriodViewOnlyInstallmentBills')}
        </p>
      )}
      {bMine && !vData.CanAdd && !vData.StartsOn && vData.PeriodInfo && vData.PeriodInfo.Start <= todayWib() && (
        <p className="mt-2 text-xs text-muted">
          {t('thisPeriodIs')} {vData.PeriodInfo.Status.toLowerCase()}{t('itCannotBeChanged')}
        </p>
      )}
      {bMine && vData.CanAdd && vOptions.Wallets.length === 0 && (
        <p className="mt-2 text-sm text-muted">
          {t('addAWalletFirstIn')}{' '}
          <Link to="/wallets" className="text-link underline">
            {t('wallets')}
          </Link>
          .
        </p>
      )}

      {vEditing === 'split' && (
        <Sheet sTitle={t('sheetSplit')} onClose={() => setEditing(null)} sWidth="sm:max-w-xl" bStatic>
          <SplitForm
            vOptions={vOptions}
            sPartner={vData.PartnerName}
            sDefaultDate={vData.PeriodInfo && todayWib() > vData.PeriodInfo.End ? vData.PeriodInfo.End : todayWib()}
            onSaved={onSaved}
            onCancel={() => setEditing(null)}
          />
        </Sheet>
      )}
      {vEditing === 'new' && (
        <Sheet sTitle={t('sheetAddTxn')} onClose={() => setEditing(null)} sWidth="sm:max-w-xl" bStatic>
          <TransactionForm
            vOptions={vOptions}
            sDefaultDate={vData.PeriodInfo && todayWib() > vData.PeriodInfo.End ? vData.PeriodInfo.End : todayWib()}
            onSaved={onSaved}
            onSavedAnother={onChanged}
            onCancel={() => setEditing(null)}
          />
        </Sheet>
      )}
      {vEditing?.TransId && (
        <Sheet sTitle={t('sheetEditTxn')} onClose={() => setEditing(null)} sWidth="sm:max-w-xl" bStatic>
          {renderForm(vEditing)}
        </Sheet>
      )}

      {vData.Items.length > 0 && <ViewToggle sView={sView} onChange={setView} />}
      {sView === 'list' && vFilter.bar}
      {vData.Items.length === 0 && <p className="mt-4 text-sm text-muted">{t('noTransactionsInThisPeriod')}</p>}
      {sView === 'list' && vData.Items.length > 0 && vFilter.aShown.length === 0 && (
        <p className="mt-4 text-sm text-muted">{t('noTransactionsMatchTheFilter')}</p>
      )}
      {sView === 'table' ? (
        <TxnTable
          aAll={vData.Items}
          vFilter={vTableFilter}
          setFilter={setTableFilter}
          sResetKey={`${vData.Period}-${vData.Owner}`}
          onEdit={setEditing}
          onVoided={load}
          iFocus={iFocus}
        />
      ) : (
        <TxnList
          aItems={vFilter.aShown}
          sResetKey={`${vData.Period}-${vData.Owner}`}
          renderRow={renderRow}
          nStartAt={Math.max(0, vFilter.aShown.findIndex((v) => v.TransId === iFocus))}
        />
      )}
    </Collapsible>
  )
}
