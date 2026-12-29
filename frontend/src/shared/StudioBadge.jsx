// =========================
// LABEL MEREK: logo + "AntiasTech" (tanpa "Managed by" / "Powered by")
// - bFull: logo lengkap (lambang + nama dua warna), untuk halaman Login
// - default: lambang kecil + tulisan, untuk kaki menu
// =========================
import sLogo from '../assets/brand/antiastech-logo.svg?raw'
import sMark from '../assets/brand/antiastech-mark.svg'
import { serviceLabel } from './brand.js'
import { t } from '../i18n/index.js'

export default function StudioBadge({ bFull = false, bMarkOnly = false, className = '' }) {
  if (bFull)
    return (
      <div className={className}>
        {/* SVG langsung di halaman: tulisan "Antias" ikut warna teks (terang di latar gelap) */}
        <span className="block h-9 text-white [&>svg]:h-full [&>svg]:w-auto" role="img" aria-label={t('antiastechStudio')} dangerouslySetInnerHTML={{ __html: sLogo }} />
      </div>
    )
  return (
    <span className={`inline-flex items-center gap-1.5 ${className}`} title={bMarkOnly ? serviceLabel() : undefined}>
      <img src={sMark} alt={bMarkOnly ? serviceLabel() : ''} className="h-4 w-auto" />
      {!bMarkOnly && serviceLabel()}
    </span>
  )
}
