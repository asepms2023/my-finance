import { t } from '../i18n/index.js'
// =========================
// LABEL STUDIO
// VITE_SERVICE=managed (dirawat AntiasTech Studio) | powered (dikelola sendiri oleh pemilik)
// =========================
export const sSTUDIO = t('antiastechStudio')
export const sSERVICE_PREFIX = import.meta.env.VITE_SERVICE === 'powered' ? t('poweredBy') : t('managedBy')
export const sSERVICE_LABEL = `${sSERVICE_PREFIX} ${sSTUDIO}`
