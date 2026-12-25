// =========================
// LABEL STUDIO
// VITE_SERVICE=managed (dirawat AntiasTech Studio) | powered (dikelola sendiri oleh pemilik)
// =========================
export const sSTUDIO = 'AntiasTech Studio'
export const sSERVICE_PREFIX = import.meta.env.VITE_SERVICE === 'powered' ? 'Powered by' : 'Managed by'
export const sSERVICE_LABEL = `${sSERVICE_PREFIX} ${sSTUDIO}`
