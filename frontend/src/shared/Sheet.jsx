// =========================
// LEMBAR POP-UP: dari bawah di HP, kotak di tengah di laptop. Tutup: tombol ✕, ketuk latar, atau Esc.
// =========================
import { useEffect } from 'react'
import { createPortal } from 'react-dom'
import Icon from './Icon.jsx'
import { t } from '../i18n/index.js'

// bStatic: klik di luar tidak menutup (untuk form, agar isian tidak hilang tersentuh); tetap bisa ✕ / Esc / Batal
export default function Sheet({ sTitle, onClose, children, sWidth = 'sm:max-w-lg', bStatic = false }) {
  useEffect(() => {
    const fnKey = (e) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', fnKey)
    const sPrev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', fnKey)
      document.body.style.overflow = sPrev
    }
  }, [onClose])
  // dipasang di <body> agar tidak terpengaruh tempat tombolnya (mis. sel tabel rata kanan)
  return createPortal(
    <div className="fixed inset-0 z-50 text-left flex items-end justify-center bg-black/50 sm:items-center sm:p-6" onClick={(e) => (e.stopPropagation(), bStatic || onClose())}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={sTitle}
        onClick={(e) => e.stopPropagation()}
        className={`max-h-[92vh] w-full overflow-y-auto rounded-t-3xl border border-line bg-panel p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-xl sm:rounded-2xl ${sWidth}`}
      >
        <div className="mb-3 flex items-center gap-3">
          <p className="flex-1 font-semibold text-heading">{sTitle}</p>
          <button type="button" onClick={onClose} className="icon-btn" aria-label={t('close')}>
            <Icon sName="close" />
          </button>
        </div>
        {children}
      </div>
    </div>,
    document.body,
  )
}
