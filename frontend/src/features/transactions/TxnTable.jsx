// =========================
// TAMPILAN TABEL "MY TRANSACTIONS"
// Kolom: Date | Category | Source | Wallet | Note | In | Out | (aksi). Paging 3/5/10 sama dengan tampilan list.
// Filter ala Excel di judul kolom (ColumnFilterMenu.jsx + txnColumns.js), terpisah dari filter tampilan List.
// Baris Total = semua transaksi yang lolos filter (bukan hanya halaman ini); VOID tidak dihitung.
// Di layar kecil tabel bisa digeser ke samping. "Freeze" mengunci kolom Date (dan Category) di kiri saat digeser.
// Header (judul kolom) dan baris Total selalu menempel di atas/bawah area tabel saat di-scroll ke bawah
// (area tabel maksimal 70% tinggi layar, lalu scroll di dalam tabel).
// Default Off. Pilihan disimpan terpisah untuk layar kecil (HP, < 640 px) dan layar besar (laptop);
// di layar kecil hanya Off / Date (Date + Category terlalu lebar).
// =========================
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { usePaged } from '../../shared/Collapsible.jsx'
import Icon from '../../shared/Icon.jsx'
import { textMatch } from '../../shared/filterUtils.js'
import { fmtDate } from '../../shared/dates.js'
import { formatRp } from '../../shared/money.js'
import VoidAction from '../../shared/VoidAction.jsx'
import ColumnFilterMenu from './ColumnFilterMenu.jsx'
import { aCOLUMNS, applyFilters, applySort, distinctValues, isColActive, vEMPTY_TABLE_FILTER } from './txnColumns.js'
import { bIn, sourceLabel, sumInOut, walletLabel } from './txnFilter.jsx'
import NoteText from '../../shared/NoteText.jsx'
import { lazy, t } from '../../i18n/index.js'

const sTH = 'px-2 py-2 text-left text-xs font-bold tracking-wide text-link uppercase whitespace-nowrap'
const sTD = 'px-2 py-2 align-top'

// Kolom beku: lebar tetap supaya kolom ke-2 tahu posisi kirinya
const nSMALL_PX = 640
const isSmall = () => typeof window !== 'undefined' && window.innerWidth < nSMALL_PX
const freezeKey = () => (isSmall() ? 'myf-txn-freeze-hp' : 'myf-txn-freeze-laptop')
const aFREEZE = lazy(() => ([
  [0, t('off')],
  [1, t('date')],
  [2, t('dateCategory')],
]))
const aFRZ_CLS = [
  'sticky left-0 z-10 w-[112px] min-w-[112px] max-w-[112px] bg-accent-soft',
  'sticky left-[112px] z-10 w-[132px] min-w-[132px] max-w-[132px] bg-accent-soft',
]
const sFRZ_EDGE = 'shadow-[inset_-1px_0_0_var(--c-line),4px_0_6px_-4px_rgba(15,23,42,0.15)]'

// Header & Total menempel (z lebih tinggi dari kolom beku; sudut kiri = keduanya)
const sHEAD = 'sticky top-0 z-20 bg-accent-soft shadow-[inset_0_-1px_0_var(--c-line)]'
const aHEAD_FRZ = [
  'sticky top-0 left-0 z-30 w-[112px] min-w-[112px] max-w-[112px] bg-accent-soft',
  'sticky top-0 left-[112px] z-30 w-[132px] min-w-[132px] max-w-[132px] bg-accent-soft',
]
const sHEAD_LINE = 'shadow-[inset_0_-1px_0_var(--c-line)]'
const sHEAD_EDGE = 'shadow-[inset_-1px_0_0_var(--c-line),inset_0_-1px_0_var(--c-line),4px_0_6px_-4px_rgba(15,23,42,0.15)]'
const sFOOT = 'sticky bottom-0 z-20 bg-panel shadow-[inset_0_2px_0_var(--c-line)]'
const aFOOT_FRZ = [
  'sticky bottom-0 left-0 z-30 w-[112px] min-w-[112px] max-w-[112px] bg-accent-soft',
  'sticky bottom-0 left-[112px] z-30 w-[132px] min-w-[132px] max-w-[132px] bg-accent-soft',
]
const sFOOT_LINE = 'shadow-[inset_0_2px_0_var(--c-line)]'
const sFOOT_EDGE = 'shadow-[inset_-1px_0_0_var(--c-line),inset_0_2px_0_var(--c-line),4px_0_6px_-4px_rgba(15,23,42,0.15)]'

function readFreeze() {
  try {
    const n = Number(window.localStorage.getItem(freezeKey()))
    return n === 1 || (n === 2 && !isSmall()) ? n : 0
  } catch {
    return 0
  }
}

function FreezeToggle({ nFreeze, onChange }) {
  return (
    <div
      className="mt-2 flex flex-wrap items-center justify-end gap-1 text-xs"
      role="group"
      aria-label={t('freezeColumns')}
    >
      <span className="mr-1 text-muted">{t('freeze')}</span>
      {aFREEZE
        .filter(([n]) => !(n === 2 && isSmall()))
        .map(([n, sLabel]) => (
          <button
            key={n}
            type="button"
            onClick={() => onChange(n)}
            aria-pressed={nFreeze === n}
            className={`rounded-md border px-2 py-0.5 ${
              nFreeze === n
                ? 'sel'
                : 'border-line-strong text-muted hover:bg-sunken'
            }`}
          >
            {sLabel}
          </button>
        ))}
    </div>
  )
}

// Teks chip untuk filter satu kolom
function chipText(vCol, vF) {
  if (vF.aSel) return vF.aSel.map((x) => (vCol.fmt ? vCol.fmt(x) : x)).join(', ')
  if (vF.sText) return `"${vF.sText}"`
  return [vF.sMin && `≥ ${formatRp(vF.sMin)}`, vF.sMax && `≤ ${formatRp(vF.sMax)}`].filter(Boolean).join(' ')
}

export default function TxnTable({ aAll, vFilter, setFilter, sResetKey, onEdit, onVoided, iFocus = 0 }) {
  const { vCols, vSort } = vFilter
  const [nSaved, setFreezeState] = useState(readFreeze)
  const nFreeze = nSaved === 2 && isSmall() ? 0 : nSaved // layar mengecil (mis. diputar): tidak pakai Date + Category
  const setFreeze = (n) => {
    setFreezeState(n)
    try {
      window.localStorage.setItem(freezeKey(), String(n))
    } catch {
      // penyimpanan browser tidak tersedia: berlaku sampai halaman ditutup
    }
  }
  // kelas sel untuk kolom ke-i (0 = Date, 1 = Category) jika dibekukan
  const frz = (i) => (i < nFreeze ? `${aFRZ_CLS[i]} ${i === nFreeze - 1 ? sFRZ_EDGE : ''}` : '')
  const head = (i) => (i < nFreeze ? `${aHEAD_FRZ[i]} ${i === nFreeze - 1 ? sHEAD_EDGE : sHEAD_LINE}` : sHEAD)
  const foot = (i) => (i < nFreeze ? `${aFOOT_FRZ[i]} ${i === nFreeze - 1 ? sFOOT_EDGE : sFOOT_LINE}` : sFOOT)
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
      {(bAnyFilter || vSort || sQuery) && (
        <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs text-muted">
          {aCOLUMNS.filter((c) => isColActive(vCols[c.sKey])).map((c) => (
            <button key={c.sKey} type="button" onClick={() => setCol(c.sKey, null)} className="chip sel" title={t('removeFilter')}>
              {c.sLabel}: {chipText(c, vCols[c.sKey])} ✕
            </button>
          ))}
          {vSort && (
            <button type="button" onClick={() => setFilter({ vCols, vSort: null })} className="chip sel" title={t('removeFilter')}>
              {t('sortBy')}: {aCOLUMNS.find((c) => c.sKey === vSort.sKey)?.sLabel} {vSort.sDir === 'asc' ? '↑' : '↓'} ✕
            </button>
          )}
          <span>
            {t('showing')} <b>{aItems.length}</b> {t('of')} {aAll.length}
          </span>
          <button
            type="button"
            onClick={() => (setFilter(vEMPTY_TABLE_FILTER), setQuery(''))}
            className="ml-auto font-semibold text-link hover:underline"
          >
            {t('clearFiltersSort')}
          </button>
        </div>
      )}
      <FreezeToggle nFreeze={nFreeze} onChange={setFreeze} />
      <div className="mt-2 max-h-[80vh] overflow-auto lg:max-h-[70vh]">
        <table className="w-full min-w-[720px] text-sm">
          <thead className="thead-acc">
            <tr>
              {aCOLUMNS.map((c, i) => (
                <th key={c.sKey} className={`${sTH} ${c.bRight ? 'text-right' : ''} ${head(i)}`}>
                  <ColumnFilterMenu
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
