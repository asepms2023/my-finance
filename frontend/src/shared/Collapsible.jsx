// =========================
// KARTU BUKA-TUTUP & DAFTAR 3 BARIS (dipakai semua modul)
// - Collapsible: judul + tanda ›/⌄; selalu tertutup saat halaman dibuka. Tombol di kanan judul (sAside)
//   tidak ikut membuka/menutup.
// - usePaged: tampilkan 3 baris. Kiri bawah "Show more (n)" / "Show less", kanan bawah ‹ 1–3 of n ›
//   (pager hanya saat Show less).
// =========================
import { useEffect, useState } from 'react'

export function Chevron({ bOpen }) {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
      aria-hidden="true"
      className={`shrink-0 text-slate-400 transition-transform ${bOpen ? 'rotate-90' : ''}`}
    >
      <path d="M9 6l6 6-6 6" />
    </svg>
  )
}

// bForceOpen: dibuka otomatis (mis. setelah klik "+ Add" di kanan judul)
export function Collapsible({ sTitle, sSub, aside, children, bForceOpen = false, className = '', bPlain = false }) {
  const [bOpen, setOpen] = useState(false)
  useEffect(() => {
    if (bForceOpen) setOpen(true)
  }, [bForceOpen])
  const sBox = bPlain ? '' : 'rounded-2xl bg-white shadow-sm'
  return (
    <section className={`${sBox} ${className}`}>
      <div className={`flex items-center gap-2 ${bPlain ? 'py-2' : 'px-5 py-3.5'}`}>
        <button
          type="button"
          onClick={() => setOpen(!bOpen)}
          aria-expanded={bOpen}
          className="flex min-w-0 flex-1 items-center gap-2 text-left"
        >
          <Chevron bOpen={bOpen} />
          <span className="min-w-0">
            <span className="block font-semibold text-primary">{sTitle}</span>
            {sSub && <span className="block text-xs text-slate-500">{sSub}</span>}
          </span>
        </button>
        {aside && <div className="flex shrink-0 items-center gap-2">{aside}</div>}
      </div>
      {bOpen && <div className={bPlain ? 'pb-2' : 'px-5 pb-5'}>{children}</div>}
    </section>
  )
}

// bStartAll: mulai dalam keadaan "Show more" (mis. membuka item tertentu dari link)
// nStartAt: index item yang ingin terlihat pertama kali (halaman yang memuatnya dibuka)
const aSIZES = [3, 5, 10]

export function usePaged(aItems, nSize = 3, sResetKey = '', { bStartAll = false, nStartAt = 0 } = {}) {
  const aAll = aItems || []
  const [nSz, setSz] = useState(nSize) // baris per halaman: 3 / 5 / 10
  const nStartPage = Math.max(0, Math.floor(nStartAt / nSz))
  const [bAll, setAll] = useState(bStartAll)
  const [nPage, setPage] = useState(nStartPage)
  const nTotal = aAll.length
  const nPages = Math.max(1, Math.ceil(nTotal / nSz))
  useEffect(() => {
    setPage(nStartPage)
  }, [sResetKey, nTotal, nStartPage])
  const nCur = Math.min(nPage, nPages - 1)
  const aPage = bAll ? aAll : aAll.slice(nCur * nSz, nCur * nSz + nSz)
  const nFrom = nCur * nSz + 1
  const nTo = Math.min(nTotal, nFrom + nSz - 1)
  const footer =
    nTotal > aSIZES[0] ? (
      <div className="mt-2 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-2 text-xs">
        <button type="button" onClick={() => (setAll(!bAll), setPage(0))} className="font-semibold text-accent hover:underline">
          {bAll ? 'Show less' : `Show more (${nTotal})`}
        </button>
        {!bAll && (
          <div className="flex items-center gap-1 text-slate-500" role="group" aria-label="Rows per page">
            <span>Rows</span>
            {aSIZES.map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => (setSz(n), setPage(0))}
                aria-pressed={nSz === n}
                className={`rounded-md px-1.5 py-0.5 ${nSz === n ? 'bg-primary text-white' : 'hover:bg-slate-100'}`}
              >
                {n}
              </button>
            ))}
          </div>
        )}
        {!bAll && nTotal > nSz && (
          <div className="ml-auto flex items-center gap-1 text-slate-600">
            <button
              type="button"
              onClick={() => setPage(nCur - 1)}
              disabled={nCur === 0}
              aria-label="Previous"
              className="rounded-md border border-slate-300 px-2 py-1 disabled:opacity-30"
            >
              ‹
            </button>
            <span className="px-1 tabular-nums">
              {nFrom}–{nTo} of {nTotal}
            </span>
            <button
              type="button"
              onClick={() => setPage(nCur + 1)}
              disabled={nCur >= nPages - 1}
              aria-label="Next"
              className="rounded-md border border-slate-300 px-2 py-1 disabled:opacity-30"
            >
              ›
            </button>
          </div>
        )}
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
  className = 'divide-y divide-slate-100',
  bStartAll = false,
  nStartAt = 0,
}) {
  const { aPage, footer } = usePaged(aItems, nSize, sResetKey, { bStartAll, nStartAt })
  const Tag = sTag
  if (!aItems?.length) return sEmpty ? <p className="text-sm text-slate-500">{sEmpty}</p> : null
  return (
    <>
      <Tag className={className}>{aPage.map(renderItem)}</Tag>
      {footer}
    </>
  )
}
