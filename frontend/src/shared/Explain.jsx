// =========================
// PENJELASAN YANG BISA DISEMBUNYIKAN (lihat shared/notes.js)
// <Note>     : paragraf penjelasan / rumus. ICON = link "ⓘ Cara membaca ▾" yang bisa dibuka di tempat,
//              FULL = paragraf seperti biasa, HIDE = tidak tampil.
//              bIcon = penjelasan ini sudah punya ikon ⓘ di labelnya (InfoIcon), jadi di mode ICON tidak tampil.
// <InfoIcon> : ikon ⓘ kecil di samping label (hanya di mode ICON). Klik → panel penjelasan
//              (laptop: kotak melayang, HP: lembar dari bawah). Area ketuk ±32px walau ikonnya kecil.
// JANGAN dipakai untuk peringatan (dana kurang, OVER, lebih batas aman) atau data (tanggal, dompet, nominal):
// itu harus selalu tampil.
// =========================
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useNotesMode } from './notes.js'
import { t } from '../i18n/index.js'

const bPhone = () => typeof window !== 'undefined' && window.innerWidth < 640

export function InfoIcon({ sTitle, aLines = [], children, className = '' }) {
  const sMode = useNotesMode()
  const refBtn = useRef(null)
  const refBox = useRef(null)
  const [vPos, setPos] = useState(null)
  useEffect(() => {
    if (!vPos) return undefined
    const onDown = (e) => !refBox.current?.contains(e.target) && !refBtn.current?.contains(e.target) && setPos(null)
    const onKey = (e) => e.key === 'Escape' && setPos(null)
    const onOther = (e) => e.detail !== refBtn.current && setPos(null)
    document.addEventListener('mousedown', onDown)
    document.addEventListener('touchstart', onDown, { passive: true })
    document.addEventListener('keydown', onKey)
    window.addEventListener('myf-infotip', onOther)
    window.addEventListener('resize', () => setPos(null), { once: true })
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('touchstart', onDown)
      document.removeEventListener('keydown', onKey)
      window.removeEventListener('myf-infotip', onOther)
    }
  }, [vPos])
  if (sMode !== 'ICON') return null
  const aShow = aLines.filter(Boolean)
  function open(e) {
    e.preventDefault()
    e.stopPropagation()
    if (vPos) return setPos(null)
    window.dispatchEvent(new CustomEvent('myf-infotip', { detail: refBtn.current }))
    if (bPhone()) return setPos({ bSheet: true })
    const r = refBtn.current.getBoundingClientRect()
    const nW = Math.min(320, window.innerWidth - 16)
    const nLeft = Math.max(8, Math.min(r.left - 12, window.innerWidth - nW - 8))
    const bBelow = r.bottom + 220 < window.innerHeight
    setPos({ nLeft, nW, nTop: bBelow ? r.bottom + 6 : undefined, nBottom: bBelow ? undefined : window.innerHeight - r.top + 6 })
  }
  const vBody = (
    <>
      <p className="font-semibold text-heading">{sTitle}</p>
      {aShow.map((s, i) => (
        <p key={i} className="mt-1.5 text-muted">
          {s}
        </p>
      ))}
      {children && <div className="mt-1.5 text-muted">{children}</div>}
    </>
  )
  return (
    <>
      <button
        ref={refBtn}
        type="button"
        onClick={open}
        aria-label={t('explainLabel', { label: sTitle })}
        aria-expanded={Boolean(vPos)}
        className={`relative ml-1 inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full border border-accent/60 align-[-2px] text-[10px] leading-none font-bold text-link normal-case before:absolute before:-inset-2 before:content-[''] hover:bg-accent-soft ${className}`}
      >
        i
      </button>
      {vPos &&
        createPortal(
          vPos.bSheet ? (
            <div className="fixed inset-0 z-[70] flex items-end bg-black/40">
              <div ref={refBox} className="max-h-[70vh] w-full overflow-auto rounded-t-2xl bg-panel p-4 pb-[max(1.5rem,env(safe-area-inset-bottom))] text-sm shadow-xl">
                <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-line-strong" />
                {vBody}
                <button type="button" onClick={() => setPos(null)} className="btn mt-4 w-full">
                  {t('close')}
                </button>
              </div>
            </div>
          ) : (
            <div
              ref={refBox}
              role="dialog"
              aria-label={sTitle}
              className="fixed z-[70] rounded-xl border border-line bg-panel p-3 text-xs shadow-lg"
              style={{ left: vPos.nLeft, top: vPos.nTop, bottom: vPos.nBottom, width: vPos.nW }}
            >
              {vBody}
            </div>
          ),
          document.body,
        )}
    </>
  )
}

export function Note({ className = 'text-xs text-muted', sTitle, bIcon = false, children }) {
  const sMode = useNotesMode()
  const [bOpen, setOpen] = useState(false)
  if (sMode === 'HIDE' || (sMode === 'ICON' && bIcon)) return null
  if (sMode === 'FULL') return <div className={className}>{children}</div>
  // ICON: margin dari className tetap dipakai agar jarak halaman sama
  const sMargin = className
    .split(' ')
    .filter((c) => /^-?m[trblxy]?-/.test(c) || c === 'basis-full')
    .join(' ')
  return (
    <div className={`${sMargin} text-xs`}>
      <button type="button" onClick={() => setOpen((b) => !b)} aria-expanded={bOpen} className="inline-flex items-center gap-1 font-semibold text-link hover:underline">
        <span aria-hidden="true" className="inline-flex h-3.5 w-3.5 items-center justify-center rounded-full border border-accent/60 text-[9px] leading-none">
          i
        </span>
        {sTitle || t('howToRead')}
        <span aria-hidden="true" className={`transition-transform ${bOpen ? 'rotate-180' : ''}`}>
          ▾
        </span>
      </button>
      {bOpen && <div className="mt-1.5 rounded-none border-l-2 border-accent/40 pl-2.5 leading-relaxed text-muted">{children}</div>}
    </div>
  )
}

// Petunjuk sekali saja (per perangkat): ⓘ bisa diketuk
export function NotesIntro() {
  const sMode = useNotesMode()
  const [bSeen, setSeen] = useState(() => {
    try {
      return window.localStorage.getItem('myf_notes_intro') === '1'
    } catch {
      return true
    }
  })
  if (sMode !== 'ICON' || bSeen) return null
  const close = () => {
    setSeen(true)
    try {
      window.localStorage.setItem('myf_notes_intro', '1')
    } catch {
      /* penyimpanan browser tidak tersedia */
    }
  }
  return (
    <div className="mb-3 flex items-start gap-3 rounded-xl border border-accent/30 bg-accent-soft px-3 py-2.5 text-xs text-body">
      <span aria-hidden="true" className="mt-0.5 inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full border border-accent/60 text-[10px] font-bold text-link">
        i
      </span>
      <p className="flex-1">{t('notesIntro')}</p>
      <button type="button" onClick={close} className="font-semibold text-link hover:underline">
        {t('gotIt')}
      </button>
    </div>
  )
}
