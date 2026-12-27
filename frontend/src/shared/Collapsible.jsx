// =========================
// KARTU BUKA-TUTUP & DAFTAR 3 BARIS (dipakai semua modul)
// - Collapsible: judul + tanda ›/⌄; mulai tertutup, lalu buka/tutupnya diingat selama aplikasi terbuka
//   (pindah halaman lalu kembali = tetap seperti terakhir). Tombol di kanan judul (sAside) tidak ikut membuka/menutup.
// - usePaged: tampilkan 3 baris. Kiri bawah "Show more (n)" / "Show less", kanan bawah ‹ 1–3 of n ›
//   (pager hanya saat Show less).
// =========================
import { useEffect, useRef } from 'react'
import Icon from './Icon.jsx'
import { readSticky, useAutoKey, useSticky, writeSticky } from './sticky.js'
import { t } from '../i18n/index.js'

export function Chevron({ bOpen }) {
  return <Icon sName="chevron-right" className={`h-4 w-4 text-faint transition-transform ${bOpen ? 'rotate-90' : ''}`} />
}

// bForceOpen: dibuka otomatis (mis. setelah klik "+ Add" di kanan judul)
export function Collapsible({ sTitle, sSub, aside, children, bForceOpen = false, className = '', bPlain = false, sKey }) {
  const sAuto = useAutoKey(typeof sTitle === 'string' ? sTitle : 'card')
  const [bOpen, setOpen] = useSticky(`open:${sKey || sAuto}`, false)
  useEffect(() => {
    if (bForceOpen) setOpen(true)
  }, [bForceOpen])
  const sBox = bPlain ? '' : 'card'
  return (
    <section className={`${sBox} ${className}`}>
      <div className={`flex items-center gap-2 ${bPlain ? 'py-2' : `card-head px-5 py-3.5 ${bOpen ? 'rounded-t-2xl' : 'rounded-2xl !border-b-0'}`}`}>
        <button
          type="button"
          onClick={() => setOpen(!bOpen)}
          aria-expanded={bOpen}
          className={`flex min-w-0 flex-1 items-center gap-2 text-left ${bPlain ? '-my-2 py-2' : '-my-3.5 py-3.5'}`}
        >
          <Chevron bOpen={bOpen} />
          <span className="min-w-0">
            <span className={`block ${bPlain ? 'font-semibold text-heading' : 'text-[15px] font-bold text-link sm:text-base'}`}>{sTitle}</span>
            {sSub && <span className="block text-xs text-muted">{sSub}</span>}
          </span>
        </button>
        {aside && <div className="flex shrink-0 items-center gap-2">{aside}</div>}
      </div>
      {bOpen && <div className={bPlain ? 'pb-2' : 'px-5 pt-4 pb-5'}>{children}</div>}
    </section>
  )
}

// bStartAll: mulai dalam keadaan "Show more" (mis. membuka item tertentu dari link)
// nStartAt: index item yang ingin terlihat pertama kali (halaman yang memuatnya dibuka)
// Standar semua daftar & tabel: mulai 3 baris; pilihan 3 / 5 / 10 / 50 / 100 (selalu mulai 3 saat dibuka)
export const aSIZES = [3, 5, 10, 50, 100]

// Jumlah baris, "Show more", dan halaman diingat selama aplikasi terbuka (kunci: halaman + posisi + sResetKey);
// direset saat sResetKey berubah (pindah periode / filter) atau jumlah data berubah setelah dimuat.
// bSizes=false: tanpa pilihan 3/5/10/50/100 (mis. panel sempit); Show more/less tetap menambah/mengurangi nSize baris
export function usePaged(aItems, nSize = 3, sResetKey = '', { bStartAll = false, nStartAt = 0, sKey, bSizes = true } = {}) {
  const aAll = aItems || []
  const sAuto = useAutoKey(`paged|${sKey || ''}`)
  const sStore = `paged:${sAuto}`
  const bLinked = bStartAll || nStartAt > 0 // dibuka dari link: jangan pakai yang diingat
  const vSaved = bLinked ? null : readSticky(sStore, null)
  const bUse = vSaved && vSaved.k === sResetKey
  const [nSz, setSzRaw] = useSticky(`${sStore}:sz`, bUse ? vSaved.sz : nSize, true)
  const nStartPage = Math.max(0, Math.floor(nStartAt / nSz))
  const [nMore, setMoreRaw] = useSticky(`${sStore}:more`, bUse ? vSaved.more : bStartAll ? aAll.length : 0, true) // "Tampilkan lebih banyak"
  const [nPage, setPageRaw] = useSticky(`${sStore}:pg`, bUse ? vSaved.page : nStartPage, true)
  const vNow = useRef({ k: sResetKey, sz: nSz, more: nMore, page: nPage })
  const save = (v) => {
    vNow.current = { ...vNow.current, ...v, k: sResetKey }
    writeSticky(sStore, vNow.current)
  }
  const setSz = (n) => (setSzRaw(n), save({ sz: n }))
  const setMore = (n) => (setMoreRaw(n), save({ more: n }))
  const setPage = (n) => (setPageRaw(n), save({ page: n }))
  const nTotal = aAll.length
  const nPages = Math.max(1, Math.ceil(nTotal / nSz))
  const refPrev = useRef({ k: sResetKey, n: nTotal })
  useEffect(() => {
    const p = refPrev.current
    refPrev.current = { k: sResetKey, n: nTotal }
    if (p.k === sResetKey && (p.n === nTotal || p.n === 0)) return // data baru dimuat: tetap seperti terakhir
    setPage(nStartPage)
    setMore(bStartAll ? nTotal : 0)
  }, [sResetKey, nTotal, nStartPage, bStartAll]) // eslint-disable-line react-hooks/exhaustive-deps
  const nCur = Math.min(nPage, nPages - 1)
  const nFromIdx = nCur * nSz
  const nToIdx = Math.min(nTotal, nFromIdx + nSz + nMore)
  const aPage = aAll.slice(nFromIdx, nToIdx)
  const nLeft = nTotal - nToIdx
  const go = (n) => (setPage(n), setMore(0))
  const footer =
    nTotal > aSIZES[0] ? (
      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-line pt-2 text-xs">
        {nLeft > 0 && (
          <button type="button" onClick={() => setMore(nMore + nSz)} className="font-semibold text-link hover:underline">
            {t('showMoreN', { n: Math.min(nLeft, nSz) })}
          </button>
        )}
        {nMore > 0 && (
          <button type="button" onClick={() => setMore(0)} className="font-semibold text-link hover:underline">
            {t('showLess')}
          </button>
        )}
        {bSizes && <div className="flex items-center gap-1 text-muted" role="group" aria-label={t('rowsPerPage')}>
          <span>{t('rows2')}</span>
          {aSIZES.map((n) => (
            <button
              key={n}
              type="button"
              onClick={() => (setSz(n), go(0))}
              aria-pressed={nSz === n}
              className={`min-w-7 rounded-md px-1.5 py-1 ${nSz === n ? 'sel' : 'hover:bg-sunken'}`}
            >
              {n}
            </button>
          ))}
        </div>}
        <div className="ml-auto flex items-center gap-1 text-muted">
          <button type="button" onClick={() => go(nCur - 1)} disabled={nCur === 0} aria-label={t('previous')} className="btn btn-sm">
            ‹
          </button>
          <span className="px-1 tabular-nums">
            {nTotal ? nFromIdx + 1 : 0}–{nToIdx} {t('of')} {nTotal}
          </span>
          <button type="button" onClick={() => go(nCur + 1)} disabled={nToIdx >= nTotal} aria-label={t('next')} className="btn btn-sm">
            ›
          </button>
        </div>
      </div>
    ) : null
  return { aPage, footer, nTotal }
}

// Daftar siap pakai: render tiap item + footer
export function PagedList({
  aItems,
  renderItem,
  sEmpty,
  nSize = 3,
  sResetKey = '',
  sTag = 'div',
  className = 'divide-y divide-line',
  bStartAll = false,
  nStartAt = 0,
  sKey,
}) {
  const { aPage, footer } = usePaged(aItems, nSize, sResetKey, { bStartAll, nStartAt, sKey: sKey || sEmpty || '' })
  const Tag = sTag
  if (!aItems?.length) return sEmpty ? <p className="text-sm text-muted">{sEmpty}</p> : null
  return (
    <>
      <Tag className={className}>{aPage.map(renderItem)}</Tag>
      {footer}
    </>
  )
}
