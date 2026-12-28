// =========================
// PENJELASAN YANG BISA DISEMBUNYIKAN (lihat shared/notes.js)
// <Note>     : paragraf penjelasan / rumus. ICON = link "ⓘ Cara membaca ▾" yang bisa dibuka di tempat,
//              FULL = paragraf seperti biasa, HIDE = tidak tampil.
//              bIcon = penjelasan ini sudah punya ikon ⓘ di labelnya (InfoIcon), jadi di mode ICON tidak tampil.
// <InfoIcon> : ikon ⓘ kecil di samping label (mode ICON; yang berisi rincian hitungan <Calc> juga di mode FULL). Klik → panel penjelasan
//              (laptop: kotak melayang, HP: lembar dari bawah). Area ketuk ±32px walau ikonnya kecil.
// JANGAN dipakai untuk peringatan (dana kurang, OVER, lebih batas aman) atau data (tanggal, dompet, nominal):
// itu harus selalu tampil.
// =========================
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router-dom'
import { formatRp } from './money.js'
import { useNotesMode } from './notes.js'
import { t } from '../i18n/index.js'

const bPhone = () => typeof window !== 'undefined' && window.innerWidth < 640

export function InfoIcon({ sTitle, aLines = [], children, className = '', bAlsoFull = Boolean(children) }) {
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
    const onScroll = (e) => !refBox.current?.contains(e.target) && !bPhone() && setPos(null)
    const onResize = () => setPos(null)
    window.addEventListener('scroll', onScroll, true)
    window.addEventListener('resize', onResize)
    return () => {
      window.removeEventListener('scroll', onScroll, true)
      window.removeEventListener('resize', onResize)
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('touchstart', onDown)
      document.removeEventListener('keydown', onKey)
      window.removeEventListener('myf-infotip', onOther)
    }
  }, [vPos])
  // rincian hitungan (children) juga tampil di mode Teks lengkap; penjelasan singkat (aLines) hanya di mode ⓘ
  if (sMode === 'HIDE' || (sMode === 'FULL' && !bAlsoFull)) return null
  const aShow = aLines.filter(Boolean)
  function open(e) {
    e.preventDefault()
    e.stopPropagation()
    if (vPos) return setPos(null)
    window.dispatchEvent(new CustomEvent('myf-infotip', { detail: refBtn.current }))
    if (bPhone()) return setPos({ bSheet: true })
    const r = refBtn.current.getBoundingClientRect()
    const nW = Math.min(children ? 380 : 320, window.innerWidth - 16)
    const nLeft = Math.max(8, Math.min(r.left - 12, window.innerWidth - nW - 8))
    // sisi dengan ruang lebih lega; tinggi dibatasi ruang itu (isi panjang bisa di-scroll di dalam kotak)
    const nBelow = window.innerHeight - r.bottom - 12
    const nAbove = r.top - 12
    const bBelow = nBelow >= 260 || nBelow >= nAbove
    setPos({ nLeft, nW, nTop: bBelow ? r.bottom + 6 : undefined, nBottom: bBelow ? undefined : window.innerHeight - r.top + 6, nMaxH: Math.max(160, bBelow ? nBelow : nAbove) })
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
              <div ref={refBox} onClick={(e) => e.target.closest('a') && setPos(null)} className="max-h-[70vh] w-full overflow-auto rounded-t-2xl bg-panel p-4 pb-[max(1.5rem,env(safe-area-inset-bottom))] text-sm shadow-xl">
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
              onClick={(e) => e.target.closest('a') && setPos(null)}
              className="fixed z-[70] overflow-y-auto rounded-xl border border-line bg-panel p-3 text-xs shadow-lg"
              style={{ left: vPos.nLeft, top: vPos.nTop, bottom: vPos.nBottom, width: vPos.nW, maxHeight: vPos.nMaxH }}
            >
              {vBody}
            </div>
          ),
          document.body,
        )}
    </>
  )
}

// ex = contoh hitungan (elemen <Calc aRows… />) yang tampil di bawah penjelasan sebagai "Lihat contoh hitungan"
export function Note({ className = 'text-xs text-muted', sTitle, bIcon = false, ex, children }) {
  const sMode = useNotesMode()
  const [bOpen, setOpen] = useState(false)
  if (sMode === 'HIDE' || (sMode === 'ICON' && bIcon)) return null
  if (sMode === 'FULL')
    return (
      <div className={className}>
        {children}
        {ex && <div className="mt-1.5">{ex}</div>}
      </div>
    )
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
      {bOpen && (
        <div className="mt-1.5 rounded-none border-l-2 border-accent/40 pl-2.5 leading-relaxed text-muted">
          {children}
          {ex && <div className="mt-2">{ex}</div>}
        </div>
      )}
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

// =========================
// RINCIAN HITUNGAN DENGAN ANGKA ANDA (isi panel ⓘ)
// aRows : [{ sSign: '' | '+' | '−', sLabel, nValue, sTo?, sSub?, bWarn? }]  sTo = link ke menu asal (bisa diklik)
// vTotal: { sLabel, nValue, bWarn? }
// aAvg  : [{ sLabel, nValue }] periode yang dipakai rata-rata; sAvgNote = periode yang dilewati / alasan
// aFrom / aUsed: [{ sLabel, sTo? }] "Diambil dari" / "Dipakai di"
// =========================
function Go({ v }) {
  return v.sTo ? (
    <Link to={v.sTo} className="font-semibold text-link hover:underline">
      {v.sLabel}
    </Link>
  ) : (
    <span className="text-body">{v.sLabel}</span>
  )
}

// "Lihat contoh hitungan" — buka/tutup diingat per perangkat; menutup contoh tidak menutup penjelasannya
function useExampleOpen() {
  const [b, setB] = useState(() => {
    try {
      return window.localStorage.getItem('myf_calc_ex') === '1'
    } catch {
      return false
    }
  })
  const set = (v) => {
    setB(v)
    try {
      window.localStorage.setItem('myf_calc_ex', v ? '1' : '0')
    } catch {
      /* penyimpanan browser tidak tersedia */
    }
  }
  return [b, set]
}

export function Calc({ sMeaning, aRows = [], vTotal, aAvg, sAvgTitle, sAvgNote, aFrom = [], aUsed = [], sNote, bExample }) {
  const aShow = aRows.filter(Boolean)
  const [bOpen, setOpen] = useExampleOpen()
  const bHasEx = aShow.length > 0 || (aAvg && aAvg.length > 0)
  return (
    <div className="space-y-2.5 text-xs">
      {sMeaning && <p className="text-body">{sMeaning}</p>}
      {sNote && <p className="text-muted">{sNote}</p>}
      {aFrom.length > 0 && (
        <p>
          <span className="font-semibold text-muted">{t('calcFrom')} </span>
          {aFrom.map((v, i) => (
            <span key={i}>
              {i > 0 && ' · '}
              <Go v={v} />
            </span>
          ))}
        </p>
      )}
      {aUsed.length > 0 && (
        <p>
          <span className="font-semibold text-muted">{t('calcUsedIn')} </span>
          {aUsed.map((v, i) => (
            <span key={i}>
              {i > 0 && ' · '}
              <Go v={v} />
            </span>
          ))}
        </p>
      )}
      {bHasEx && (
        <div>
          <button type="button" onClick={() => setOpen(!bOpen)} aria-expanded={bOpen} className="inline-flex items-center gap-1 font-semibold text-link hover:underline">
            <span aria-hidden="true" className={`inline-block transition-transform ${bOpen ? 'rotate-90' : ''}`}>
              ▸
            </span>
            {bExample ? t('calcExampleSample') : t('calcExample')}
          </button>
          {bOpen && (
            <div className="mt-1.5 space-y-2">
              {aShow.length > 0 && (
                <div className="rounded-lg bg-sunken px-2.5 py-2 tabular-nums">
                  {aShow.map((r, i) => (
                    <div key={i} className="flex gap-2 py-0.5">
                      <span className="w-3 shrink-0 text-muted">{r.sSign || ''}</span>
                      <span className={`min-w-0 flex-1 ${r.bWarn ? 'text-warning' : 'text-body'}`}>
                        {r.sTo ? <Go v={r} /> : r.sLabel}
                        {r.sSub && <span className="block text-[11px] text-muted">{r.sSub}</span>}
                      </span>
                      <span className={`shrink-0 text-right ${r.bWarn ? 'text-warning' : 'text-ink'}`}>{formatRp(r.nValue)}</span>
                    </div>
                  ))}
                  {vTotal && (
                    <div className="mt-1 flex gap-2 border-t border-line pt-1.5 font-semibold">
                      <span className="w-3 shrink-0">=</span>
                      <span className={`min-w-0 flex-1 ${vTotal.bWarn ? 'text-danger' : 'text-heading'}`}>{vTotal.sLabel}</span>
                      <span className={`shrink-0 text-right ${vTotal.bWarn ? 'text-danger' : 'text-heading'}`}>{formatRp(vTotal.nValue)}</span>
                    </div>
                  )}
                </div>
              )}
              {aAvg && aAvg.length > 0 && (
                <div>
                  <p className="font-semibold text-muted">{sAvgTitle || t('calcAvgOf')}</p>
                  <p className="text-body">{aAvg.map((x) => `${x.sLabel} ${formatRp(x.nValue)}`).join(' · ')}</p>
                  {sAvgNote && <p className="text-muted">{sAvgNote}</p>}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
