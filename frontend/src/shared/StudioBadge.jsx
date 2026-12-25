// =========================
// LABEL STUDIO: "Managed by / Powered by AntiasTech Studio"
// - bFull: logo lengkap (lambang + nama dua warna + STUDIO), untuk halaman Login
// - default: lambang kecil + tulisan, untuk kaki menu
// =========================
import sLogo from '../assets/brand/antiastech-logo.svg?raw'
import sMark from '../assets/brand/antiastech-mark.svg'
import { sSERVICE_LABEL, sSERVICE_PREFIX } from './brand.js'
import { t } from '../i18n/index.js'

export default function StudioBadge({ bFull = false, bMarkOnly = false, className = '' }) {
  if (bFull)
    return (
      <div className={className}>
        <p className="mb-1.5 text-[11px] tracking-wide text-nav-muted">{sSERVICE_PREFIX}</p>
        {/* SVG langsung di halaman: tulisan "Antias" & "STUDIO" ikut warna teks (terang di latar gelap) */}
        <span className="block h-9 text-white [&>svg]:h-full [&>svg]:w-auto" role="img" aria-label={t('antiastechStudio')} dangerouslySetInnerHTML={{ __html: sLogo }} />
      </div>
    )
  return (
    <span className={`inline-flex items-center gap-1.5 ${className}`} title={bMarkOnly ? sSERVICE_LABEL : undefined}>
      <img src={sMark} alt={bMarkOnly ? sSERVICE_LABEL : ''} className="h-4 w-auto" />
      {!bMarkOnly && sSERVICE_LABEL}
    </span>
  )
}
