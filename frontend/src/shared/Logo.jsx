// =========================
// LOGO myfinaa (SVG, tajam di semua ukuran)
// - bMark: hanya lambang. Default: lambang + nama (+ tagline bila bTagline)
// =========================
import sMark from '../assets/brand/logo-mark.svg'
import { t } from '../i18n/index.js'

export const sTAGLINE = t('everyRupiahInSync')

export default function Logo({ bMark = false, bTagline = false, className = '', sTone = 'ink' }) {
  const sName = sTone === 'light' ? 'text-white' : 'text-heading'
  const sSub = sTone === 'light' ? 'text-nav-muted' : 'text-muted'
  return (
    <span className={`inline-flex items-center gap-2.5 ${className}`}>
      <img src={sMark} alt={bMark ? 'myfinaa' : ''} className="h-8 w-auto" />
      {!bMark && (
        <span className="leading-tight">
          <span className={`block text-lg font-bold tracking-tight ${sName}`}>{t('myfinaa')}</span>
          {bTagline && <span className={`block text-[11px] ${sSub}`}>{sTAGLINE}</span>}
        </span>
      )}
    </span>
  )
}
