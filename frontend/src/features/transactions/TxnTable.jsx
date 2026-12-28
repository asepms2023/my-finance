// =========================
// TAMPILAN TABEL "MY TRANSACTIONS"
// Kolom: Date | Category | Source | Wallet | Note | In | Out | (aksi). Paging 3/5/10 sama dengan tampilan list.
// Filter ala Excel di judul kolom (ColumnFilterMenu.jsx + txnColumns.js), terpisah dari filter tampilan List.
// Baris Total = semua transaksi yang lolos filter (bukan hanya halaman ini); VOID tidak dihitung.
// Di layar kecil tabel bisa digeser ke samping; kolom Date selalu menempel di kiri.
// Header (judul kolom) dan baris Total selalu menempel di atas/bawah area tabel saat di-scroll ke bawah
// (area tabel maksimal 70% tinggi layar, lalu scroll di dalam tabel).
// =========================
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { usePaged } from '../../shared/Collapsible.jsx'
import Icon from '../../shared/Icon.jsx'
import { textMatch } from '../../shared/filterUtils.js'
import { fmtDate } from '../../shared/dates.js'
import { formatRp } from '../../shared/money.js'
import VoidAction from '../../shared/VoidAction.jsx'
import ColHead from '../../shared/table/ColHead.jsx'
import { ColChips } from '../../shared/table/useColTable.jsx'
import { aCOLUMNS, applyFilters, applySort, distinctValues, isColActive } from './txnColumns.js'
import { bIn, sourceLabel, sumInOut, walletLabel } from './txnFilter.jsx'
import NoteText from '../../shared/NoteText.jsx'
import { t } from '../../i18n/index.js'

const sTH = 'px-2 py-2 text-left text-xs font-bold tracking-wide text-link uppercase whitespace-nowrap'
const sTD = 'px-2 py-2 align-top'

// Kolom Tanggal selalu menempel di kiri saat tabel digeser; judul & baris Total menempel atas/bawah
const sFRZ = 'sticky left-0 z-10 w-[112px] min-w-[112px] max-w-[112px] bg-accent-soft shadow-[inset_-1px_0_0_var(--c-line),4px_0_6px_-4px_rgba(15,23,42,0.15)]'
const sHEAD = 'sticky top-0 z-20 bg-accent-soft shadow-[inset_0_-1px_0_var(--c-line)]'
const sHEAD_FRZ = 'sticky top-0 left-0 z-30 w-[112px] min-w-[112px] max-w-[112px] bg-accent-soft shadow-[inset_-1px_0_0_var(--c-line),inset_0_-1px_0_var(--c-line),4px_0_6px_-4px_rgba(15,23,42,0.15)]'
const sFOOT = 'sticky bottom-0 z-20 bg-panel shadow-[inset_0_2px_0_var(--c-line)]'
const sFOOT_FRZ = 'sticky bottom-0 left-0 z-30 w-[112px] min-w-[112px] max-w-[112px] bg-accent-soft shadow-[inset_-1px_0_0_var(--c-line),inset_0_2px_0_var(--c-line),4px_0_6px_-4px_rgba(15,23,42,0.15)]'

export default function TxnTable({ aAll, vFilter, setFilter, sResetKey, onEdit, onVoided, iFocus = 0 }) {
  const { vCols, vSort } = vFilter
  const frz = (i) => (i === 0 ? sFRZ : '')
  const head = (i) => (i === 0 ? sHEAD_FRZ : sHEAD)
  const foot = (i) => (i === 0 ? sFOOT_FRZ : sFOOT)
  const [sQuery, setQuery] = useState('')
  const aSearched = sQuery
    ? aAll.filter((v) => textMatch(sQuery, [fmtDate(v.Date), v.Category, sourceLabel(v.Source), walletLabel(v), v.Note, v.Amount]))
    : aAll
  const aItems = applySort(applyFilters(aSearched, vCols), vSort)
  const bAnyFilter = aCOLUMNS.some((c) => isColActive(vCols[c.sKey]))
  const { aPage, footer } = usePaged(aItems, 3, `${sResetKey}-${JSON.stringify(vCols)}-${sQuery}`, { sKey: 'txntable', nStartAt: Math.max(0, aItems.findIndex((v) => v.TransId === iFocus)) }) // urutkan tidak mengubah jumlah baris yang tampil
  const { nIn, nOut } = sumInOut(aItems)
  if (aAll.length === 0) return null
  const setCol = (sKey, v) => {
    const vNext = { ...vCols }
    if (v) vNext[sKey] = v
    else delete vNext[sKey]
    setFilter({ vCols: vNext, vSort })
  }
  return (
    <>
      <label className="input input-sm mt-3 flex items-center gap-2">
        <Icon sName="search" className="h-4 w-4 shrink-0 text-faint" />
        <input
          type="search"
          value={sQuery}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t('searchAllColumns')}
          aria-label={t('searchAllColumns')}
          className="min-w-0 flex-1 bg-transparent outline-none"
        />
      </label>
      <ColChips aCols={aCOLUMNS} vF={vFilter} setF={setFilter} nShown={aItems.length} nTotal={aAll.length} onClearExtra={() => setQuery('')} />
      {sQuery && !bAnyFilter && !vSort && (
        <p className="mt-2 text-xs text-muted">
          {t('showing')} <b>{aItems.length}</b> {t('of')} {aAll.length}
        </p>
      )}
      <div className="tbl-scroll mt-2">
        <table className="w-full min-w-[720px] text-sm">
          <thead className="thead-acc">
            <tr>
              {aCOLUMNS.map((c, i) => (
                <th key={c.sKey} className={`${sTH} ${c.bRight ? 'text-right' : ''} ${head(i)}`}>
                  <ColHead
                    vCol={c}
                    vFilter={vCols[c.sKey]}
                    vSort={vSort}
                    aValues={c.sKind === 'list' ? distinctValues(c, applyFilters(aSearched, vCols, c.sKey)) : []}
                    onApply={(v) => setCol(c.sKey, v)}
                    onSort={(v) => setFilter({ vCols, vSort: v })}
                  />
                </th>
              ))}
              <th className={`${sTH} ${sHEAD}`} />
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {aPage.map((v) => (
                <tr key={v.TransId} id={`txn-${v.TransId}`} className={v.Status === 'VOID' ? 'opacity-50' : ''}>
                  <td className={`${sTD} whitespace-nowrap tabular-nums ${frz(0)}`}>{fmtDate(v.Date)}</td>
                  <td className={`${sTD} font-medium ${bIn(v) ? 'text-success' : 'text-danger'} ${frz(1)}`}>
                    {v.Category || '-'}
                    {v.Status === 'VOID' && (
                      <span
                        className="ml-1 rounded-full bg-danger-soft px-1.5 py-0.5 text-xs text-danger"
                        title={v.VoidReason}
                      >
                        {t('void2')}
                      </span>
                    )}
                  </td>
                  <td className={`${sTD} whitespace-nowrap text-xs`}>
                    {v.Link ? (
                      <Link to={v.Link.Path} title={v.Link.Label} className="text-link hover:underline">
                        {sourceLabel(v.Source)} ↗
                      </Link>
                    ) : (
                      <span className="text-muted">{sourceLabel(v.Source)}</span>
                    )}
                    {v.GoalLink && (
                      <Link to={v.GoalLink.Path} title={v.GoalLink.Label} className="block max-w-[200px] truncate text-success hover:underline">
                        {v.GoalLink.Label} ↗
                      </Link>
                    )}
                  </td>
                  <td className={`${sTD} whitespace-nowrap`}>{walletLabel(v)}</td>
                  <td className={`${sTD} max-w-[220px] text-xs text-muted`}>
                    {v.OneOff && (
                      <span className="mr-1 rounded bg-sunken px-1 text-[10px] font-semibold text-muted uppercase">{t('oneOff2')}</span>
                    )}
                    {v.GoalLink && v.Source !== 'GOALSPEND' && v.Type === 'EXPENSE' && (
                      <span className="mr-1 rounded bg-accent-soft px-1 text-[10px] font-semibold text-link uppercase" title={t('forGoalTip')}>{t('forGoalBadge')}</span>
                    )}
                    <NoteText sText={v.Note} />
                    {v.Status === 'VOID' && <NoteText sText={v.VoidReason} sLabel={t('voidReason')} />}
                  </td>
                  <td className={`${sTD} text-right whitespace-nowrap tabular-nums text-success`}>
                    {bIn(v) ? formatRp(v.Amount) : ''}
                  </td>
                  <td className={`${sTD} text-right whitespace-nowrap tabular-nums text-danger`}>
                    {bIn(v) ? '' : formatRp(v.Amount)}
                  </td>
                  <td className={`${sTD} whitespace-nowrap text-right`}>
                    {v.CanEdit && (
                      <span className="inline-flex gap-3">
                        <button type="button" onClick={() => onEdit(v)} className="text-link hover:underline">
                          {t('edit')}
                        </button>
                        <VoidAction sPath={`/transactions/${v.TransId}/void`} onDone={onVoided} />
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            {aItems.length === 0 && (
              <tr>
                <td colSpan={8} className="py-4 text-center text-sm text-muted">
                  {t('noTransactionsMatchTheFilter')}
                </td>
              </tr>
            )}
          </tbody>
          <tfoot className="font-semibold">
            <tr>
              <td className={`${sTD} whitespace-nowrap ${foot(0)}`}>{t('total3')}{aItems.length})</td>
              <td className={`${sTD} ${foot(1)}`} />
              <td className={`${sTD} ${sFOOT}`} colSpan={3} />
              <td className={`${sTD} text-right whitespace-nowrap tabular-nums text-success ${sFOOT}`}>
                {formatRp(nIn)}
              </td>
              <td className={`${sTD} text-right whitespace-nowrap tabular-nums text-danger ${sFOOT}`}>
                {formatRp(nOut)}
              </td>
              <td className={`${sTD} ${sFOOT}`} />
            </tr>
          </tfoot>
        </table>
      </div>
      {footer}
    </>
  )
}
