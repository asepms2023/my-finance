// =========================
// PENJELASAN ANGKA / ISTILAH (satu komponen untuk seluruh aplikasi)
// Laptop (ada hover): arahkan kursor → kotak kecil berisi judul + rumus; klik juga bisa.
// HP (tidak ada hover): ketuk → panel dari bawah layar (bottom sheet); ketuk di luar / Close untuk menutup.
// Tanda yang bisa dijelaskan: garis bawah putus-putus. Satu penjelasan tampil pada satu waktu.
// Mode penjelasan "Sembunyikan" (Settings › Tampilan): angka/teks tetap tampil, tanpa garis & penjelasan.
// =========================
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { t } from '../i18n/index.js'
import { useNotesMode } from './notes.js'

const bHover = () => typeof window !== 'undefined' && window.matchMedia?.('(hover: hover) and (pointer: fine)').matches

export default function InfoTip({ sTitle, aLines = [], children, className = '' }) {
  const [vPos, setPos] = useState(null) // laptop: posisi kotak
  const [bSheet, setSheet] = useState(false) // HP: panel bawah
  const refEl = useRef(null)
  const aShow = aLines.filter(Boolean)
  const sNotes = useNotesMode()

  // hanya satu penjelasan terbuka: tutup bila ada InfoTip lain dibuka
  useEffect(() => {
    const fnOther = (e) => e.detail !== refEl.current && (setPos(null), setSheet(false))
    window.addEventListener('myf-infotip', fnOther)
    return () => window.removeEventListener('myf-infotip', fnOther)
  }, [])
  const announce = () => window.dispatchEvent(new CustomEvent('myf-infotip', { detail: refEl.current }))

  function openBox() {
    const r = refEl.current?.getBoundingClientRect()
    if (!r) return
    announce()
    const nW = 300
    const nLeft = Math.max(8, Math.min(r.left, window.innerWidth - nW - 8))
    const bBelow = r.bottom + 180 < window.innerHeight
    setPos({ left: nLeft, top: bBelow ? r.bottom + 6 : undefined, bottom: bBelow ? undefined : window.innerHeight - r.top + 6, width: nW })
  }
  function onClick(e) {
    e.stopPropagation()
    if (bHover()) return vPos ? setPos(null) : openBox()
    announce()
    setSheet(true)
  }

  if (sNotes === 'HIDE') return <span className={className}>{children}</span>

  const vBody = (
    <>
      <p className="font-semibold text-ink">{sTitle}</p>
      {aShow.map((s, i) => (
        <p key={i} className="mt-1 text-muted">
          {s}
        </p>
      ))}
    </>
  )

  return (
    <>
      <span
        ref={refEl}
        role="button"
        tabIndex={0}
        onClick={onClick}
        onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && onClick(e)}
        onMouseEnter={() => bHover() && openBox()}
        onMouseLeave={() => bHover() && setPos(null)}
        className={`cursor-help border-b border-dotted border-line-strong ${className}`}
      >
        {children}
      </span>
      {vPos &&
        createPortal(
          <div
            className="pointer-events-none fixed z-[70] rounded-lg border border-line bg-panel p-3 text-xs shadow-lg"
            style={{ left: vPos.left, top: vPos.top, bottom: vPos.bottom, width: vPos.width }}
          >
            {vBody}
          </div>,
          document.body,
        )}
      {bSheet &&
        createPortal(
          <div className="fixed inset-0 z-[70] flex items-end bg-black/30" onClick={() => setSheet(false)}>
            <div
              className="max-h-[60vh] w-full overflow-auto rounded-t-2xl bg-panel p-4 pb-6 text-sm shadow-xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-line-strong" />
              {vBody}
              <button
                type="button"
                onClick={() => setSheet(false)}
                className="mt-4 w-full rounded-lg border border-line-strong py-2 text-sm text-body"
              >
                {t('close')}
              </button>
            </div>
          </div>,
          document.body,
        )}
    </>
  )
}
