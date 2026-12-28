// =========================
// HOOK TABEL: state sort + filter judul kolom (diingat selama aplikasi terbuka) + chip filter aktif
// const { aOut, head, chips } = useColTable(aRows, aCols, 'goal.12.items')
//   head(sKey)  -> <ColHead> untuk kolom itu (taruh di dalam <th>)
//   chips       -> baris chip filter/urutan aktif + "Hapus filter & urutan" (null bila tidak ada)
// =========================
import { useMemo } from 'react'
import { useSticky } from '../sticky.js'
import ColHead from './ColHead.jsx'
import { applyColFilters, applyColSort, chipText, distinctValues, isColActive, vEMPTY_COL_FILTER } from './colTable.js'
import { t } from '../../i18n/index.js'

export function ColChips({ aCols, vF, setF, nShown, nTotal, onClearExtra }) {
  const aOn = aCols.filter((c) => isColActive(vF.vCols[c.sKey]))
  const vSortCol = vF.vSort && aCols.find((c) => c.sKey === vF.vSort.sKey)
  if (!aOn.length && !vSortCol) return null
  const drop = (sKey) => {
    const vNext = { ...vF.vCols }
    delete vNext[sKey]
    setF({ ...vF, vCols: vNext })
  }
  return (
    <div className="mt-2 mb-1 flex flex-wrap items-center gap-1.5 text-xs text-muted">
      {aOn.map((c) => (
        <button key={c.sKey} type="button" onClick={() => drop(c.sKey)} className="chip sel" title={t('removeFilter')}>
          {c.sLabel}: {chipText(c, vF.vCols[c.sKey])} ✕
        </button>
      ))}
      {vSortCol && (
        <button type="button" onClick={() => setF({ ...vF, vSort: null })} className="chip sel" title={t('removeFilter')}>
          {t('sortBy')}: {vSortCol.sLabel} {vF.vSort.sDir === 'asc' ? '↑' : '↓'} ✕
        </button>
      )}
      {nTotal != null && (
        <span>
          {t('showing')} <b>{nShown}</b> {t('of')} {nTotal}
        </span>
      )}
      <button type="button" onClick={() => (setF(vEMPTY_COL_FILTER), onClearExtra?.())} className="ml-auto font-semibold text-link hover:underline">
        {t('clearFiltersSort')}
      </button>
    </div>
  )
}

export function useColTable(aRows, aCols, sKey, { bSortOnly = false } = {}) {
  const [vF, setF] = useSticky(`${sKey}.colf`, vEMPTY_COL_FILTER)
  const aOut = useMemo(() => applyColSort(bSortOnly ? aRows : applyColFilters(aRows, aCols, vF.vCols), aCols, vF.vSort), [aRows, aCols, vF, bSortOnly])
  const head = (k) => {
    const c = aCols.find((x) => x.sKey === k)
    if (!c) return null
    return (
      <ColHead
        vCol={c}
        vFilter={vF.vCols[c.sKey]}
        vSort={vF.vSort}
        aValues={c.sKind === 'list' ? distinctValues(c, applyColFilters(aRows, aCols, vF.vCols, c.sKey)) : []}
        onApply={(v) => {
          const vNext = { ...vF.vCols }
          if (v) vNext[c.sKey] = v
          else delete vNext[c.sKey]
          setF({ ...vF, vCols: vNext })
        }}
        onSort={(v) => setF({ ...vF, vSort: v })}
      />
    )
  }
  const chips = <ColChips aCols={aCols} vF={vF} setF={setF} nShown={aOut.length} nTotal={aRows.length} />
  return { aOut, head, chips, vF, setF, sResetKey: JSON.stringify(vF.vCols) }
}
