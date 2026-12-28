// =========================
// TOMBOL ⋯ (AKSI LAIN): aksi yang jarang dipakai (Tautkan, Export, Import) dikumpulkan di sini
// aItems: [{ sKey, sLabel, sIcon?, onClick, bDisabled?, bSep? }]  · bSep = garis pemisah di atas item ini
// Tutup: pilih item, klik di luar, atau Esc.
// =========================
import { useEffect, useRef, useState } from 'react'
import Icon from './Icon.jsx'
import { t } from '../i18n/index.js'

export default function MoreMenu({ aItems, sLabel = t('moreActions') }) {
  const [vPos, setPos] = useState(null) // null = tertutup; { nTop, nLeft, nW }
  const bOpen = Boolean(vPos)
  const ref = useRef(null)
  const refBtn = useRef(null)
  const setOpen = (b) => {
    const bNext = typeof b === 'function' ? b(bOpen) : b
    if (!bNext) return setPos(null)
    // posisi dihitung dari tombol: rata kanan dengan tombol, tetapi tidak keluar layar (HP 320px)
    const r = refBtn.current.getBoundingClientRect()
    const nW = Math.min(240, window.innerWidth - 16)
    setPos({ nTop: r.bottom + 4, nLeft: Math.max(8, Math.min(r.right - nW, window.innerWidth - nW - 8)), nW })
  }
  useEffect(() => {
    if (!bOpen) return undefined
    const onDown = (e) => !ref.current?.contains(e.target) && setPos(null)
    const onKey = (e) => e.key === 'Escape' && setPos(null)
    document.addEventListener('mousedown', onDown)
    document.addEventListener('touchstart', onDown, { passive: true })
    document.addEventListener('keydown', onKey)
    const onMove = () => setPos(null)
    window.addEventListener('scroll', onMove, true)
    window.addEventListener('resize', onMove)
    return () => {
      window.removeEventListener('scroll', onMove, true)
      window.removeEventListener('resize', onMove)
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('touchstart', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [bOpen])
  const aShow = aItems.filter(Boolean)
  if (!aShow.length) return null
  return (
    <span ref={ref} className="relative inline-flex">
      <button
        ref={refBtn}
        type="button"
        onClick={() => setOpen((b) => !b)}
        aria-haspopup="menu"
        aria-expanded={bOpen}
        aria-label={sLabel}
        title={sLabel}
        className="btn btn-sm !px-2.5"
      >
        <Icon sName="more" className="h-4 w-4" />
      </button>
      {bOpen && (
        <div role="menu" style={{ position: 'fixed', top: vPos.nTop, left: vPos.nLeft, width: vPos.nW }} className="z-40 overflow-hidden rounded-xl border border-line bg-panel py-1 text-sm shadow-lg">
          {aShow.map((v) => (
            <button
              key={v.sKey}
              type="button"
              role="menuitem"
              disabled={v.bDisabled}
              onClick={() => (setOpen(false), v.onClick())}
              className={`flex w-full items-center gap-2.5 px-3 py-2.5 text-left text-body hover:bg-sunken disabled:opacity-40 ${v.bSep ? 'border-t border-line' : ''}`}
            >
              {v.sIcon && <Icon sName={v.sIcon} className="h-4 w-4 text-muted" />}
              {v.sLabel}
            </button>
          ))}
        </div>
      )}
    </span>
  )
}
