// =========================
// LABEL STUDIO
// VITE_SERVICE=managed (dirawat AntiasTech Studio) | powered (dikelola sendiri oleh pemilik)
// Fungsi (bukan konstanta) agar ikut bahasa aktif
// =========================
import { t } from '../i18n/index.js'

export const sSTUDIO = 'AntiasTech Studio'
export const servicePrefix = () => (import.meta.env.VITE_SERVICE === 'powered' ? t('poweredBy') : t('managedBy'))
export const serviceLabel = () => `${servicePrefix()} ${sSTUDIO}`
