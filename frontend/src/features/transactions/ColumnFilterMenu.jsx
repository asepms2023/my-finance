// =========================
// JUDUL KOLOM + MENU FILTER ALA EXCEL (tampilan Table)
// Klik ▾ di judul kolom -> menu: Sort A→Z / Z→A, lalu filter sesuai jenis kolom, OK / Cancel / Clear.
// Note (contains) berlaku langsung saat mengetik; kolom lain berlaku setelah OK (atau Enter).
// Menu memakai posisi fixed dan dirender langsung di <body> (portal) supaya tidak terpotong tabel yang bisa
// digeser dan tidak tertimpa kolom yang di-freeze.
// Tutup: klik di luar atau Esc. Saat tabel/halaman digeser, menu mengikuti judul kolom.
// =========================
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { groupRp, parseRp } from '../../shared/money.js'
import { isColActive } from './txnColumns.js'
import { t } from '../../i18n/index.js'

const sBTN = 'btn btn-sm'
const sINPUT = 'input input-sm w-full'
const nMENU_W = 260

function SortButtons({ vCol, vSort, onSort }) {
  const bNum = vCol.sKind === 'num' || vCol.sKey === 'date'
  const aOpts = [
    ['asc', bNum ? (vCol.sKey === 'date' ? t('oldestNewest') : t('smallestLargest')) : t('sortAZ')],
    ['desc', bNum ? (vCol.sKey === 'date' ? t('newestOldest') : t('largestSmallest')) : t('sortZA')],
  ]
  return (
    <div className="space-y-1 border-b border-line pb-2">
      {aOpts.map(([sDir, sLabel]) => {
        const bOn = vSort?.sKey === vCol.sKey && vSort.sDir === sDir
        return (
          <button
            key={sDir}
            type="button"
            onClick={() => onSort(bOn ? null : { sKey: vCol.sKey, sDir })}
            className={`block w-full rounded-md px-2 py-1 text-left text-sm ${bOn ? 'sel' : 'hover:bg-sunken'}`}
          >
            {sDir === 'asc' ? '↑' : '↓'} {sLabel}
          </button>
        )
      })}
    </div>
  )
}

function ListBody({ aValues, aDraft, setDraft }) {
  const [sFind, setFind] = useState('')
  const aVisible = aValues.filter(([, s]) => String(s).toLowerCase().includes(sFind.toLowerCase()))
  const aChecked = aDraft ?? aValues.map(([x]) => x)
  const bAll = aVisible.every(([x]) => aChecked.includes(x))
  const toggleAll = () => {
    const aVis = aVisible.map(([x]) => x)
    setDraft(bAll ? aChecked.filter((x) => !aVis.includes(x)) : [...new Set([...aChecked, ...aVis])])
  }
  const toggle = (x) => setDraft(aChecked.includes(x) ? aChecked.filter((y) => y !== x) : [...aChecked, x])
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2">
      <input
        type="search"
        value={sFind}
        onChange={(e) => setFind(e.target.value)}
        placeholder={t('search')}
        aria-label={t('searchValues')}
        className={sINPUT}
      />
      <div className="max-h-52 min-h-0 flex-1 overflow-y-auto rounded-md border border-line p-1 text-sm">
        <label className="flex items-center gap-2 px-1 py-0.5 font-semibold">
          <input type="checkbox" checked={bAll && aVisible.length > 0} onChange={toggleAll} />
          {t('selectAll')}
        </label>
        {aVisible.map(([x, sLabel, n]) => (
          <label key={x} className="flex items-center gap-2 px-1 py-0.5">
            <input type="checkbox" checked={aChecked.includes(x)} onChange={() => toggle(x)} />
            <span className="min-w-0 flex-1 truncate">{sLabel}</span>
            {n != null && <span className="text-xs text-muted tabular-nums">{n}</span>}
          </label>
        ))}
        {aVisible.length === 0 && <p className="px-1 py-0.5 text-muted">{t('noMatch')}</p>}
      </div>
    </div>
  )
}

export default function ColumnFilterMenu({ vCol, vFilter, vSort, aValues, onApply, onSort }) {
  const refBtn = useRef(null)
  const refMenu = useRef(null)
  const [vPos, setPos] = useState(null) // null = tertutup
  const [vDraft, setDraft] = useState({})
  const bActive = isColActive(vFilter)
  const bSorted = vSort?.sKey === vCol.sKey

  // Menu dibuka di bawah judul kolom; jika ruang di bawah sempit, dibuka ke atas. Tingginya dibatasi
  // sisa layar sehingga tombol OK selalu terlihat (daftar centang yang di-scroll).
  const place = () => {
    const r = refBtn.current?.getBoundingClientRect()
    const nH = window.innerHeight
    if (!r || r.bottom < 0 || r.top > nH) return null // judul kolom sudah tidak terlihat
    const nLeft = Math.max(8, Math.min(r.left, window.innerWidth - nMENU_W - 8))
    const nBelow = nH - r.bottom - 12
    const nAbove = r.top - 12
    if (nBelow >= 320 || nBelow >= nAbove) return { nLeft, nTop: r.bottom + 4, nMaxH: Math.max(160, nBelow) }
    return { nLeft, nBottom: nH - r.top + 4, nMaxH: Math.max(160, nAbove) }
  }
  const open = () => {
    setDraft({ ...(vFilter || {}) })
    setPos(place())
  }
  const close = () => setPos(null)

  useEffect(() => {
    if (!vPos) return undefined
    const onDown = (e) => {
      if (!refMenu.current?.contains(e.target) && !refBtn.current?.contains(e.target)) close()
    }
    const onKey = (e) => e.key === 'Escape' && close()
    // tabel/halaman digeser: menu ikut pindah mengikuti judul kolom (tutup jika judul keluar layar)
    const onScroll = (e) => !refMenu.current?.contains(e.target) && setPos(place())
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    window.addEventListener('scroll', onScroll, true)
    window.addEventListener('resize', close)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
      window.removeEventListener('scroll', onScroll, true)
      window.removeEventListener('resize', close)
    }
  }, [Boolean(vPos)]) // eslint-disable-line react-hooks/exhaustive-deps

  const apply = () => {
    const v = {}
    if (vCol.sKind === 'list' && vDraft.aSel && vDraft.aSel.length < aValues.length) v.aSel = vDraft.aSel
    if (vCol.sKind === 'text' && vDraft.sText) v.sText = vDraft.sText
    if (vCol.sKind === 'num') {
      if (vDraft.sMin) v.sMin = vDraft.sMin
      if (vDraft.sMax) v.sMax = vDraft.sMax
    }
    onApply(Object.keys(v).length ? v : null)
    close()
  }
  const onEnter = (e) => e.key === 'Enter' && (e.preventDefault(), apply())
  // Note: langsung berlaku saat mengetik; dikosongkan (termasuk tombol × di kotak) = filter Note hilang
  const setText = (sText) => {
    setDraft({ ...vDraft, sText })
    onApply(sText ? { sText } : null)
  }
  const numInput = (sField, sPh) => (
    <input
      onKeyDown={onEnter}
      inputMode="numeric"
      value={vDraft[sField] ? groupRp(vDraft[sField]) : ''}
      onChange={(e) =>
        setDraft({
          ...vDraft,
          [sField]: parseRp(e.target.value).replace('-', '') || undefined,
        })
      }
      placeholder={sPh}
      aria-label={sPh}
      className={`${sINPUT} text-right`}
    />
  )

  return (
    <>
      <button
        ref={refBtn}
        type="button"
        onClick={() => (vPos ? close() : open())}
        aria-haspopup="dialog"
        aria-expanded={Boolean(vPos)}
        title={t('filterLabel', { label: vCol.sLabel })}
        className={`inline-flex items-center gap-1 rounded px-1 py-0.5 uppercase hover:bg-sunken ${
          bActive || bSorted ? 'text-link' : ''
        }`}
      >
        {vCol.sLabel}
        <span aria-hidden="true" className="text-[10px]">
          {bActive ? '⧩' : bSorted ? (vSort.sDir === 'asc' ? '↑' : '↓') : '▾'}
        </span>
      </button>
      {vPos &&
        createPortal(
          <div
            ref={refMenu}
            role="dialog"
            aria-label={t('filterLabel', { label: vCol.sLabel })}
            style={{
              position: 'fixed',
              top: vPos.nTop,
              bottom: vPos.nBottom,
              left: vPos.nLeft,
              width: nMENU_W,
              maxHeight: vPos.nMaxH,
            }}
            className="z-[60] flex flex-col gap-2 rounded-xl border border-line bg-panel p-3 text-left font-normal tracking-normal text-body normal-case shadow-lg"
          >
            <div className="shrink-0">
              <SortButtons vCol={vCol} vSort={vSort} onSort={(v) => (onSort(v), close())} />
            </div>
            {vCol.sKind === 'list' && (
              <ListBody aValues={aValues} aDraft={vDraft.aSel} setDraft={(a) => setDraft({ ...vDraft, aSel: a })} />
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
                <button
                  type="button"
                  onClick={() => (onApply(null), close())}
                  className="text-xs font-semibold text-link hover:underline"
                >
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
                disabled={vCol.sKind === 'list' && vDraft.aSel?.length === 0}
                className={`${sBTN} ${vCol.sKind === 'text' ? 'ml-auto' : ''} border-accent bg-accent text-white hover:bg-accent disabled:opacity-40`}
              >
                {vCol.sKind === 'text' ? t('done') : 'OK'}
              </button>
            </div>
          </div>,
          document.body,
        )}
    </>
  )
}
