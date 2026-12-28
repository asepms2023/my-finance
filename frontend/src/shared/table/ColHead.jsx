// =========================
// JUDUL KOLOM BERSAMA: [Label ⇅] [corong]
// - Klik label = urutkan (naik → turun → tanpa urutan). Ikon abu = belum aktif, biru = sedang dipakai.
// - Klik corong = menu filter (urutkan, centang nilai / berisi / rentang, Batal / OK / Hapus).
// - Laptop: menu melayang di bawah judul. HP (< 640px): lembar dari bawah, tetap di atas keyboard.
// - Menu TIDAK tertutup saat keyboard HP muncul (layar mengecil); tutup hanya lewat klik di luar, Esc, Batal, OK.
// =========================
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { groupRp, parseRp } from '../money.js'
import { isColActive } from './colTable.js'
import { t } from '../../i18n/index.js'

const sBTN = 'btn btn-sm'
const sINPUT = 'input input-sm w-full'
const nMENU_W = 270
const nPHONE = 640

export function SortIcon({ sDir }) {
  // ⇅ abu bila belum diurutkan; ↑ / ↓ biru bila aktif
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true" className={`h-3.5 w-3.5 shrink-0 ${sDir ? 'text-link' : 'text-faint'}`} fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
      {sDir !== 'desc' && <path d="M5 13V3M2.5 5.5 5 3l2.5 2.5" opacity={sDir === 'asc' ? 1 : 0.9} />}
      {sDir !== 'asc' && <path d="M11 3v10M8.5 10.5 11 13l2.5-2.5" />}
    </svg>
  )
}

function FunnelIcon({ bOn }) {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true" className="h-3.5 w-3.5" fill={bOn ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round">
      <path d="M2.5 3h11l-4.2 5.2v4.3l-2.6 1V8.2z" />
    </svg>
  )
}

function sortLabels(vCol) {
  if (vCol.sSort === 'date') return [t('oldestNewest'), t('newestOldest')]
  if (vCol.sKind === 'num' || vCol.bNum) return [t('smallestLargest'), t('largestSmallest')]
  return [t('sortAZ'), t('sortZA')]
}

// sFind (kata cari) disimpan di draft: saat OK, yang dipakai hanya nilai tercentang YANG TERLIHAT (seperti Excel)
function ListBody({ aValues, aDraft, setDraft, sFind = '', setFind }) {
  const aVisible = aValues.filter(([, s]) => String(s).toLowerCase().includes(sFind.toLowerCase()))
  const aChecked = aDraft ?? aValues.map(([x]) => x)
  const bAll = aVisible.length > 0 && aVisible.every(([x]) => aChecked.includes(x))
  const toggleAll = () => {
    const aVis = aVisible.map(([x]) => x)
    setDraft(bAll ? aChecked.filter((x) => !aVis.includes(x)) : [...new Set([...aChecked, ...aVis])])
  }
  const toggle = (x) => setDraft(aChecked.includes(x) ? aChecked.filter((y) => y !== x) : [...aChecked, x])
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2">
      <input type="search" value={sFind} onChange={(e) => setFind(e.target.value)} placeholder={t('search')} aria-label={t('searchValues')} className={sINPUT} />
      <div className="max-h-56 min-h-0 flex-1 overflow-y-auto rounded-md border border-line p-1 text-sm">
        <label className="flex items-center gap-2 px-1 py-1 font-semibold">
          <input type="checkbox" checked={bAll} onChange={toggleAll} />
          {t('selectAll')}
        </label>
        {aVisible.map(([x, sLabel, n]) => (
          <label key={String(x)} className="flex items-center gap-2 px-1 py-1">
            <input type="checkbox" checked={aChecked.includes(x)} onChange={() => toggle(x)} />
            <span className="min-w-0 flex-1 truncate">{sLabel}</span>
            {n != null && <span className="text-xs text-muted tabular-nums">{n}</span>}
          </label>
        ))}
        {aVisible.length === 0 && <p className="px-1 py-1 text-muted">{t('noMatch')}</p>}
      </div>
    </div>
  )
}

const isPhone = () => typeof window !== 'undefined' && window.innerWidth < nPHONE

export default function ColHead({ vCol, vFilter, vSort, aValues = [], onApply, onSort }) {
  const refBtn = useRef(null)
  const refMenu = useRef(null)
  const [vPos, setPos] = useState(null) // null = tertutup
  const [vDraft, setDraft] = useState({})
  const bActive = isColActive(vFilter)
  const sDir = vSort?.sKey === vCol.sKey ? vSort.sDir : null
  const bFilter = Boolean(vCol.sKind)
  const bSort = vCol.bNoSort !== true

  // Laptop: di bawah judul (atau di atas bila ruang bawah sempit). HP: lembar bawah, di atas keyboard.
  const place = () => {
    if (isPhone()) {
      const vv = window.visualViewport
      const nVisH = vv ? vv.height : window.innerHeight
      const nBottom = vv ? Math.max(0, window.innerHeight - (vv.offsetTop + vv.height)) : 0
      return { bSheet: true, nBottom, nMaxH: Math.round(nVisH * 0.85) }
    }
    const r = refBtn.current?.getBoundingClientRect()
    const nH = window.innerHeight
    if (!r || r.bottom < 0 || r.top > nH) return null
    const nLeft = Math.max(8, Math.min(r.left, window.innerWidth - nMENU_W - 8))
    const nBelow = nH - r.bottom - 12
    const nAbove = r.top - 12
    if (nBelow >= 320 || nBelow >= nAbove) return { nLeft, nTop: r.bottom + 4, nMaxH: Math.max(160, nBelow) }
    return { nLeft, nBottom: nH - r.top + 4, nMaxH: Math.max(160, nAbove) }
  }
  const open = () => {
    setDraft({ ...(vFilter || {}), sFind: '' })
    setPos(place())
  }
  const close = () => setPos(null)

  useEffect(() => {
    if (!vPos) return undefined
    const onDown = (e) => {
      if (!refMenu.current?.contains(e.target) && !refBtn.current?.contains(e.target)) close()
    }
    const onKey = (e) => e.key === 'Escape' && close()
    const onScroll = (e) => {
      if (refMenu.current?.contains(e.target) || isPhone()) return
      setPos(place())
    }
    // ukuran layar berubah (mis. keyboard HP muncul): posisi disesuaikan, menu TIDAK ditutup
    const onResize = () => setPos((v) => (v ? place() || v : v))
    document.addEventListener('mousedown', onDown)
    document.addEventListener('touchstart', onDown, { passive: true })
    document.addEventListener('keydown', onKey)
    window.addEventListener('scroll', onScroll, true)
    window.addEventListener('resize', onResize)
    window.visualViewport?.addEventListener('resize', onResize)
    window.visualViewport?.addEventListener('scroll', onResize)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('touchstart', onDown)
      document.removeEventListener('keydown', onKey)
      window.removeEventListener('scroll', onScroll, true)
      window.removeEventListener('resize', onResize)
      window.visualViewport?.removeEventListener('resize', onResize)
      window.visualViewport?.removeEventListener('scroll', onResize)
    }
  }, [Boolean(vPos)]) // eslint-disable-line react-hooks/exhaustive-deps

  const cycleSort = () => onSort(sDir === null ? { sKey: vCol.sKey, sDir: 'asc' } : sDir === 'asc' ? { sKey: vCol.sKey, sDir: 'desc' } : null)
  const apply = () => {
    const v = {}
    if (vCol.sKind === 'list') {
      let aSel = vDraft.aSel ?? aValues.map(([x]) => x)
      if (vDraft.sFind) {
        const sF = vDraft.sFind.toLowerCase()
        const aVis = aValues.filter(([, s]) => String(s).toLowerCase().includes(sF)).map(([x]) => x)
        aSel = aSel.filter((x) => aVis.includes(x))
      }
      if (aSel.length < aValues.length) v.aSel = aSel
    }
    if (vCol.sKind === 'text' && vDraft.sText) v.sText = vDraft.sText
    if (vCol.sKind === 'num') {
      if (vDraft.sMin) v.sMin = vDraft.sMin
      if (vDraft.sMax) v.sMax = vDraft.sMax
    }
    onApply(Object.keys(v).length ? v : null)
    close()
  }
  // OK nonaktif bila tidak ada yang tercentang di antara yang terlihat
  const listEmpty = () => {
    const aSel = vDraft.aSel ?? aValues.map(([x]) => x)
    const sF = (vDraft.sFind || '').toLowerCase()
    return !aValues.some(([x, s]) => aSel.includes(x) && String(s).toLowerCase().includes(sF))
  }
  const onEnter = (e) => e.key === 'Enter' && (e.preventDefault(), apply())
  const setText = (sText) => {
    setDraft({ ...vDraft, sText })
    onApply(sText ? { sText } : null)
  }
  const numInput = (sField, sPh) => (
    <input
      onKeyDown={onEnter}
      inputMode="numeric"
      value={vDraft[sField] ? groupRp(vDraft[sField]) : ''}
      onChange={(e) => setDraft({ ...vDraft, [sField]: parseRp(e.target.value).replace('-', '') || undefined })}
      placeholder={sPh}
      aria-label={sPh}
      className={`${sINPUT} text-right`}
    />
  )
  const [sAsc, sDesc] = sortLabels(vCol)
  const sTitle = t('filterLabel', { label: vCol.sLabel })

  const menu = vPos && (
    <div
      ref={refMenu}
      role="dialog"
      aria-label={sTitle}
      style={
        vPos.bSheet
          ? { position: 'fixed', left: 0, right: 0, bottom: vPos.nBottom, maxHeight: vPos.nMaxH }
          : { position: 'fixed', top: vPos.nTop, bottom: vPos.nBottom, left: vPos.nLeft, width: nMENU_W, maxHeight: vPos.nMaxH }
      }
      className={`z-[61] flex flex-col gap-2 border border-line bg-panel p-3 text-left text-sm font-normal tracking-normal text-body normal-case shadow-lg ${
        vPos.bSheet ? 'rounded-t-2xl pb-[max(0.75rem,env(safe-area-inset-bottom))]' : 'rounded-xl'
      }`}
    >
      {vPos.bSheet && <p className="shrink-0 font-semibold text-heading">{vCol.sLabel}</p>}
      {bSort && (
        <div className="shrink-0 space-y-1 border-b border-line pb-2">
          {[['asc', sAsc], ['desc', sDesc]].map(([d, sLabel]) => (
            <button
              key={d}
              type="button"
              onClick={() => (onSort(sDir === d ? null : { sKey: vCol.sKey, sDir: d }), close())}
              className={`block w-full rounded-md px-2 py-1.5 text-left ${sDir === d ? 'sel' : 'hover:bg-sunken'}`}
            >
              {d === 'asc' ? '↑' : '↓'} {sLabel}
            </button>
          ))}
        </div>
      )}
      {vCol.sKind === 'list' && (
        <ListBody
          aValues={aValues}
          aDraft={vDraft.aSel}
          setDraft={(a) => setDraft((o) => ({ ...o, aSel: a }))}
          sFind={vDraft.sFind}
          setFind={(x) => setDraft((o) => ({ ...o, sFind: x }))}
        />
      )}
      {vCol.sKind === 'text' && (
        <input
          type="search"
          value={vDraft.sText || ''}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && close()}
          placeholder={t('contains')}
          aria-label={t('contains2')}
          className={sINPUT}
        />
      )}
      {vCol.sKind === 'num' && (
        <div className="grid grid-cols-2 gap-2">
          {numInput('sMin', t('minRp'))}
          {numInput('sMax', t('maxRp'))}
        </div>
      )}
      <div className="flex shrink-0 items-center gap-2 border-t border-line pt-2">
        {bActive && (
          <button type="button" onClick={() => (onApply(null), close())} className="text-xs font-semibold text-link hover:underline">
            {t('clear')}
          </button>
        )}
        {vCol.sKind !== 'text' && (
          <button type="button" onClick={close} className={`${sBTN} ml-auto`}>
            {t('cancel')}
          </button>
        )}
        <button
          type="button"
          onClick={vCol.sKind === 'text' ? close : apply}
          disabled={vCol.sKind === 'list' && listEmpty()}
          className={`${sBTN} ${vCol.sKind === 'text' ? 'ml-auto' : ''} btn-primary disabled:opacity-40`}
        >
          {vCol.sKind === 'text' ? t('done') : 'OK'}
        </button>
      </div>
    </div>
  )

  return (
    <span className={`inline-flex items-center gap-0.5 ${vCol.bRight ? 'flex-row-reverse' : ''}`}>
      {bSort ? (
        <button
          type="button"
          onClick={cycleSort}
          title={t('sortByLabel', { label: vCol.sLabel })}
          className={`inline-flex items-center gap-1 rounded px-1 py-0.5 hover:bg-black/5 ${vCol.bRight ? 'flex-row-reverse' : ''} ${sDir ? 'text-link' : ''}`}
        >
          <span>{vCol.sShort ?? vCol.sLabel}</span>
          <SortIcon sDir={sDir} />
        </button>
      ) : (
        <span className="px-1">{vCol.sShort ?? vCol.sLabel}</span>
      )}
      {bFilter && (
        <button
          ref={refBtn}
          type="button"
          onClick={() => (vPos ? close() : open())}
          aria-haspopup="dialog"
          aria-expanded={Boolean(vPos)}
          aria-label={sTitle}
          title={sTitle}
          className={`relative inline-flex h-6 w-6 items-center justify-center rounded hover:bg-black/5 ${bActive ? 'text-link' : 'text-faint'}`}
        >
          <FunnelIcon bOn={bActive} />
          {bActive && vFilter.aSel && (
            <span className="absolute -top-1 -right-1 rounded-full bg-accent px-1 text-[9px] leading-[14px] font-bold text-white">{vFilter.aSel.length}</span>
          )}
        </button>
      )}
      {menu &&
        createPortal(
          <>
            {vPos.bSheet && <div className="fixed inset-0 z-[60] bg-black/40" aria-hidden="true" />}
            {menu}
          </>,
          document.body,
        )}
    </span>
  )
}
